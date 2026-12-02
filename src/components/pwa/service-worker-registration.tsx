"use client";

import { useEffect } from "react";

/** Registers /sw.js in production only (avoids stale caches during development). */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* PWA is progressive enhancement; ignore registration failures */
    });
  }, []);
  return null;
}
