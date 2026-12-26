// =========================================================================
// FILE: sw.js (TRANSKEP Progressive Web App Service Worker)
// DESKRIPSI: Offline Asset Caching, Fast Load & Network Pass-Through
// ENGINE: TRANSKEP PWA Engine v1.0.0 (Build: v3.9.95 - Patched Vendor Binaries & Security Hardening)
// =========================================================================

const CACHE_NAME = 'transkep-v3.9.95';

// Production Console Guard untuk Service Worker Thread (Tahap 238)
(function () {
  try {
    var host = (self.location && self.location.hostname) ? String(self.location.hostname).toLowerCase() : '';
    var isLocal = (host === '' || host === 'localhost' || host === '127.0.0.1' || host === '::1');
    if (!isLocal && typeof console === 'object' && console !== null) {
      var noop = function () {};
      var methods = ['log', 'info', 'debug', 'warn', 'error'];
      for (var i = 0; i < methods.length; i++) {
        try {
          console[methods[i]] = noop;
        } catch (e) { }
      }
    }
  } catch (e) { }
})();

// Daftar aset inti yang di-cache saat Service Worker dipasang (Install — Tahap 239 bundled + batched precache)
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tailwind.min.css',
  './css/stylesheet.css',
  './css/mobile.css',
  './css/animations.css',
  './css/custom.css',
  './css/sk_builder.css',
  './vendor/pdf-lib.min.js',
  './vendor/forge.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.mjs',
  './vendor/xlsx.full.min.js',
  './img/logo.png',
  './img/logo_pengadilan.png',
  './img/Logo_PA_Imy.png',
  './img/logo_pa_indramayu_bw.png',
  './img/gedung_pa.png',
  './img/Logo_WBK.png',
  './img/berakhlak.png',
  './img/bangga Melayani Bangsa.png',
  './img/alamat media sosial.png',
  './dist/particles.min.js',
  './dist/boot.min.js',
  './dist/app.min.js',
  './dist/cetak.min.js',
  './dist/views.min.json',
  './dist/cetak_views.min.json'
];

// 1. EVENT: INSTALL (Batched Pre-cache 8 aset per gelombang untuk mencegah HTTP 503 GitHub Pages)
self.addEventListener('install', (event) => {
  console.log('[Service Worker] Menginstall & Pre-caching aset aplikasi (batched)...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        const BATCH_SIZE = 8;
        for (let i = 0; i < PRECACHE_ASSETS.length; i += BATCH_SIZE) {
          const chunk = PRECACHE_ASSETS.slice(i, i + BATCH_SIZE);
          await Promise.allSettled(chunk.map((asset) => cache.add(asset)));
        }
      })
      .then(() => self.skipWaiting())
      .catch((err) => {
        console.warn('[Service Worker] Gagal precache aset:', err);
      })
  );
});

// 2. EVENT: ACTIVATE (Bersihkan cache lama)
self.addEventListener('activate', (event) => {
  console.log('[Service Worker] Mengaktifkan versi baru & membersihkan cache lama...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[Service Worker] Menghapus cache usang:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. EVENT: FETCH (Network & Caching Strategy)
self.addEventListener('fetch', (event) => {
  const reqUrl = new URL(event.request.url);

  // A. WAJIB BYPASS: Hanya cache aset statis same-origin; tolak cross-origin, API, Auth header, dan non-GET
  if (
    event.request.method !== 'GET' ||
    reqUrl.origin !== self.location.origin ||
    reqUrl.hostname.includes('script.google.com') ||
    reqUrl.hostname.includes('googleusercontent.com') ||
    reqUrl.hostname.includes('googleapis.com') ||
    reqUrl.hostname.includes('firebaseio.com') ||
    event.request.headers.has('Authorization')
  ) {
    return; // Serahkan sepenuhnya ke jaringan langsung (Network Only)
  }

  // B1. CACHE-FIRST untuk aset ber-versi immutable (?v=X.Y.Z) non-navigasi
  // Setiap rilis baru otomatis mem-bump ?v= & CACHE_NAME sehingga aman dilayani instan dari cache PWA
  if (reqUrl.search.includes('v=') && event.request.mode !== 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return fetch(event.request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type !== 'opaque') {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          });
        });
      })
    );
    return;
  }

  // B2. NETWORK-FIRST untuk Navigasi Root ('/'), Berkas Skrip (.js), Stylesheet (.css), dan Tampilan (.html) tanpa ?v=
  // Menjamin halaman utama index.html serta perubahan kode JavaScript/CSS/HTML selalu diambil segar dari server saat online
  if (
    event.request.mode === 'navigate' ||
    reqUrl.pathname === '/' ||
    reqUrl.pathname.endsWith('/') ||
    reqUrl.pathname.endsWith('.js') ||
    reqUrl.pathname.endsWith('.mjs') ||
    reqUrl.pathname.endsWith('.html') ||
    reqUrl.pathname.endsWith('.css')
  ) {
    event.respondWith(
      fetch(event.request, (event.request.mode === 'navigate' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('.html') || reqUrl.pathname.endsWith('.css') || reqUrl.pathname.endsWith('.js') || reqUrl.pathname.endsWith('.mjs')) ? { cache: 'no-cache' } : undefined)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type !== 'opaque') {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request).then((cached) => {
            if (cached) return cached;
            if (event.request.mode === 'navigate') return caches.match('./index.html');
            return cached;
          });
        })
    );
    return;
  }

  // C. Stale-While-Revalidate untuk aset statis (gambar, font, css)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.match(event.request).then((cachedResponse) => {
        const fetchPromise = fetch(event.request)
          .then((networkResponse) => {
            const cc = (networkResponse && networkResponse.headers) ? String(networkResponse.headers.get('Cache-Control') || '').toLowerCase() : '';
            if (networkResponse && networkResponse.status === 200 && networkResponse.type !== 'opaque' && !cc.includes('no-store') && !cc.includes('private')) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch((err) => {
            if (cachedResponse) return cachedResponse;
            if (event.request.mode === 'navigate') {
              return caches.match('./index.html');
            }
            throw err;
          });

        return cachedResponse || fetchPromise;
      });
    })
  );
});

// 4. EVENT: MESSAGE (Mendukung update instan dari UI)
self.addEventListener('message', (event) => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  } else if (event.data && event.data.action === 'clearDynamicCaches') {
    event.waitUntil(
      caches.open(CACHE_NAME).then(async (cache) => {
        const reqs = await cache.keys();
        const precacheSet = new Set(PRECACHE_ASSETS.map((p) => new URL(p, self.location.href).href));
        await Promise.all(reqs.map((r) => (!precacheSet.has(r.url) ? cache.delete(r) : Promise.resolve())));
      }).catch(() => {})
    );
  }
});
