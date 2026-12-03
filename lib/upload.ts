import type { UploadedFileRef } from "./schema";

async function errorFrom(res: Response) {
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  return new Error(json?.error ?? `Request failed (${res.status}).`);
}

/** POSTs the file to Google's upload URL, reporting bytes sent as it goes. */
function sendBytes(uploadUrl: string, file: File, onProgress: (sent: number) => void) {
  return new Promise<{ name: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.setRequestHeader("X-Goog-Upload-Offset", "0");
    xhr.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      const file = (xhr.response as { file?: { name?: string } } | null)?.file;
      if (xhr.status >= 200 && xhr.status < 300 && file?.name) {
        resolve({ name: file.name });
      } else {
        reject(new Error(`Upload was rejected by Google (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading. Check your connection."));
    xhr.send(file);
  });
}

/**
 * Uploads files directly from the browser to the Gemini Files API.
 * Our server only opens each upload session, so the bytes never pass through it
 * and the API key never reaches the browser.
 */
export async function uploadFiles(
  files: File[],
  onProgress: (sentBytes: number, totalBytes: number) => void,
): Promise<UploadedFileRef[]> {
  const total = files.reduce((s, f) => s + f.size, 0);
  const sent = files.map(() => 0);
  const report = () => onProgress(sent.reduce((a, b) => a + b, 0), total);
  report();

  return Promise.all(
    files.map(async (file, i) => {
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, mimeType: file.type, size: file.size }),
      });
      if (!res.ok) throw await errorFrom(res);
      const { uploadUrl } = (await res.json()) as { uploadUrl: string };

      const { name } = await sendBytes(uploadUrl, file, (bytes) => {
        sent[i] = bytes;
        report();
      });
      sent[i] = file.size;
      report();
      return { name: file.name, fileName: name, mimeType: file.type };
    }),
  );
}
