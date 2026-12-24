// =========================================================================
// FILE: scripts/build_frontend.js
// DESKRIPSI: Single Source of Truth Manifest & Bundler Frontend TRANSKEP (esbuild)
// OUTPUT: dist/particles.min.js, dist/app.min.js, dist/cetak.min.js,
//         dist/views.min.json, dist/cetak_views.min.json, dist/boot.min.js
// =========================================================================

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const isDebug = process.argv.includes('--debug');
const isWatch = process.argv.includes('--watch');

// Manifest Tunggal Frontend (Single Source of Truth)
const PARTICLES_SCRIPT = 'core/particles.js';

const VIEW_SLOTS = [
  { slot: 'slot-login', file: 'core/view_login.html' },
  { slot: 'slot-sidebar', file: 'core/view_sidebar.html' },
  { slot: 'slot-dashboard', file: 'modules/dashboard/view_dashboard.html' },
  { slot: 'slot-permohonan', file: 'modules/permohonan/view_permohonan.html' },
  { slot: 'slot-pkp', file: 'modules/pkp/view_pkp.html' },
  { slot: 'slot-jobdes', file: 'modules/jobdes/view_jobdes.html' },
  { slot: 'slot-sk', file: 'modules/sk/view_sk.html' },
  { slot: 'slot-sk-builder', file: 'modules/sk/view_sk_builder.html' },
  { slot: 'slot-sk-revisi', file: 'modules/sk/view_sk_revisi.html' },
  { slot: 'slot-sop', file: 'modules/sop/view_sop.html' },
  { slot: 'slot-kinerja', file: 'modules/kinerja/view_kinerja.html' },
  { slot: 'slot-eoffice', file: 'modules/eoffice/view_eoffice.html' },
  { slot: 'slot-eoffice-apel', file: 'modules/eoffice/view_apel.html' },
  { slot: 'slot-pegawai', file: 'modules/pegawai/view_pegawai.html' },
  { slot: 'slot-modals-izin', file: 'modules/permohonan/view_modals_izin.html' },
  { slot: 'slot-pdf-viewer', file: 'modules/pdf_viewer/view_pdf_viewer.html' },
  { slot: 'slot-referensi', file: 'modules/referensi/view_referensi.html' },
  { slot: 'slot-mobile-nav', file: 'core/view_mobile_nav.html' },
  { slot: 'slot-global-modals', file: 'core/view_global_modals.html' },
  { slot: 'slot-aktivitas', file: 'modules/aktivitas/view_aktivitas.html' },
  { slot: 'slot-magic-approval', file: 'modules/permohonan/view_magic_approval.html' }
];

const CETAK_TEMPLATES = [
  'modules/permohonan/cetak/cetak_cuti.html',
  'modules/permohonan/cetak/cetak_st.html',
  'modules/permohonan/cetak/cetak_spd.html',
  'modules/permohonan/cetak/cetak_plh.html',
  'modules/jobdes/cetak/cetak_jobdes.html',
  'modules/pkp/cetak/cetak_pk.html',
  'modules/pkp/cetak/cetak_pck.html',
  'modules/pkp/cetak/cetak_rekap_pkp.html',
  'modules/permohonan/cetak/cetak_ip.html',
  'modules/permohonan/cetak/cetak_ik.html',
  'modules/permohonan/cetak/cetak_wfh_rencana.html',
  'modules/permohonan/cetak/cetak_wfh_laporan.html',
  'modules/eoffice/cetak/cetak_kgb.html',
  'modules/eoffice/cetak/cetak_undangan.html',
  'modules/eoffice/cetak/cetak_hadir.html',
  'modules/eoffice/cetak/cetak_notula.html'
];

const CORE_SCRIPTS = [
  'core/firebase.js',
  'core/qr_engine.js',
  'core/pdf_signer.js',
  'core/api.js',
  'core/sidebar.js',
  'core/login.js',
  'core/core.js'
];

const DATA_SCRIPTS = [
  'modules/dashboard/dashboard_data.js',
  'modules/permohonan/cuti_data.js',
  'modules/permohonan/st_data.js',
  'modules/permohonan/persetujuan_data.js',
  'modules/permohonan/rekapitulasi_data.js',
  'modules/permohonan/izin_data.js',
  'modules/pkp/pkp_data.js',
  'modules/jobdes/jobdes_data.js',
  'modules/sk/sk_data.js',
  'modules/sk/sk_doc_parser.js',
  'modules/sk/sk_docx_exporter.js',
  'modules/sop/sop_data.js',
  'modules/kinerja/kinerja_data.js',
  'modules/eoffice/tabel_gaji_pp5_2024.js',
  'modules/eoffice/eoffice_data.js',
  'modules/pegawai/pegawai_data.js'
];

