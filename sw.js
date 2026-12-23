// =========================================================================
// FILE: sw.js (TRANSKEP Progressive Web App Service Worker)
// DESKRIPSI: Offline Asset Caching, Fast Load & Network Pass-Through
// ENGINE: TRANSKEP PWA Engine v1.0.0 (Build: v3.9.89 - Tahap 238: Production Console Guard Bersih Total di Produksi)
// =========================================================================

const CACHE_NAME = 'transkep-v3.9.89';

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

// Daftar aset inti yang di-cache saat Service Worker dipasang (Install)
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
  './vendor/pdf.worker.min.js',
  './img/logo.png',
  './img/logo_pengadilan.png',
  './img/Logo_PA_Imy.png',
  './img/logo_pa_indramayu_bw.png',
  './img/gedung_pa.png',
  './img/Logo_WBK.png',
  './img/berakhlak.png',
  './img/bangga Melayani Bangsa.png',
  './img/alamat media sosial.png',
  './core/view_login.html',
  './core/view_sidebar.html',
  './core/view_mobile_nav.html',
  './core/view_global_modals.html',
  './core/firebase.js',
  './core/qr_engine.js',
  './core/pdf_signer.js',
  './core/api.js',
  './core/particles.js',
  './core/sidebar.js',
  './core/login.js',
  './core/core.js',
  './modules/dashboard/view_dashboard.html',
  './modules/dashboard/dashboard_data.js',
  './modules/dashboard/dashboard.js',
  './modules/dashboard/dashboard_grafik.js',
  './modules/permohonan/view_permohonan.html',
  './modules/permohonan/view_modals_izin.html',
  './modules/permohonan/view_magic_approval.html',
  './modules/permohonan/cuti_data.js',
  './modules/permohonan/cuti.js',
  './modules/permohonan/st_data.js',
  './modules/permohonan/st.js',
  './modules/permohonan/persetujuan_data.js',
  './modules/permohonan/persetujuan.js',
  './modules/permohonan/magic_approval.js',
  './modules/permohonan/rekapitulasi_data.js',
  './modules/permohonan/rekapitulasi.js',
  './modules/permohonan/izin_data.js',
  './modules/permohonan/ip.js',
  './modules/permohonan/ik.js',
  './modules/permohonan/wfh.js',
  './modules/permohonan/cetak/cetak_cuti.html',
  './modules/permohonan/cetak/cetak_cuti.js',
  './modules/permohonan/cetak/cetak_st.html',
  './modules/permohonan/cetak/cetak_st.js',
  './modules/permohonan/cetak/cetak_spd.html',
  './modules/permohonan/cetak/cetak_spd.js',
  './modules/permohonan/cetak/cetak_plh.html',
  './modules/permohonan/cetak/cetak_plh.js',
  './modules/permohonan/cetak/cetak_ip.html',
  './modules/permohonan/cetak/cetak_ip.js',
  './modules/permohonan/cetak/cetak_ik.html',
  './modules/permohonan/cetak/cetak_ik.js',
  './modules/permohonan/cetak/cetak_wfh_rencana.html',
  './modules/permohonan/cetak/cetak_wfh_rencana.js',
  './modules/permohonan/cetak/cetak_wfh_laporan.html',
  './modules/permohonan/cetak/cetak_wfh_laporan.js',
  './modules/pkp/view_pkp.html',
  './modules/pkp/pkp_data.js',
  './modules/pkp/pkp.js',
  './modules/pkp/cetak/cetak_pk.html',
  './modules/pkp/cetak/cetak_pk.js',
  './modules/pkp/cetak/cetak_pck.html',
  './modules/pkp/cetak/cetak_pck.js',
  './modules/pkp/cetak/cetak_rekap_pkp.html',
  './modules/pkp/cetak/cetak_rekap_pkp.js',
  './modules/jobdes/view_jobdes.html',
  './modules/jobdes/jobdes_data.js',
  './modules/jobdes/jobdes.js',
  './modules/jobdes/cetak/cetak_jobdes.html',
  './modules/jobdes/cetak/cetak_jobdes.js',
  './modules/sk/view_sk.html',
  './modules/sk/view_sk_builder.html',
  './modules/sk/view_sk_revisi.html',
  './modules/sk/sk_data.js',
  './modules/sk/sk_doc_parser.js',
  './modules/sk/sk_docx_exporter.js',
  './modules/sk/sk_builder.js',
  './modules/sk/sk.js',
  './modules/sop/view_sop.html',
  './modules/sop/sop_data.js',
  './modules/sop/sop.js',
  './modules/pdf_viewer/view_pdf_viewer.html',
  './modules/pdf_viewer/pdf_viewer.js',
  './modules/kinerja/view_kinerja.html',
  './modules/kinerja/kinerja_data.js',
  './modules/kinerja/kinerja.js',
  './modules/eoffice/view_eoffice.html',
  './modules/eoffice/view_apel.html',
  './modules/eoffice/apel.js',
  './modules/eoffice/tabel_gaji_pp5_2024.js',
  './modules/eoffice/eoffice_data.js',
  './modules/eoffice/eoffice.js',
  './modules/eoffice/kgb.js',
  './modules/eoffice/rapat.js',
  './modules/eoffice/cetak/cetak_kgb.html',
  './modules/eoffice/cetak/js_cetak_kgb.js',
  './modules/eoffice/cetak/cetak_undangan.html',
  './modules/eoffice/cetak/js_cetak_undangan.js',
  './modules/eoffice/cetak/cetak_hadir.html',
  './modules/eoffice/cetak/js_cetak_hadir.js',
  './modules/eoffice/cetak/cetak_notula.html',
  './modules/eoffice/cetak/js_cetak_notula.js',
  './modules/pegawai/view_pegawai.html',
  './modules/pegawai/pegawai_data.js',
  './modules/pegawai/pegawai.js',
  './modules/aktivitas/view_aktivitas.html',
  './modules/aktivitas/aktivitas.js',
  './modules/referensi/view_referensi.html',
  './modules/referensi/referensi.js'
];

// 1. EVENT: INSTALL (Pre-cache static assets)
self.addEventListener('install', (event) => {
  console.log('[Service Worker] Menginstall & Pre-caching aset aplikasi...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(PRECACHE_ASSETS);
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

  // A. WAJIB BYPASS: Jangan pernah cache request API backend Google Apps Script / POST
  if (
    reqUrl.hostname.includes('script.google.com') ||
    reqUrl.hostname.includes('googleusercontent.com') ||
    event.request.method !== 'GET'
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
    reqUrl.pathname.endsWith('.html') ||
    reqUrl.pathname.endsWith('.css')
  ) {
    event.respondWith(
      fetch(event.request, (event.request.mode === 'navigate' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('.html') || reqUrl.pathname.endsWith('.css') || reqUrl.pathname.endsWith('.js')) ? { cache: 'no-cache' } : undefined)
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
            if (networkResponse && networkResponse.status === 200 && networkResponse.type !== 'opaque') {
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
  }
});
