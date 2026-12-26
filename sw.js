// שומר את קבצי המערכת בטלפון, כדי שהיא תיפתח מהר גם עם קליטה חלשה.
// הנתונים עצמם תמיד מגיעים מהענן.
const CACHE = 'meir-drums-v202612262312';
const SHELL = ['./', 'app.css', 'app.js', 'blueprint.js', 'config.js', 'custom.js', 'drums.js', 'curriculum.js', 'supabase.min.js', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('meir-drums-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // קודם הרשת, ואם אין קליטה, מהזיכרון
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(url.origin + url.pathname, copy)); } // בלי ?k= במטמון
    return res;
  }).catch(() => caches.match(url.origin + url.pathname)));
});
