const CACHE_NAME = 'hijamanest-pwa-v10';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icons/hijamanest.svg', '/push.js'];
self.addEventListener('install', event => {
self.skipWaiting();
event.waitUntil(caches.open(CACHE_NAME).then(cache => Promise.all(APP_SHELL.map(path => fetch(path, { cache: 'reload' }).then(response => { if (response && response.ok) return cache.put(path, response); }).catch(() => null)))));
});
self.addEventListener('activate', event => {
event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
const request = event.request;
if (request.method !== 'GET') return;
const url = new URL(request.url);
if (url.origin !== self.location.origin) return;
if (url.pathname.startsWith('/videos/')) return;
if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
event.respondWith(fetch(request.url, { cache: 'no-store', credentials: 'same-origin' }).then(response => {
if (response && response.ok) {
const copy = response.clone();
caches.open(CACHE_NAME).then(cache => cache.put('/', copy));
}
return response;
}).catch(() => caches.match('/')));
return;
}
if (url.pathname.endsWith('.js') || url.pathname.endsWith('.webmanifest')) {
event.respondWith(fetch(request, { cache: 'no-cache' }).then(response => {
if (response && response.ok) {
const copy = response.clone();
caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
}
return response;
}).catch(() => caches.match(request)));
}
});
self.addEventListener('push', event => {
let data = {};
try { data = event.data ? event.data.json() : {}; } catch (error) { data = { body: event.data ? event.data.text() : '' }; }
const title = data.title || 'HijamaNest cancellation reminder';
const options = {
body: data.body || 'Your free cancellation window is ending soon. After the 24-hour window ends, cancellation will no longer be possible.',
icon: '/icons/hijamanest.svg',
badge: '/icons/hijamanest.svg',
vibrate: [300, 100, 300, 100, 500],
tag: data.tag || 'hijamanest-cancellation',
renotify: true, silent: false, requireInteraction: true,
data: { url: data.url || 'https://hijamanest.in/' }
};
event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', event => {
event.notification.close();
const target = (event.notification.data && event.notification.data.url) || 'https://hijamanest.in/';
event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
for (const client of windowClients) {
if ((client.url.startsWith('https://hijamanest.in') || client.url.startsWith('https://hijamanest.pages.dev')) && 'focus' in client) return client.focus();
}
return clients.openWindow(target);
}));
});
self.addEventListener('pushsubscriptionchange', event => {
event.waitUntil((async () => {
try {
const response = await fetch('https://zeiwacrbicaolvmfehkn.supabase.co/functions/v1/push-cancellation-alert?action=public-key');
const data = await response.json();
const padding = '='.repeat((4 - (data.publicKey.length % 4)) % 4);
const raw = atob((data.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/'));
const key = new Uint8Array(raw.length);
for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
windowClients.forEach(client => client.postMessage({ type: 'HIJAMANEST_PUSH_RESUBSCRIBED' }));
} catch (error) {}
})());
});
