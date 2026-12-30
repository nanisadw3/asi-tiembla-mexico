// Solo muestra los avisos que pide la pagina y abre el sismo al tocarlos.
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('notificationclick', e => { e.notification.close(); const u = e.notification.data?.u ?? '/'; e.waitUntil(self.clients.matchAll({ type: 'window' }).then(v => v[0] ? v[0].navigate(u).then(c => (c ?? v[0]).focus()) : self.clients.openWindow(u))) })
