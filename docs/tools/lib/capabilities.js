export function detectCapabilities() {
  return {
    wasm: typeof globalThis.WebAssembly?.instantiate === 'function',
    worker: typeof Worker === 'function',
    download: typeof Blob === 'function' && typeof URL.createObjectURL === 'function'
      && 'download' in HTMLAnchorElement.prototype,
    clipboard: typeof navigator.clipboard?.writeText === 'function',
    modelContext: document.modelContext?.registerTool ? document.modelContext : navigator.modelContext ?? null,
  };
}
