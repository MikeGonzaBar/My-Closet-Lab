import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC = resolvePath(ROOT, "src");

function findSourceFile(base) {
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}.js`,
    resolvePath(base, "index.ts"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

// Lets Node's built-in test runner import extensionless project TypeScript
// modules directly (with native type stripping) and stub the Next.js-only
// `server-only` marker.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return {
        url: new URL("./empty.mjs", import.meta.url).href,
        shortCircuit: true,
      };
    }

    if (specifier.startsWith("@/")) {
      const file = findSourceFile(resolvePath(SRC, specifier.slice(2)));
      if (file) {
        return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const file = findSourceFile(resolvePath(parentDir, specifier));
      if (file) {
        return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
});
