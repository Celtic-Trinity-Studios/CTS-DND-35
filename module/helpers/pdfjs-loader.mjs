/**
 * Lazy loader for the bundled pdf.js runtime (`module/vendor/pdfjs/`).
 * Only imported when the user actually opens/uses the PDF importer.
 */

let _pdfjsPromise = null;

/**
 * Load and configure pdf.js for browser execution inside Foundry VTT.
 * @returns {Promise<object>}
 */
export async function loadPdfJs() {
  if (!_pdfjsPromise) {
    _pdfjsPromise = (async () => {
      const base = new URL("../vendor/pdfjs/", import.meta.url);
      const libUrl = new URL("pdf.min.mjs", base).href;
      const workerUrl = new URL("pdf.worker.min.mjs", base).href;
      const mod = await import(libUrl);
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = workerUrl;
      }
      return mod;
    })().catch((err) => {
      _pdfjsPromise = null;
      throw err;
    });
  }
  return _pdfjsPromise;
}