const CONTROLLER_SCRIPTS = [
  'modules/dashboard/dashboard.js',
  'modules/dashboard/dashboard_grafik.js',
  'modules/permohonan/cuti.js',
  'modules/permohonan/st.js',
  'modules/permohonan/persetujuan.js',
  'modules/permohonan/magic_approval.js',
  'modules/permohonan/rekapitulasi.js',
  'modules/permohonan/ip.js',
  'modules/permohonan/ik.js',
  'modules/permohonan/wfh.js',
  'modules/pkp/pkp.js',
  'modules/jobdes/jobdes.js',
  'modules/sk/sk_builder.js',
  'modules/sk/sk.js',
  'modules/sop/sop.js',
  'modules/pdf_viewer/pdf_viewer.js',
  'modules/kinerja/kinerja.js',
  'modules/eoffice/eoffice.js',
  'modules/eoffice/kgb.js',
  'modules/eoffice/rapat.js',
  'modules/eoffice/apel.js',
  'modules/pegawai/pegawai.js',
  'modules/aktivitas/aktivitas.js',
  'modules/referensi/referensi.js'
];

const CETAK_SCRIPTS = [
  'modules/permohonan/cetak/cetak_cuti.js',
  'modules/permohonan/cetak/cetak_st.js',
  'modules/permohonan/cetak/cetak_spd.js',
  'modules/permohonan/cetak/cetak_plh.js',
  'modules/jobdes/cetak/cetak_jobdes.js',
  'modules/pkp/cetak/cetak_pk.js',
  'modules/pkp/cetak/cetak_pck.js',
  'modules/pkp/cetak/cetak_rekap_pkp.js',
  'modules/permohonan/cetak/cetak_ip.js',
  'modules/permohonan/cetak/cetak_ik.js',
  'modules/permohonan/cetak/cetak_wfh_rencana.js',
  'modules/permohonan/cetak/cetak_wfh_laporan.js',
  'modules/eoffice/cetak/js_cetak_kgb.js',
  'modules/eoffice/cetak/js_cetak_undangan.js',
  'modules/eoffice/cetak/js_cetak_hadir.js',
  'modules/eoffice/cetak/js_cetak_notula.js'
];

function readBuildVersion() {
  const indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const m = indexSrc.match(/window\.APP_BUILD_VER\s*=\s*'(\d+\.\d+\.\d+)'/);
  return m ? m[1] : '3.9.91';
}

function minifyJs(source, filename) {
  const result = esbuild.transformSync(source, {
    loader: 'js',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
    drop: isDebug ? [] : ['console', 'debugger']
  });
  new vm.Script(result.code, { filename });
  return result.code;
}

function buildBootSource(appBuildVer) {
  return `
(async function initBundledTranskep() {
  const APP_BUILD_VER = window.APP_BUILD_VER || '${appBuildVer}';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchJson(url, attempt = 0) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' saat memuat ' + url);
      return await res.json();
    } catch (err) {
      if (attempt < 1) {
        await sleep(350);
        return fetchJson(url, attempt + 1);
      }
      throw err;
    }
  }

  const loadScript = (src, attempt = 0) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src + '?v=' + APP_BUILD_VER;
    s.onload = () => {
      try { s.remove(); } catch (e) {}
      resolve();
    };
    s.onerror = async (e) => {
      try { s.remove(); } catch (err) {}
      if (attempt < 1) {
        await sleep(350);
        try {
          await loadScript(src, attempt + 1);
          resolve();
        } catch (retryErr) {
          reject(retryErr);
        }
        return;
      }
      console.error('Gagal memuat bundle script:', src, e);
      resolve();
    };
    document.body.appendChild(s);
  });

  try {
    const fetchedViews = await fetchJson('dist/views.min.json?v=' + APP_BUILD_VER);
    for (const item of fetchedViews) {
      const el = document.getElementById(item.slot);
      if (el) el.outerHTML = item.html;
    }

    let cetakPromise = null;
    window.ensureCetakTemplatesLoaded = function () {
      if (cetakPromise) return cetakPromise;
      cetakPromise = (async () => {
        const host = document.getElementById('cetak-templates-host');
        if (!host || host.dataset.loaded === '1') return;
        const cetakHtmls = await fetchJson('dist/cetak_views.min.json?v=' + APP_BUILD_VER);
        host.innerHTML = cetakHtmls.join('\\n');
        host.dataset.loaded = '1';
      })().catch((err) => {
        cetakPromise = null;
        console.warn('Gagal memuat template cetak deferred:', err);
      });
      return cetakPromise;
    };

    await loadScript('dist/app.min.js');
    await loadScript('dist/cetak.min.js');

    document.dispatchEvent(new Event('DOMContentLoaded'));
    window.dispatchEvent(new Event('load'));

    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => { window.ensureCetakTemplatesLoaded(); }, { timeout: 1500 });
    } else {
      setTimeout(() => { window.ensureCetakTemplatesLoaded(); }, 800);
    }

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.protocol === 'http:')) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          if (reg.scope && reg.scope.includes('/transkep-web')) {
            reg.unregister().catch(() => {});
          }
        }
      }).catch(() => {});

      navigator.serviceWorker.register('./sw.js?v=' + APP_BUILD_VER)
        .then((reg) => {
          if (reg.update) reg.update();
        })
        .catch(() => {});
    }
  } catch (err) {
    console.error('Terjadi kesalahan inisialisasi:', err);
  }
})();
`;
}

