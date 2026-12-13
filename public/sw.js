// Tickbox service worker. Kept minimal for now so the app is installable;
// daily reminder notifications will be handled here in a later stage.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
