const stubs = new Map([
  ["server-only", new URL("./stubs/empty.mjs", import.meta.url).href],
]);

export async function resolve(specifier, context, nextResolve) {
  const stub = stubs.get(specifier);
  if (stub) return { url: stub, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const mapped = new URL(`../src/${specifier.slice(2)}`, import.meta.url);
    try {
      return await nextResolve(mapped.href, context);
    } catch {
      return nextResolve(`${mapped.href}.ts`, context);
    }
  }
  return nextResolve(specifier, context);
}
