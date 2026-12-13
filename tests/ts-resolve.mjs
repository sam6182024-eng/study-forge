/**
 * Lets Node's test runner import the app's TypeScript as written: imports without a file
 * extension ("./redis") and the "@/" alias for the project root. Loaded by `npm test` with
 * --import; Node 24 strips the types itself.
 */
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = specifier;
    if (target.startsWith("@/")) target = new URL(target.slice(2), root).href;
    const relative = target.startsWith("./") || target.startsWith("../") || target.startsWith("file:");
    if (relative && context.parentURL && !/\.[cm]?[jt]sx?$/.test(target)) {
      const base = new URL(target, context.parentURL);
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        const candidate = new URL(base.href + ext);
        if (existsSync(fileURLToPath(candidate))) return nextResolve(pathToFileURL(fileURLToPath(candidate)).href, context);
      }
    }
    return nextResolve(target, context);
  },
});