function formatKb(bytes) {
  return (bytes / 1024).toFixed(1) + ' KB';
}

function buildAll() {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  const appBuildVer = readBuildVersion();
  const outputs = [];

  // 1. dist/particles.min.js
  const particlesRaw = fs.readFileSync(path.join(ROOT, PARTICLES_SCRIPT), 'utf8');
  const particlesMin = minifyJs(particlesRaw, 'dist/particles.min.js');
  fs.writeFileSync(path.join(DIST_DIR, 'particles.min.js'), particlesMin, 'utf8');
  outputs.push(['dist/particles.min.js', particlesRaw.length, particlesMin.length]);

  // 2. dist/app.min.js (7 CORE + 16 DATA + 24 CONTROLLER = 47 files)
  const appFiles = [...CORE_SCRIPTS, ...DATA_SCRIPTS, ...CONTROLLER_SCRIPTS];
  const appRaw = appFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  const appMin = minifyJs(appRaw, 'dist/app.min.js');
  fs.writeFileSync(path.join(DIST_DIR, 'app.min.js'), appMin, 'utf8');
  outputs.push(['dist/app.min.js', appRaw.length, appMin.length]);

  // 3. dist/cetak.min.js (16 CETAK files)
  const cetakRaw = CETAK_SCRIPTS.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  const cetakMin = minifyJs(cetakRaw, 'dist/cetak.min.js');
  fs.writeFileSync(path.join(DIST_DIR, 'cetak.min.js'), cetakMin, 'utf8');
  outputs.push(['dist/cetak.min.js', cetakRaw.length, cetakMin.length]);

  // 4. dist/views.min.json (21 VIEW_SLOTS, urutan slot-sk sebelum nested slot-sk-builder/revisi terjaga)
  const viewsList = VIEW_SLOTS.map((item) => ({
    slot: item.slot,
    html: fs.readFileSync(path.join(ROOT, item.file), 'utf8').trim()
  }));
  const viewsRawLen = viewsList.reduce((acc, x) => acc + x.html.length, 0);
  const viewsJson = JSON.stringify(viewsList);
  fs.writeFileSync(path.join(DIST_DIR, 'views.min.json'), viewsJson, 'utf8');
  outputs.push(['dist/views.min.json', viewsRawLen, viewsJson.length]);

  // 5. dist/cetak_views.min.json (16 CETAK_TEMPLATES)
  const cetakViews = CETAK_TEMPLATES.map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8').trim());
  const cetakViewsRawLen = cetakViews.reduce((acc, x) => acc + x.length, 0);
  const cetakViewsJson = JSON.stringify(cetakViews);
  fs.writeFileSync(path.join(DIST_DIR, 'cetak_views.min.json'), cetakViewsJson, 'utf8');
  outputs.push(['dist/cetak_views.min.json', cetakViewsRawLen, cetakViewsJson.length]);

  // 6. dist/boot.min.js
  const bootRaw = buildBootSource(appBuildVer);
  const bootMin = minifyJs(bootRaw, 'dist/boot.min.js');
  fs.writeFileSync(path.join(DIST_DIR, 'boot.min.js'), bootMin, 'utf8');
  outputs.push(['dist/boot.min.js', bootRaw.length, bootMin.length]);

  console.log(`Built 6 frontend bundles (v${appBuildVer}, mode: ${isDebug ? 'DEBUG' : 'PROD drop console/debugger'}):`);
  for (const [name, rawLen, minLen] of outputs) {
    console.log(`  - ${name.padEnd(26)} ${formatKb(rawLen).padStart(9)} -> ${formatKb(minLen).padStart(9)}`);
  }
}

buildAll();

if (isWatch) {
  let timer = null;
  let lastFile = '';
  const watchDirs = ['core', 'modules'];
  console.log('\n[WATCH] Memantau perubahan core/ & modules/ (Ctrl+C untuk berhenti)...');
  for (const dir of watchDirs) {
    const fullDir = path.join(ROOT, dir);
    fs.watch(fullDir, { recursive: true }, (_eventType, filename) => {
      if (!filename || !/\.(js|html)$/i.test(filename)) return;
      lastFile = path.join(dir, filename).replace(/\\/g, '/');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const now = new Date().toLocaleTimeString('id-ID', { hour12: false });
        console.log(`\n[WATCH ${now}] Perubahan terdeteksi: ${lastFile}`);
        try {
          buildAll();
        } catch (err) {
          console.error(`[WATCH ${now}] Build gagal (menunggu perbaikan):`, err.message || err);
        }
      }, 200);
    });
  }
}
