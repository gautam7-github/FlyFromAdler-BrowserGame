// Only shipped static resources are cached; this app makes no network requests for simulation data.
if (import.meta.env.PROD && "serviceWorker" in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
      // Private hosting or a browser preference may prevent installation. Online play still works.
    });
  });
}
