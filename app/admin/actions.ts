"use server";

import { refresh } from "next/cache";
import {
  accountEmail,
  deleteAccountById,
  deleteFeedback,
  deleteShare,
  logAction,
  setBanned,
  setFeedbackStatus,
  type FeedbackStatus,
} from "@/lib/admin-data";
import { requireAdmin } from "./guard";

/** Admin actions. Each one checks the admin again on the server and is written to the log. */

function idFrom(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new Error("Bad id");
  return id;
}

export async function blockAccount(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  if (id === admin.id) return; // never lock yourself out
  const email = await accountEmail(id);
  await setBanned(id, true);
  await logAction(admin.email, "Blocked account", email ?? id);
  refresh();
}

export async function unblockAccount(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  const email = await accountEmail(id);
  await setBanned(id, false);
  await logAction(admin.email, "Unblocked account", email ?? id);
  refresh();
}

export async function removeAccount(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  if (id === admin.id) return;
  const email = await accountEmail(id);
  await deleteAccountById(id);
  await logAction(admin.email, "Deleted account", email ?? id, "Account and synced kits deleted");
  refresh();
}

const STATUSES: FeedbackStatus[] = ["new", "read", "handled"];

export async function markFeedback(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  const status = String(formData.get("status")) as FeedbackStatus;
  if (!STATUSES.includes(status)) throw new Error("Bad status");
  await setFeedbackStatus(id, status);
  // Reading and sorting feedback isn't worth a log line; deleting is.
  void admin;
  refresh();
}

export async function removeFeedback(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  if (await deleteFeedback(id)) await logAction(admin.email, "Deleted feedback", id);
  refresh();
}

export async function takeDownShare(formData: FormData) {
  const admin = await requireAdmin();
  const id = idFrom(formData);
  const title = String(formData.get("title") ?? "").slice(0, 200);
  if (await deleteShare(id)) await logAction(admin.email, "Took down share link", id, title || undefined);
  refresh();
}
