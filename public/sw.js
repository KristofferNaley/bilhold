// Tar bare imot push-varsler. Ingen mellomlagring, så appen er alltid fersk.
self.addEventListener("push", (e) => {
  const v = e.data?.json() ?? {};
  e.waitUntil(
    self.registration.showNotification(v.tittel ?? "Bilhold", {
      body: v.tekst,
      icon: "/ikoner/ikon-192.png",
      tag: "km-stand",
      data: { sti: v.sti ?? "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data?.sti ?? "/"));
});
