import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];
const INDEX_FILES = EXTENSIONS.map((extension) => `/index${extension}`);
const SERVER_ONLY_STUB = new URL("./stubs/empty.mjs", import.meta.url).href;
const SRC_ROOT = new URL("../src/", import.meta.url);

function hasExtension(specifier) {
  return /\.[a-zA-Z0-9]+$/.test(specifier);
}

async function resolveFirst(candidates, context, nextResolve) {
  let lastError;
  for (const candidate of candidates) {
    try {
      return await nextResolve(candidate, context);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function withSupportedExtensions(base) {
  if (hasExtension(base)) return [base];
  return [
    base,
    ...EXTENSIONS.map((extension) => `${base}${extension}`),
    ...INDEX_FILES.map((indexFile) => `${base}${indexFile}`),
  ];
}

function aliasCandidates(specifier) {
  const mapped = new URL(specifier.slice(2), SRC_ROOT).href;
  return withSupportedExtensions(mapped);
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { url: SERVER_ONLY_STUB, shortCircuit: true };
  }

  if (specifier.startsWith("@/")) {
    return resolveFirst(aliasCandidates(specifier), context, nextResolve);
  }

  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (!hasExtension(specifier)) {
      return resolveFirst(
        withSupportedExtensions(specifier).slice(1),
        context,
        nextResolve
      );
    }
    throw error;
  }
}

function isProjectTypeScript(url) {
  return (
    url.startsWith("file:") &&
    (url.endsWith(".ts") || url.endsWith(".tsx")) &&
    !url.includes("/node_modules/")
  );
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".json")) {
    const source = await readFile(fileURLToPath(url), "utf8");
    return {
      format: "json",
      source,
      shortCircuit: true,
    };
  }

  if (isProjectTypeScript(url)) {
    const filename = fileURLToPath(url);
    const source = await readFile(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    return {
      format: "module",
      source: outputText,
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
