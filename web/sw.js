// Denk web ve mobil: servis çalışanı. Yalnız uygulama kabuğunu (sayfa, stil, betik, simge) önbelleğe alır ki uygulama
// telefonda hızlı açılsın. Muhasebe verisi (/api, /web) HİÇBİR ZAMAN önbelleğe alınmaz ve telefonda saklanmaz (KVKK):
// veri her açılışta sunucudan, girişten sonra gelir. Kabuk önce ağdan istenir, ağ yoksa önbellekten açılır.
const SURUM = 'denk-kabuk-2';
const KABUK = ['/', '/stil.css', '/uygulama.js', '/manifest.webmanifest', '/ikon-192.png', '/ikon-512.png', '/yazi/outfit-denk.woff2', '/yazi/plus-jakarta-sans-latin.woff2', '/yazi/plus-jakarta-sans-latin-ext.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(SURUM).then(c => c.addAll(KABUK)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== SURUM).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/web/')) return; // veri: yalnız ağdan, önbelleğe yazılmaz
  if (!KABUK.includes(u.pathname)) return;
  e.respondWith(fetch(e.request).then(y => {
    if (y.ok) { const k = y.clone(); void caches.open(SURUM).then(c => c.put(e.request, k)); }
    return y;
  }).catch(() => caches.match(e.request).then(y => y ?? Response.error())));
});
