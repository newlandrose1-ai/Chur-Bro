export function registerServiceWorker(
  onUpdateWaiting: (applyUpdate: () => void) => void
): () => void {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return () => undefined;
  }

  let disposed = false;
  let notifiedWorker: ServiceWorker | null = null;
  let reloading = false;
  let lastUpdateCheckAt = 0;
  let currentRegistration: ServiceWorkerRegistration | null = null;

  const handleControllerChange = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const notifyForWorker = (worker: ServiceWorker | null) => {
    if (!worker || disposed || notifiedWorker === worker) return;
    notifiedWorker = worker;
    onUpdateWaiting(() => {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        handleControllerChange,
        { once: true }
      );
      worker.postMessage({ type: "SKIP_WAITING" });
    });
  };

  const handleRegistration = (registration: ServiceWorkerRegistration) => {
    if (disposed) return;
    currentRegistration = registration;

    if (registration.waiting && navigator.serviceWorker.controller) {
      notifyForWorker(registration.waiting);
    }

    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;

      installing.addEventListener("statechange", () => {
        if (
          installing.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          notifyForWorker(registration.waiting ?? installing);
        }
      });
    });
  };

  const checkForUpdateOnVisible = () => {
    if (document.visibilityState !== "visible" || !currentRegistration) {
      return;
    }
    const now = Date.now();
    if (now - lastUpdateCheckAt < 5 * 60 * 1000) {
      return;
    }
    lastUpdateCheckAt = now;
    void currentRegistration.update().catch(() => undefined);
  };

  const start = () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then(handleRegistration)
      .catch(() => {
        // Ignore registration errors in unsupported/restricted contexts.
      });
  };

  if (document.readyState === "complete") {
    start();
  } else {
    window.addEventListener("load", start, { once: true });
  }

  document.addEventListener("visibilitychange", checkForUpdateOnVisible);

  return () => {
    disposed = true;
    window.removeEventListener("load", start);
    document.removeEventListener("visibilitychange", checkForUpdateOnVisible);
  };
}
