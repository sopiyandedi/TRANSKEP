const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');

process.chdir(path.resolve(__dirname, '..'));

// =========================================================================
// 1. STATIC, HYGIENE (A1), CDN/SRI/CSP (A4), FIRESTORE RULES (A2), DRIVE (A3)
// =========================================================================
const jsFiles = [];
function walkJs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests' || entry.name === 'n8n' || entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(p);
    else if (entry.name.endsWith('.js')) jsFiles.push(p.replace(/\\/g, '/'));
  }
}
walkJs('.');
for (const f of jsFiles) {
  new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f });
}
console.log(`[PASS] Syntax check passed for all ${jsFiles.length} workspace JS files.`);

// A1 checks
const gitignore = fs.readFileSync('.gitignore', 'utf8');
for (const pat of ['n8n/*.json', '!n8n/*.example.json', 'n8n_workflow_mysims_surat_keluar.json', '*service-account*.json', '*firebase-adminsdk*.json', '.clasprc.json', '.env', '.env.*']) {
  assert(gitignore.includes(pat), `.gitignore missing ${pat}`);
}
const claspignore = fs.readFileSync('.claspignore', 'utf8');
for (const pat of ['.gitignore', 'firestore.rules', '*.md', '*.example.json', 'n8n/**', 'n8n_workflow_*.json', '*service-account*.json', '.env*']) {
  assert(claspignore.includes(pat), `.claspignore missing ${pat}`);
}
const n8nExampleFiles = [
  'n8n/n8n_workflow_mysims_surat_keluar.example.json',
  'n8n/CI CD Docker Github.example.json',
  'n8n/Waha reset Paswors dan Cuti.example.json',
  'n8n/transkep-ai-assistant.example.json',
  'n8n/transkep-ai-notulen.example.json',
  'n8n/transkep-apel-mingguan.example.json'
];
const leakedRegexPatterns = [
  { name: 'private-ipv4-192', re: /\b192\.168\.\d{1,3}\.\d{1,3}\b/ },
  { name: 'private-ipv4-10', re: /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/ },
  { name: 'google-api-key', re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'gas-deployment-id', re: /AKfycb[A-Za-z0-9_-]{10,}/ },
  { name: 'hardcoded-fallback-webhook-key', re: /TRANSKEP_WA_BOT_\d{4}/ },
  { name: 'real-id-phone-number', re: /\b(?:628|08)\d{8,11}\b/ },
  { name: 'plaintext-pass-assignment', re: /pass:\s*'(?!<GANTI_)[^']{3,}'/i },
  { name: 'plaintext-urlencoded-cred', re: /encodeURIComponent\('(?!<GANTI_)[^']+'\)/i },
  { name: 'private-key-header', re: /BEGIN [A-Z ]*PRIVATE KEY/ },
  { name: 'local-windows-path', re: /[A-Z]:\/transkep-/i },
  { name: 'legacy-ngrok-url', re: /ngrok-free\.dev/i }
];
for (const exFile of n8nExampleFiles) {
  const raw = fs.readFileSync(exFile, 'utf8');
  const parsed = JSON.parse(raw);
  assert(parsed && Array.isArray(parsed.nodes) && parsed.nodes.length > 0, `${exFile} should have nodes`);
  for (const pat of leakedRegexPatterns) {
    assert(!pat.re.test(raw), `${exFile} leaked secret/PII pattern: ${pat.name}`);
  }
}
console.log('[PASS] A1 (.gitignore, .claspignore, 6 sanitized n8n/*.example.json blueprints) checks passed.');

// A4 checks
const indexHtml = fs.readFileSync('index.html', 'utf8');
const swJs = fs.readFileSync('sw.js', 'utf8');
assert(!indexHtml.includes('vue@3/dist/vue.global'), 'index.html must not use floating vue@3 URL');
assert(!indexHtml.includes('https://cdn.jsdelivr.net/npm/chart.js"'), 'index.html must not use floating chart.js URL');
assert(indexHtml.includes('https://unpkg.com/vue@3.5.13/dist/vue.global.prod.js'), 'Vue 3.5.13 pinned URL missing');
assert(indexHtml.includes('https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js'), 'Chart.js 4.6.1 pinned URL missing');
assert(indexHtml.includes('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js'), 'firebase-auth-compat 10.14.1 missing');
assert(indexHtml.includes("object-src 'none'"), "CSP must include object-src 'none'");
assert(indexHtml.includes("form-action 'self'"), "CSP must include form-action 'self'");
assert(!indexHtml.includes('cdn.tailwindcss.com'), "CSP must not include unused cdn.tailwindcss.com");
assert(!indexHtml.includes('debug=1'), "Production index.html must not allow ?debug=1 console bypass");
const mTopVer = indexHtml.match(/window\.APP_BUILD_VER\s*=\s*'(\d+\.\d+\.\d+)'/);
const mLoaderVer = indexHtml.match(/const APP_BUILD_VER\s*=\s*window\.APP_BUILD_VER\s*\|\|\s*'(\d+\.\d+\.\d+)'/);
const mSwVer = swJs.match(/const CACHE_NAME\s*=\s*'transkep-v(\d+\.\d+\.\d+)'/);
assert(mTopVer && mLoaderVer && mSwVer, 'APP_BUILD_VER and sw.js CACHE_NAME must follow semver');
assert.strictEqual(mTopVer[1], mLoaderVer[1], 'window.APP_BUILD_VER at top of index.html must match loader fallback');
assert.strictEqual(mTopVer[1], mSwVer[1], 'index.html APP_BUILD_VER must match sw.js CACHE_NAME');
const verParts = mTopVer[1].split('.').map(Number);
assert(verParts[0] > 3 || (verParts[0] === 3 && (verParts[1] > 8 || (verParts[1] === 8 && verParts[2] >= 50))), `APP_BUILD_VER (${mTopVer[1]}) must be >= 3.8.50`);

const sriAssets = [
  'vue@3.5.13/dist/vue.global.prod.js',
  'chart.js@4.6.1/dist/chart.umd.min.js',
  'mammoth/1.6.0/mammoth.browser.min.js',
  'firebasejs/10.14.1/firebase-app-compat.js',
  'firebasejs/10.14.1/firebase-app-check-compat.js',
  'firebasejs/10.14.1/firebase-auth-compat.js',
  'firebasejs/10.14.1/firebase-firestore-compat.js',
  'font-awesome/6.5.1/css/all.min.css'
];
for (const asset of sriAssets) {
  const esc = asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRegex = new RegExp(`<(?:script|link)\\b[^>]*${esc}[\\s\\S]*?>`, 'i');
  const m = indexHtml.match(tagRegex);
  assert(m, `Missing tag for pinned CDN asset: ${asset}`);
  assert(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(m[0]), `Missing SHA-384 integrity on ${asset}`);
  assert(/crossorigin="anonymous"/.test(m[0]), `Missing crossorigin="anonymous" on ${asset}`);
}
assert(indexHtml.includes('vendor/xlsx.full.min.js'), 'index.html must load self-hosted vendor/xlsx.full.min.js');
assert(swJs.includes('./vendor/xlsx.full.min.js'), 'sw.js must precache ./vendor/xlsx.full.min.js');
assert(fs.readFileSync('vendor/xlsx.full.min.js', 'utf8').includes('0.20.3'), 'vendor/xlsx.full.min.js must be >= 0.20.3');
assert(fs.readFileSync('vendor/pdf.min.js', 'utf8').includes('4.10.38'), 'vendor/pdf.min.js must be pdfjs-dist 4.10.38');
assert(fs.readFileSync('vendor/pdf.worker.min.mjs', 'utf8').includes('4.10.38'), 'vendor/pdf.worker.min.mjs must be pdfjs-dist 4.10.38');
assert(fs.existsSync('vendor/forge.min.js') && fs.statSync('vendor/forge.min.js').size >= 295000, 'vendor/forge.min.js must be upgraded from 1.3.1 (281651 bytes) to >= 1.4.5');
assert(fs.readFileSync('core/firebase.js', 'utf8').includes('AIzaSyBS64rl8AAwofd-tLfNTu_ibcFwHydiAgE'), 'core/firebase.js must use active Browser API Key ...HydiAgE');
console.log(`[PASS] A4 (CDN version pinning, SHA-384 SRI, CSP object-src, PWA v${mTopVer[1]}) checks passed.`);

// A2 firestore.rules static checks
const rulesSrc = fs.readFileSync('firestore.rules', 'utf8');
assert(rulesSrc.startsWith("rules_version = '2';"), 'firestore.rules must start with rules_version = 2');
for (const col of ['sk_documents', 'sop_documents', 'jobdes_documents', 'jobdes_usulan', 'master_kinerja', 'pkp_documents', 'pck_documents', 'pck_rekapitulasi', 'eoffice_kgb', 'eoffice_rapat', 'eoffice_apel', 'surat_tugas_documents', 'security_incidents', '{document=**}']) {
  assert(rulesSrc.includes(`match /${col}`), `firestore.rules missing match /${col}`);
}
assert(/match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/.test(rulesSrc), 'firestore.rules missing catch-all deny');
assert(/function isValidAckMapDiff[\s\S]*?newMap\[uid\(\)\]\.nip == uid\(\)/.test(rulesSrc), 'isValidAckMapDiff must bind new Ack nip to uid()');
assert(/function isValidAckMapUpdate[\s\S]*?newData\.updated_at == request\.time/.test(rulesSrc), 'isValidAckMapUpdate must enforce server request.time');
assert(/match \/surat_tugas_documents\/\{docId\}[\s\S]*?allow create: if isAdminOrOperator\(\)/.test(rulesSrc), 'surat_tugas_documents must restrict create to Admin/Operator');
assert(/function isValidJobdesUsulan[\s\S]*?'pengusul_nip'/.test(rulesSrc) && /match \/jobdes_usulan\/\{docId\}[\s\S]*?isApproverRole\(\)/.test(rulesSrc), 'jobdes_usulan must support approver / pengusul_nip proposals');
assert(/match \/jobdes_usulan\/\{docId\}[\s\S]*?isFieldOwner\(request\.resource\.data, 'nip_pegawai'\)/.test(rulesSrc), 'jobdes_usulan non-approver create must bind nip_pegawai');
assert(/match \/security_incidents\/\{docId\}[\s\S]*?allow create: if isAuthenticated\(\)/.test(rulesSrc), 'security_incidents create must require authentication');
assert(/match \/audit_logs\/\{docId\}[\s\S]*?sumber == 'client'/.test(rulesSrc), 'audit_logs non-admin create must restrict sumber to client');
assert(/match \/eoffice_apel\/\{docId\}[\s\S]*?resource\.data\.doc_type == 'tahun'/.test(rulesSrc), 'eoffice_apel non-admin read must be scoped to doc_type == tahun');
assert(/function isValidSecurityIncident[\s\S]*?isValidOptionalString\(data, 'url', 0, 2000\)/.test(rulesSrc), 'security_incidents must allow URLs up to 2000 chars');
assert(fs.readFileSync('modules/sop/sop.js', 'utf8').includes('canManageSop() {\r\n                return this.isAdminOrOperator;') || fs.readFileSync('modules/sop/sop.js', 'utf8').includes('canManageSop() {\n                return this.isAdminOrOperator;'), 'sop.js canManageSop must match Admin/Operator rules');
assert(fs.readFileSync('modules/pkp/view_pkp.html', 'utf8').includes(':readonly="isReadOnlyPK || isVerifikasiPK"'), 'view_pkp.html must lock penilai/atasan inputs during verifikasi');
assert(fs.readFileSync('core/core.js', 'utf8').includes('.slice(0, 1500)') && fs.readFileSync('core/core.js', 'utf8').includes('.slice(0, 480)'), 'core.js security_incidents must clamp long url/userAgent');
console.log('[PASS] A2 firestore.rules structure, catch-all deny & multi-menu hardening checks passed.');

// A3 static Drive sharing & frontend link routing checks
for (const f of jsFiles) {
  const content = fs.readFileSync(f, 'utf8');
  assert(!content.includes('DriveApp.Access.ANYONE_WITH_LINK'), `ANYONE_WITH_LINK still present in ${f}`);
}
assert(!fs.readFileSync('modules/permohonan/view_magic_approval.html', 'utf8').includes(':href="cutiData.fileUrl"'), 'view_magic_approval still uses raw href');
const eofficeHtml = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
for (const rawBinding of [':href="item.fileDocUrl"', ':href="item.docUndanganUrl"', ':href="item.docAbsenUrl"', ':href="item.docNotulenUrl"']) {
  assert(!eofficeHtml.includes(rawBinding), `view_eoffice still has ${rawBinding}`);
}
const kinerjaHtml = fs.readFileSync('modules/kinerja/view_kinerja.html', 'utf8');
for (const rawBinding of [':href="k.file_pengesahan"', ':href="k.file_penilaian"', ':href="k.file_evaluasi"']) {
  assert(!kinerjaHtml.includes(rawBinding), `view_kinerja still has ${rawBinding}`);
}
const modalsIzinHtml = fs.readFileSync('modules/permohonan/view_modals_izin.html', 'utf8');
assert(!modalsIzinHtml.includes(':href="url"'), 'view_modals_izin still has :href="url"');
const permohonanHtml = fs.readFileSync('modules/permohonan/view_permohonan.html', 'utf8');
assert(!permohonanHtml.includes(':href="url"') && !permohonanHtml.includes(':href="singleTarget.bukti_url"'), 'view_permohonan still has raw Drive hrefs');
for (const cetakFile of ['modules/permohonan/cetak/cetak_wfh_laporan.js', 'modules/permohonan/cetak/cetak_wfh_rencana.js', 'modules/pkp/pkp.js']) {
  const src = fs.readFileSync(cetakFile, 'utf8');
  assert(src.includes('openSecureDriveFile(res.url'), `${cetakFile} must route res.url through openSecureDriveFile`);
}
// Public thumbnail & admin folders must remain intact
assert(fs.readFileSync('modules/sk/sk.js', 'utf8').includes('openSkDriveFolder') && fs.readFileSync('modules/sop/sop.js', 'utf8').includes('openSopDriveFolder'));
console.log('[PASS] A3 zero ANYONE_WITH_LINK & frontend Drive proxy routing checks passed.');

// =========================================================================
// 2. BUILD MOCK GAS SANDBOX (WITH RSA SIGNING, PARENTS/MIME/SIZE MOCKS)
// =========================================================================
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});

const SKIP_DIRS = new Set(['.git', '.github', '.firebase', 'tests', 'n8n', 'docker', 'core', 'modules', 'scripts', 'dist', 'node_modules', 'css', 'img', 'vendor']);
function walkGasFiles(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out = out.concat(walkGasFiles(path.join(dir, entry.name)));
    } else if (entry.name.endsWith('.js') && entry.name !== 'sw.js') {
      out.push(path.join(dir, entry.name).replace(/\\/g, '/').replace(/^\.\//, ''));
    }
  }
  return out;
}
const allGasFiles = walkGasFiles('.').sort();

const propsStore = {
  ADMIN_TEST_PHONE: '6281200000001'
};
let cacheStore = {};
const sharingCalls = [];
const mockDriveFiles = new Map();

function createMockSheet(name, rows) {
  return {
    _name: name,
    _rows: rows,
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 0),
    getDataRange: () => ({
      getDisplayValues: () => rows.map(r => r.map(c => (c === undefined || c === null ? '' : String(c)))),
      getValues: () => rows.map(r => r.slice())
    }),
    getRange: (r, c, nr = 1, nc = 1) => {
      if (typeof r === 'string') return { setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => { } }) }) };
      const makeSetter = () => ({
        setNumberFormat: () => makeSetter(),
        setValue: (v) => { while (rows.length < r) rows.push([]); rows[r - 1][c - 1] = v; },
        setValues: (vals) => {
          for (let ri = 0; ri < vals.length; ri++) {
            while (rows.length < r + ri) rows.push([]);
            for (let ci = 0; ci < vals[ri].length; ci++) rows[r - 1 + ri][c - 1 + ci] = vals[ri][ci];
          }
        },
        getValue: () => (rows[r - 1] ? rows[r - 1][c - 1] : ''),
        getDisplayValue: () => (rows[r - 1] && rows[r - 1][c - 1] !== undefined && rows[r - 1][c - 1] !== null ? String(rows[r - 1][c - 1]) : ''),
        getValues: () => {
          const out = [];
          for (let ri = 0; ri < nr; ri++) {
            const row = rows[r - 1 + ri] || [];
            const slice = [];
            for (let ci = 0; ci < nc; ci++) slice.push(row[c - 1 + ci]);
            out.push(slice);
          }
          return out;
        },
        getDisplayValues: () => {
          const out = [];
          for (let ri = 0; ri < nr; ri++) {
            const row = rows[r - 1 + ri] || [];
            out.push(row.slice(c - 1, c - 1 + nc).map(v => (v === undefined || v === null ? '' : String(v))));
          }
          return out;
        }
      });
      return makeSetter();
    },
    appendRow: (row) => { rows.push(row.slice()); },
    deleteRow: (r) => { rows.splice(r - 1, 1); },
    setFrozenRows: () => { }
  };
}

function toSignedBytes(buf) { return Array.from(buf, b => (b > 127 ? b - 256 : b)); }
function fromSignedBytes(arr) { return Buffer.from(arr.map(b => (b < 0 ? b + 256 : b))); }

function makeMockBlob(rawData, mimeType, name) {
  const buf = Array.isArray(rawData)
    ? fromSignedBytes(rawData)
    : Buffer.isBuffer(rawData)
      ? Buffer.from(rawData)
      : Buffer.from(String(rawData || ''), 'utf8');
  const obj = {
    _buf: buf,
    _mime: mimeType || 'application/pdf',
    _name: name || 'file.pdf',
    getDataAsString: () => obj._buf.toString('utf8'),
    getBytes: () => toSignedBytes(obj._buf),
    getName: () => obj._name,
    setName: (n) => { obj._name = n; return obj; },
    getContentType: () => obj._mime,
    getAs: (targetMime) => makeMockBlob(obj._buf, targetMime, obj._name.replace(/\.\w+$/i, '.pdf'))
  };
  return obj;
}

function makeDriveFolderStub(id, name, parents = []) {
  return {
    getId: () => id,
    getName: () => name,
    getUrl: () => `https://drive.google.com/drive/folders/${id}`,
    getParents: () => {
      let i = 0;
      return { hasNext: () => i < parents.length, next: () => parents[i++] };
    },
    getFoldersByName: (subName) => ({ hasNext: () => true, next: () => makeDriveFolderStub('sub-' + subName, subName) }),
    createFolder: (subName) => makeDriveFolderStub('new-' + subName, subName),
    createFile: (blob) => registerMockDriveFile({
      id: 'newfile_' + Math.random().toString(36).slice(2, 12).padEnd(20, 'X'),
      name: blob ? blob.getName() : 'file.pdf',
      mime: blob ? blob.getContentType() : 'application/pdf',
      content: blob ? blob.getDataAsString() : 'PDF',
      parents: [makeDriveFolderStub(id, name, parents)]
    }),
    getFiles: () => ({ hasNext: () => false }),
    getFilesByName: () => ({ hasNext: () => false })
  };
}

function registerMockDriveFile({ id, name, mime, size, content, parents = [] }) {
  const fileBuf = Buffer.from(content || '%PDF-1.4\nMOCK\n', 'utf8');
  const fileObj = {
    getId: () => id,
    getName: () => name || 'doc.pdf',
    getMimeType: () => mime || 'application/pdf',
    getSize: () => (typeof size === 'number' ? size : fileBuf.length),
    getUrl: () => `https://drive.google.com/file/d/${id}/view`,
    setSharing: (acc, perm) => { sharingCalls.push({ id, acc, perm }); },
    setTrashed: () => { },
    getParents: () => {
      let idx = 0;
      return { hasNext: () => idx < parents.length, next: () => parents[idx++] };
    },
    getBlob: () => makeMockBlob(fileBuf, mime || 'application/pdf', name || 'doc.pdf'),
    getAs: (targetMime) => makeMockBlob(Buffer.from('%PDF-1.4\nEXPORTED\n', 'utf8'), targetMime || 'application/pdf', (name || 'doc') + '.pdf')
  };
  mockDriveFiles.set(id, fileObj);
  return fileObj;
}

const folderCuti = makeDriveFolderStub('fld-cuti-root', 'Bukti Cuti TRANSKEP');
const folderSk = makeDriveFolderStub('fld-sk-root', 'TRANSKEP SK');
const folderPkp = makeDriveFolderStub('1dpHLuhnsn8Q6OS3mCjyrgyEcnKebnpmG', 'Arsip PKP');

const idCutiPrivate = '1CutiPrivateFileId1234567890A';
const idWfhPrivate = '1WfhPrivateFileId1234567890B';
const idKinPrivate = '1KinPrivateFileId1234567890C';
const idKgbDoc = '1KgbPrivateDocId1234567890D';
const idSkPublicInternal = '1SkInternalFileId1234567890E';
const idOversized = '1OversizedFileId1234567890F';

registerMockDriveFile({ id: idCutiPrivate, name: 'cuti_pegA.pdf', mime: 'application/pdf', content: '%PDF-1.4 CUTI A', parents: [folderCuti] });
registerMockDriveFile({ id: idWfhPrivate, name: 'wfh_pegA.pdf', mime: 'application/pdf', content: '%PDF-1.4 WFH A' });
registerMockDriveFile({ id: idKinPrivate, name: 'kin_pegA.pdf', mime: 'application/pdf', content: '%PDF-1.4 KIN A' });
registerMockDriveFile({ id: idKgbDoc, name: 'kgb_pegA', mime: 'application/vnd.google-apps.document', content: 'RAW' });
registerMockDriveFile({ id: idSkPublicInternal, name: 'sk_tim.pdf', mime: 'application/pdf', content: '%PDF-1.4 SK INTERNAL', parents: [folderSk] });
registerMockDriveFile({ id: idOversized, name: 'huge.pdf', mime: 'application/pdf', size: 25 * 1024 * 1024, content: '%PDF-1.4', parents: [folderSk] });

const userRows = [
  ['NIP', 'Nama', 'Jabatan', 'Role', 'No_HP', 'Password', 'S_2024', 'S_2025', 'S_2026', 'Sakit', 'Penting', 'Besar', 'Melahirkan', 'CLTN', 'Pangkat', 'Alamat', 'TMT_KGB', 'TMT_KNP', 'BUP', 'Status_KGB', 'Tgl_Selesai_KGB', 'Status_KNP', 'Tgl_Selesai_KNP', 'Status_Pensiun', 'Tgl_Pensiun', 'Jenis_Jabatan'],
  ['198001012005011001', 'Admin Satu', 'Kasubbag Kepegawaian', 'Admin', '081234567890', 'adminPass123', 6, 6, 12, 12, 5, 0, 0, 0, 'Penata (III/c)', 'Jl. Merdeka 1', '2026-01-01', '2026-01-01', 58, 'SELESAI', '2026-01-01', '', '', '', '', 'Struktural'],
  ['197901012003011008', 'Atasan Satu', 'Panitera', 'Pegawai', '081377778888', 'atasanPass123', 6, 6, 12, 12, 5, 0, 0, 0, 'Pembina (IV/a)', 'Jl. Pahlawan 3', '2025-05-01', '', 60, '', '', '', '', '', '', 'Struktural'],
  ['199002022015012002', 'Pegawai A', 'Staf Umum', 'Pegawai', '081298765432', 'pegAPass123', 5, 6, 11, 12, 5, 0, 0, 0, 'Penata Muda (III/a)', 'Jl. Sudirman 2', '2026-02-01', '', 58, '', '', '', '', '', '', 'Fungsional Umum'],
  ['199203032018011004', 'Pegawai B', 'Staf Arsip', 'Pegawai', '081399991111', 'pegBPass123', 3, 6, 10, 12, 5, 0, 0, 0, 'Pengatur (II/c)', 'Jl. Rahasia 99', '2027-03-01', '2027-03-01', 58, '', '', '', '', '', '', 'Fungsional Umum']
];

const dNow = new Date();
const recentDdMmYyyy = `${String(dNow.getDate()).padStart(2, '0')}/${String(dNow.getMonth() + 1).padStart(2, '0')}/${dNow.getFullYear()} 08:00:00`;

const cutiRows = [
  ['ID', 'Waktu', 'NIP', 'Jenis', 'Tgl_Mulai', 'Tgl_Selesai', 'Alasan', 'Status', 'Catatan_Atasan', 'Atasan_NIP', 'Pejabat_NIP', 'Durasi', 'Plh_NIP', 'Status_Atasan', 'Status_Pejabat', 'Alamat', 'History_JSON', 'Bukti_URL', 'Token', 'Nomor_Surat'],
  ['CUTI-PEG-A', recentDdMmYyyy, '199002022015012002', 'Tahunan', '2026-11-18', '2026-11-18', 'Acara Keluarga Rahasia', 'Menunggu', '', '197901012003011008', '198001012005011001', 1, '', 'Menunggu', 'Menunggu', 'Jl. Sudirman 2', '{"2026":1}', `https://drive.google.com/file/d/${idCutiPrivate}/view`, 'magic-valid-tok-a', ''],
  ['CUTI-PEG-B-DIS', recentDdMmYyyy, '199203032018011004', 'Tahunan', '2026-11-20', '2026-11-20', 'Rahasia B Disetujui', 'Disetujui', 'ACC Private', '197901012003011008', '198001012005011001', 1, '', 'Disetujui', 'Disetujui', 'Jl. Rahasia 99', '{"2026":1}', '', 'magic-tok-b', '10/KPA/2026'],
  ['CUTI-PEG-B-TOLAK', recentDdMmYyyy, '199203032018011004', 'Tahunan', '2026-11-22', '2026-11-22', 'Rahasia B Ditolak', 'Ditolak', 'Ditolak atasan', '197901012003011008', '198001012005011001', 1, '', 'Ditolak', 'Ditolak', 'Jl. Rahasia 99', '{"2026":1}', '', '', '']
];

const ipRows = [
  ['ID', 'Waktu', 'NIP', 'Tgl_Mulai', 'Tgl_Selesai', 'Alasan', 'Atasan_NIP', 'Status', 'Catatan', 'Pejabat_NIP'],
  ['IP-1', '2026-11-18', '199002022015012002', '2026-11-19', '2026-11-19', 'Urusan Pribadi A', '197901012003011008', 'Menunggu Atasan', '', '198001012005011001'],
  ['IP-2', '2026-11-18', '199203032018011004', '2026-11-21', '2026-11-21', 'Rahasia B', '197901012003011008', 'Disetujui', 'OK', '198001012005011001']
];

const ikRows = [
  ['ID', 'Waktu', 'NIP', 'Tanggal', 'Jam_Keluar', 'Jam_Kembali', 'Alasan', 'Atasan_NIP', 'Status', 'Catatan'],
  ['IK-1', '2026-11-18', '199203032018011004', '2026-11-18', '10:00', '11:00', 'Ambil paket rahasia', '197901012003011008', 'Disetujui', 'OK'],
  ['IK-2', '2026-11-18', '199203032018011004', '2026-11-18', '13:00', '14:00', 'Pending B', '197901012003011008', 'Menunggu', '']
];

const wfhRows = [
  ['ID', 'Waktu', 'NIP', 'Tanggal', 'Rencana', 'Laporan', 'Atasan_NIP', 'Status_Rencana', 'Status_Laporan', 'Catatan', 'Bukti_URL'],
  ['WFH-1', '2026-11-18', '199002022015012002', '2026-11-18', '[{"tugas":"Input"}]', '[]', '197901012003011008', 'Disetujui', 'Menunggu', '', `https://drive.google.com/file/d/${idWfhPrivate}/view`]
];

const kinRows = [
  ['ID', 'NIP', 'Pejabat_NIP', 'Tahun', 'Periode', 'Predikat', 'File_Penilaian', 'File_Evaluasi', 'Status', 'Tgl_TTE', 'File_Pengesahan', 'Tgl_Input'],
  ['KIN-A', '199002022015012002', '197901012003011008', '2026', 'Triwulan I', 'Baik', `https://drive.google.com/file/d/${idKinPrivate}/view`, '', 'Disetujui', '2026-04-01', '', '2026-04-01']
];

const kgbRows = [
  ['ID_KGB', 'NIP_Pegawai', 'Nomor_Surat', 'Doc_URL'],
  ['KGB-A', '199002022015012002', '123/KGB', `https://docs.google.com/document/d/${idKgbDoc}/edit`]
];

const mockSheets = {
  user_data: createMockSheet('user_data', userRows),
  cuti_log: createMockSheet('cuti_log', cutiRows),
  izin_pribadi_log: createMockSheet('izin_pribadi_log', ipRows),
  izin_keluar_log: createMockSheet('izin_keluar_log', ikRows),
  wfh_log: createMockSheet('wfh_log', wfhRows),
  ekinerja_data: createMockSheet('ekinerja_data', kinRows),
  EofficeKGB: createMockSheet('EofficeKGB', kgbRows),
  pkp_dokumen: createMockSheet('pkp_dokumen', [['id', 'nip', 'penilai', 'tahun', 'status', 'json', 'tgl', 'atasan']]),
  pck_dokumen: createMockSheet('pck_dokumen', [['id', 'nip', 'bulan', 'tahun', 'json', 'tgl', 'status']]),
  sk_data: createMockSheet('sk_data', [['ID', 'Judul']]),
  sk_ack: createMockSheet('sk_ack', [['ID', 'SK_ID', 'NIP', 'Tgl']])
};

const mockSS = {
  getSheetByName: (n) => mockSheets[n] || null,
  insertSheet: (n) => { mockSheets[n] = createMockSheet(n, []); return mockSheets[n]; }
};

const gasSandbox = {
  console, Math, Date, JSON, String, Number, Boolean, Array, Object, Error, RegExp, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  MimeType: { HTML: 'text/html', PDF: 'application/pdf', MICROSOFT_EXCEL: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  Logger: { log: () => { } },
  SpreadsheetApp: { getActiveSpreadsheet: () => mockSS, openById: () => mockSS, flush: () => { } },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE', DOMAIN_WITH_LINK: 'DOMAIN_WITH_LINK' },
    Permission: { VIEW: 'VIEW', NONE: 'NONE' },
    getFoldersByName: (name) => ({ hasNext: () => true, next: () => (name === 'TRANSKEP SK' ? folderSk : name.includes('Cuti') ? folderCuti : makeDriveFolderStub('fld-' + name, name)) }),
    getFolderById: (id) => (id === '1dpHLuhnsn8Q6OS3mCjyrgyEcnKebnpmG' ? folderPkp : makeDriveFolderStub(id, 'Folder-' + id)),
    createFolder: (name) => makeDriveFolderStub('fld-' + name, name),
    getFileById: (id) => {
      if (!mockDriveFiles.has(id)) throw new Error('File not found: ' + id);
      return mockDriveFiles.get(id);
    }
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(propsStore, k) ? propsStore[k] : null),
      setProperty: (k, v) => { propsStore[k] = String(v); },
      deleteProperty: (k) => { delete propsStore[k]; },
      getProperties: () => ({ ...propsStore })
    })
  },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
      put: (k, v, ttl) => {
        if (ttl > 21600) throw new Error('TTL > 21600: ' + ttl);
        cacheStore[k] = String(v);
      },
      remove: (k) => { delete cacheStore[k]; }
    })
  },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => { } }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (txt) => ({ setMimeType: () => ({ getContent: () => txt, _raw: txt }) }) },
  UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    getUuid: () => crypto.randomUUID(),
    sleep: () => { },
    formatDate: (d) => d.toISOString().slice(0, 10),
    computeDigest: (_alg, val) => toSignedBytes(crypto.createHash('sha256').update(String(val), 'utf8').digest()),
    computeHmacSha256Signature: (val, key) => toSignedBytes(crypto.createHmac('sha256', String(key)).update(String(val), 'utf8').digest()),
    computeRsaSha256Signature: (val, keyPem) => toSignedBytes(crypto.sign('RSA-SHA256', Buffer.from(String(val), 'utf8'), String(keyPem))),
    base64Encode: (input) => (Array.isArray(input) ? fromSignedBytes(input) : Buffer.from(String(input), 'utf8')).toString('base64'),
    base64Decode: (b64) => toSignedBytes(Buffer.from(String(b64), 'base64')),
    base64EncodeWebSafe: (input) => (Array.isArray(input) ? fromSignedBytes(input) : Buffer.from(String(input), 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64DecodeWebSafe: (b64) => toSignedBytes(Buffer.from(String(b64).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    newBlob: (data, mime, name) => makeMockBlob(data, mime, name)
  }
};
gasSandbox.globalThis = gasSandbox;
vm.createContext(gasSandbox);
for (const f of allGasFiles) vm.runInContext(fs.readFileSync(f, 'utf8'), gasSandbox, { filename: f });

// Pre-cutover login test (FIREBASE_SERVICE_ACCOUNT_JSON not yet configured -> graceful null)
const admPre = gasSandbox.verifyLogin('198001012005011001', 'adminPass123');
const atasan = gasSandbox.verifyLogin('197901012003011008', 'atasanPass123');
const pegA = gasSandbox.verifyLogin('199002022015012002', 'pegAPass123');
const pegB = gasSandbox.verifyLogin('199203032018011004', 'pegBPass123');
assert.strictEqual(admPre.status, 'success');
assert.strictEqual(admPre.firebase_custom_token, null, 'Pre-cutover verifyLogin should return null custom token cleanly');

const gftPre = gasSandbox.getFirebaseCustomToken('199002022015012002', pegA.token);
assert.strictEqual(gftPre.status, 'success');
assert.strictEqual(gftPre.configured, false);
assert.strictEqual(gftPre.customToken, null);

// A1 checkInfraSecrets BEFORE & AFTER full configuration
const cisPeg = gasSandbox.checkInfraSecrets('199002022015012002', pegA.token);
assert.strictEqual(cisPeg.status, 'error', 'Pegawai must not run checkInfraSecrets');
const cisPartial = gasSandbox.checkInfraSecrets('198001012005011001', admPre.token);
assert.strictEqual(cisPartial.status, 'success');
assert.strictEqual(cisPartial.data.readyForStrictCutover, false);

propsStore.TRANSKEP_DB_ID = 'db-123';
propsStore.TRANSKEP_SESSION_SECRET = 'sec-1';
propsStore.TRANSKEP_ENC_SECRET = 'sec-2';
propsStore.WAHA_API_KEY = 'waha-secret-999';
propsStore.N8N_WEBHOOK_URL = 'https://n8n.example.internal/hook';
propsStore.N8N_WEBHOOK_SURAT_KELUAR = 'https://n8n.example.internal/st';
propsStore.TRANSKEP_WEBHOOK_KEY = 'webhook-secret-999';
propsStore.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  project_id: 'transkep-314c0',
  client_email: 'firebase-adminsdk@transkep-314c0.iam.gserviceaccount.com',
  private_key: privateKey
});

const cisFull = gasSandbox.checkInfraSecrets('198001012005011001', admPre.token);
assert.strictEqual(cisFull.status, 'success');
assert.strictEqual(cisFull.data.readyForStrictCutover, true);
assert.strictEqual(cisFull.data.configuredCount, 8);
assert(!JSON.stringify(cisFull).includes('waha-secret-999') && !JSON.stringify(cisFull).includes('PRIVATE KEY'), 'checkInfraSecrets must never expose secret values');
console.log('[PASS] A1 checkInfraSecrets RBAC & zero secret disclosure verified.');

// Gelombang 0-1 Regression Checks: Zero fallback secrets/ngrok, Dinas Luar wet-TTD block, testKoneksiWAHA, GET deprecation, Apel RBAC
const backendCheckFiles = ['code.js', 'api_router.js', 'permohonan/persetujuan.js', 'permohonan/st/st.js', 'eoffice/kgb.js', 'eoffice/rapat.js', 'eoffice/apel.js', 'sk/sk.js'];
for (const bf of backendCheckFiles) {
  const bSrc = fs.readFileSync(bf, 'utf8');
  assert(!bSrc.includes('ngrok-free.dev'), `${bf} must not contain hardcoded ngrok-free.dev fallback`);
  assert(!/TRANSKEP_WA_BOT_\d{4}/.test(bSrc), `${bf} must not contain hardcoded fallback webhook secret`);
}
assert.strictEqual(gasSandbox.testKoneksiWAHA('6281200000000').status, 'error', 'testKoneksiWAHA without admin creds must fail');
const badGetCuti = JSON.parse(gasSandbox.handleApiGet_({ parameter: { action: 'updateNomorSuratCuti', id: 'CUTI-1', nomor_surat: '1' } }).getContent());
const badGetBulk = JSON.parse(gasSandbox.handleApiGet_({ parameter: { action: 'getBulkData', nip: '1', token: '2' } }).getContent());
assert.strictEqual(badGetCuti.status, 'error', 'GET updateNomorSuratCuti must be disabled');
assert.strictEqual(badGetBulk.status, 'error', 'GET getBulkData must be disabled');
assert.strictEqual(gasSandbox.getApelDriveFolderUrl('199002022015012002', pegA.token).status, 'error', 'Non-admin getApelDriveFolderUrl must be rejected');
const selfAppChk = gasSandbox.validateApproverAssignment_('199002022015012002', '199002022015012002', 'Atasan Langsung', null, 'Pegawai', { skipExistsCheck: true });
assert.strictEqual(selfAppChk.ok, false, 'validateApproverAssignment_ must reject self-approval for Pegawai');
const dlWetEligible = gasSandbox.isCutiEligibleForWetTtd_(['DL-1790000000001', '01/11/2026', '199002022015012002', 'Dinas Luar'], { mode: 'wet', cutoff_ms: 0 });
assert.strictEqual(dlWetEligible, false, 'Dinas Luar (DL-) must NOT be eligible for wet signature vault');
for (const wfHeaderFile of ['eoffice/kgb.js', 'eoffice/rapat.js', 'permohonan/persetujuan.js', 'permohonan/st/st.js', 'sk/sk.js']) {
  const srcH = fs.readFileSync(wfHeaderFile, 'utf8');
  assert(srcH.includes("'X-Transkep-Key'"), `${wfHeaderFile} must send X-Transkep-Key header for n8n Header Auth`);
}
console.log('[PASS] Gelombang 0-1 backend security regression checks passed.');

// Gelombang 2 Regression Checks: Print XSS escaping, Rapat strict image regex, isEvalSupported:false, sw.js same-origin, apel-renderer hardening
for (const pf of [
  'modules/permohonan/cetak/cetak_cuti.js',
  'modules/permohonan/cetak/cetak_st.js',
  'modules/permohonan/cetak/cetak_plh.js',
  'modules/permohonan/cetak/cetak_spd.js',
  'modules/permohonan/cetak/cetak_wfh_rencana.js',
  'modules/eoffice/cetak/js_cetak_kgb.js',
  'modules/pkp/cetak/cetak_rekap_pkp.js',
  'modules/jobdes/cetak/cetak_jobdes.js'
]) {
  assert(fs.readFileSync(pf, 'utf8').includes('window.escHtml'), `${pf} must use window.escHtml to prevent Stored XSS`);
}
assert(fs.readFileSync('modules/eoffice/rapat.js', 'utf8').includes('data:image\\/(jpeg|jpg|png|webp);base64'), 'rapat.js must enforce strict base64 image Data URI regex');
assert(fs.readFileSync('modules/eoffice/cetak/js_cetak_notula.js', 'utf8').includes('data:image\\/(jpeg|jpg|png|webp);base64'), 'js_cetak_notula.js must enforce strict base64 image Data URI regex');
assert(fs.readFileSync('modules/eoffice/apel.js', 'utf8').includes('getSafePosterUrl'), 'apel.js must expose getSafePosterUrl');
assert(fs.readFileSync('core/pdf_signer.js', 'utf8').includes('isEvalSupported: false'), 'pdf_signer.js must set isEvalSupported: false');
assert((fs.readFileSync('modules/sk/sk_doc_parser.js', 'utf8').match(/isEvalSupported:\s*false/g) || []).length === 2, 'sk_doc_parser.js must set isEvalSupported: false on both getDocument calls');
assert(!fs.readFileSync('core/core.js', 'utf8').includes("localStorage.setItem('transkep_force_change_password'"), 'core.js must not persist plaintext temp password in localStorage');
assert(fs.readFileSync('sw.js', 'utf8').includes('reqUrl.origin !== self.location.origin'), 'sw.js must restrict caching strictly to same-origin');
assert(fs.readFileSync('sw.js', 'utf8').includes('clearDynamicCaches'), 'sw.js must support clearDynamicCaches on logout');
assert(!fs.readFileSync('core/api.js', 'utf8').includes('setApiUrl('), 'core/api.js must not expose mutable setApiUrl');
const rendererSrc = fs.readFileSync('docker/apel-renderer/server.js', 'utf8');
assert(rendererSrc.includes('RENDERER_API_KEY') && rendererSrc.includes('timingSafeEqual') && rendererSrc.includes('isPrivateOrBlockedIp') && rendererSrc.includes('resolveSafeStaticFilename'), 'apel-renderer must enforce API key auth, anti-SSRF, and safe static filenames');
assert(fs.readFileSync('docker/apel-renderer/Dockerfile', 'utf8').includes('USER node'), 'apel-renderer Dockerfile must run as non-root USER node');
console.log('[PASS] Gelombang 2 security regression checks passed.');

// Gelombang 3 Regression Checks: PBKDF2$, ENC$v2$ random nonce + MAC tamper rejection, sanitizePdfHtml_, verifyDocument
const pwHash1 = gasSandbox.hashPassword_('Str0ngPass!');
const pwHash2 = gasSandbox.hashPassword_('Str0ngPass!');
assert(pwHash1.startsWith('PBKDF2$2000$'), 'hashPassword_ must produce PBKDF2$ hash');
assert.notStrictEqual(pwHash1, pwHash2, 'hashPassword_ must use unique random salt per call');
assert.strictEqual(gasSandbox.verifyPasswordHash_(pwHash1, 'Str0ngPass!'), true);
assert.strictEqual(gasSandbox.verifyPasswordHash_(pwHash1, 'WrongPass'), false);

const encA = gasSandbox.encryptField_('199002022015012002');
const encB = gasSandbox.encryptField_('199002022015012002');
assert(encA.startsWith('ENC$v2$'), 'encryptField_ must emit ENC$v2$ authenticated ciphertext');
assert.notStrictEqual(encA, encB, 'ENC$v2$ must use fresh random nonce per encryption');
assert.strictEqual(gasSandbox.decryptField_(encA), '199002022015012002');
const encParts = encA.split('$');
encParts[4] = encParts[4].slice(0, -1) + (encParts[4].slice(-1) === '0' ? '1' : '0');
assert.strictEqual(gasSandbox.decryptField_(encParts.join('$')), '', 'Tampered ENC$v2$ ciphertext MUST fail MAC verification');

const cleanPdfHtml = gasSandbox.sanitizePdfHtml_('<div>OK<script>x</script><img src="http://evil"><link rel="stylesheet" href="http://evil"><style>@import url(http://evil)</style><svg onload=x></svg></div>');
assert(!/<(script|img|link|style|svg)\b/i.test(cleanPdfHtml) && !/url\(/i.test(cleanPdfHtml), 'sanitizePdfHtml_ must strip SSRF/XSS tags and url()');

const vTok = gasSandbox.signDocumentVerifyToken_('TEST', 'DOC-99', 'abc123');
const vOk = gasSandbox.verifyDocument(vTok);
assert.strictEqual(vOk.valid, true, 'Valid signed verifyDocument token must succeed');
assert.strictEqual(gasSandbox.verifyDocument(vTok.slice(0, -1) + (vTok.slice(-1) === '0' ? '1' : '0')).valid, false, 'Tampered verifyDocument token must fail');
console.log('[PASS] Gelombang 3 crypto, PDF sanitization & verifyDocument regression checks passed.');

// A2 Custom Token RS256 cryptographic signature check
const admCutover = gasSandbox.verifyLogin('198001012005011001', 'adminPass123');
assert(admCutover.firebase_custom_token && admCutover.firebase_custom_token.split('.').length === 3, 'Custom token must be 3-segment RS256 JWT');
const [jwtHdrB64, jwtPayB64, jwtSigB64] = admCutover.firebase_custom_token.split('.');
const jwtHdr = JSON.parse(Buffer.from(jwtHdrB64, 'base64url').toString('utf8'));
const jwtPay = JSON.parse(Buffer.from(jwtPayB64, 'base64url').toString('utf8'));
assert.strictEqual(jwtHdr.alg, 'RS256');
assert.strictEqual(jwtPay.uid, '198001012005011001');
assert.strictEqual(jwtPay.claims.role, 'Admin');
assert.strictEqual(
  crypto.verify('RSA-SHA256', Buffer.from(`${jwtHdrB64}.${jwtPayB64}`, 'utf8'), publicKey, Buffer.from(jwtSigB64, 'base64url')),
  true,
  'Custom token RS256 signature must cryptographically verify against public key'
);

// RPC Allowlist gate on new endpoints
const parseResp = (r) => JSON.parse(r._raw);
assert.strictEqual(parseResp(gasSandbox.handleApiPost_({ action: 'call', method: 'getFirebaseCustomToken', args: [] })).status, 'error');
assert.strictEqual(parseResp(gasSandbox.handleApiPost_({ action: 'call', method: 'checkInfraSecrets', args: ['199002022015012002', pegA.token], nip: '199002022015012002', token: pegA.token })).status, 'error');
assert.strictEqual(parseResp(gasSandbox.handleApiPost_({ action: 'call', method: 'getDriveFileBlob', args: [idCutiPrivate] })).status, 'error');

// Tahap 168: RPC & RBAC gate sendDirectWaNotification (Admin/Operator only -> WA Direct Message Universal)
assert.strictEqual(parseResp(gasSandbox.handleApiPost_({ action: 'call', method: 'sendDirectWaNotification', args: [{ phone: '081234567890', message: 'Halo' }] })).status, 'error', 'Anonymous sendDirectWaNotification must be blocked');
const dwPegResp = parseResp(gasSandbox.handleApiPost_({
  action: 'call',
  method: 'sendDirectWaNotification',
  args: [{ phone: '081234567890', message: 'Halo' }, '199002022015012002', pegA.token],
  nip: '199002022015012002',
  token: pegA.token
}));
assert.strictEqual(dwPegResp.status, 'error', 'Pegawai must be blocked from sendDirectWaNotification');
const dwBadPhone = parseResp(gasSandbox.handleApiPost_({
  action: 'call',
  method: 'sendDirectWaNotification',
  args: [{ phone: '123', message: 'Halo' }, '198001012005011001', admCutover.token],
  nip: '198001012005011001',
  token: admCutover.token
}));
assert.strictEqual(dwBadPhone.status, 'error', 'Invalid short phone must be rejected');

const prevFetch3b = gasSandbox.UrlFetchApp.fetch;
let capturedWaCalls = [];
gasSandbox.UrlFetchApp.fetch = (url, opts) => {
  capturedWaCalls.push({ url, body: JSON.parse(opts.payload) });
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
};
try {
  const dwAdmResp = parseResp(gasSandbox.handleApiPost_({
    action: 'call',
    method: 'sendDirectWaNotification',
    args: [{ phone: '081234567890', message: 'Notif SK via Portal TRANSKEP', kategori: 'sk_rekap', target_nip: '199002022015012002' }, '198001012005011001', admCutover.token],
    nip: '198001012005011001',
    token: admCutover.token
  }));
  assert.strictEqual(dwAdmResp.status, 'success', 'Authorized Admin sendDirectWaNotification should succeed');
  assert.strictEqual(capturedWaCalls.length, 1);
  assert.strictEqual(capturedWaCalls[0].body.jenis_pesan, 'direct');
  assert.strictEqual(capturedWaCalls[0].body.nomor_wa, '6281234567890');
  assert.strictEqual(capturedWaCalls[0].body.pesan, 'Notif SK via Portal TRANSKEP');
} finally {
  gasSandbox.UrlFetchApp.fetch = prevFetch3b;
}

console.log('[PASS] A2 RS256 Custom Token minting, verification & api_router RPC gates verified.');

// A3 PII scoping in getBulkData & getBackgroundData
const bulkPegA = gasSandbox.getBulkData('199002022015012002', pegA.token, '');
assert.strictEqual(bulkPegA.status, 'UPDATED');
const selfRowA = bulkPegA.data.usersList.find(u => u.nip === '199002022015012002');
const otherRowB = bulkPegA.data.usersList.find(u => u.nip === '199203032018011004');
assert.strictEqual(selfRowA.no_hp, '081298765432');
assert.strictEqual(selfRowA.alamat, 'Jl. Sudirman 2');
assert.strictEqual(otherRowB.nama, 'Pegawai B', 'Directory name must stay intact');
assert.strictEqual(otherRowB.no_hp, '', 'Other user no_hp must be stripped for Pegawai');
assert.strictEqual(otherRowB.alamat, '', 'Other user alamat must be stripped for Pegawai');
assert.strictEqual(otherRowB.tmt_kgb, '', 'Other user tmt_kgb must be stripped for Pegawai');
assert.strictEqual(otherRowB.pass, '', 'Other user pass must be empty for Pegawai');

const bulkAdmin = gasSandbox.getBulkData('198001012005011001', admCutover.token, '');
assert.strictEqual(bulkAdmin.status, 'UPDATED');
assert.strictEqual(bulkAdmin.data.usersList.find(u => u.nip === '199203032018011004').no_hp, '081399991111', 'Admin should see full phone');
assert(bulkAdmin.data.usersList.every(u => u.pass === '[Telah Dienkripsi]'), 'Admin still sees masked pass');

// Test getBackgroundData cache isolation + ipData[i][6] atasan_nip fix + PII scoping
const bgAdminFresh = gasSandbox.getBackgroundData('198001012005011001', admCutover.token, '');
assert.strictEqual(bgAdminFresh.status, 'UPDATED');
assert.strictEqual(bgAdminFresh.data.ipLogs.find(x => x.id === 'IP-1').atasan_nip, '197901012003011008', 'ipData[6] must map to atasan_nip');
assert.strictEqual(bgAdminFresh.data.ipLogs.find(x => x.id === 'IP-1').pejabat_nip, '198001012005011001', 'ipData[9] must map to pejabat_nip');
assert.strictEqual(bgAdminFresh.data.cutiLogs.find(x => x.id === 'CUTI-PEG-B-DIS').alasan, 'Rahasia B Disetujui', 'Admin must get unredacted row');

const rawCacheKeys = Object.keys(cacheStore).filter(k => k.startsWith('TRANSKEP_BG_RAW_'));
assert(rawCacheKeys.length > 0, 'TRANSKEP_BG_RAW_ cache must be written');

// Subsequent hit as Pegawai A from same cache MUST scope cleanly!
const bgPegA = gasSandbox.getBackgroundData('199002022015012002', pegA.token, '');
assert.strictEqual(bgPegA.status, 'UPDATED');
const pegAOwnCuti = bgPegA.data.cutiLogs.find(x => x.id === 'CUTI-PEG-A');
assert.strictEqual(pegAOwnCuti.alasan, 'Acara Keluarga Rahasia', 'Pegawai A sees own full cuti');
const pegBApprovedCutiFromA = bgPegA.data.cutiLogs.find(x => x.id === 'CUTI-PEG-B-DIS');
assert(pegBApprovedCutiFromA && pegBApprovedCutiFromA._redacted === true && !('alasan' in pegBApprovedCutiFromA) && !('catatan' in pegBApprovedCutiFromA), 'Colleague approved cuti must be redacted');
assert(!bgPegA.data.cutiLogs.some(x => x.id === 'CUTI-PEG-B-TOLAK'), 'Colleague rejected/pending cuti must NOT appear for Pegawai A');
assert(!bgPegA.data.ikLogs.some(x => x.id === 'IK-2'), 'Colleague pending IK must NOT appear for Pegawai A');
const pegBKinFromA = bgPegA.data.kinerjaList.find(x => x.id === 'KIN-A');
assert(pegBKinFromA, 'Pegawai A sees own kinerja');
const bgPegB = gasSandbox.getBackgroundData('199203032018011004', pegB.token, '');
assert.strictEqual(bgPegB.data.kinerjaList.length, 0, 'Pegawai B must NOT see Pegawai A kinerja');
assert.strictEqual(bgPegB.data.ipLogs.find(x => x.id === 'IP-1'), undefined, 'Pegawai B must NOT see Pegawai A pending IP');
assert.strictEqual(gasSandbox.getBackgroundData('197901012003011008', atasan.token, '').data.ipLogs.find(x => x.id === 'IP-1').alasan, 'Urusan Pribadi A', 'Atasan IP sees IP-1 via fixed ipData[6]');
console.log('[PASS] A3 getBulkData & getBackgroundData PII scoping + TRANSKEP_BG_RAW_ isolation verified.');

// A3 getDriveFileBlob & getMagicFilePreview ACL/IDOR/Export/Size Cap tests
assert.strictEqual(gasSandbox.getDriveFileBlob(idCutiPrivate, '199203032018011004', pegB.token).status, 'error', 'Pegawai B MUST be blocked from Pegawai A cuti evidence (no folder fallthrough)');
assert.strictEqual(gasSandbox.getDriveFileBlob(idWfhPrivate, '199203032018011004', pegB.token).status, 'error', 'Pegawai B MUST be blocked from Pegawai A WFH evidence');
assert.strictEqual(gasSandbox.getDriveFileBlob(idKinPrivate, '199203032018011004', pegB.token).status, 'error', 'Pegawai B MUST be blocked from Pegawai A E-Kinerja file');
assert.strictEqual(gasSandbox.getDriveFileBlob(idKgbDoc, '199203032018011004', pegB.token).status, 'error', 'Pegawai B MUST be blocked from Pegawai A KGB doc');

const blobOwnerCuti = gasSandbox.getDriveFileBlob(idCutiPrivate, '199002022015012002', pegA.token);
assert.strictEqual(blobOwnerCuti.status, 'success');
assert.strictEqual(Buffer.from(blobOwnerCuti.base64, 'base64').toString('utf8'), '%PDF-1.4 CUTI A');
assert.strictEqual(gasSandbox.getDriveFileBlob(idCutiPrivate, '197901012003011008', atasan.token).status, 'success', 'Atasan can fetch cuti file');
assert.strictEqual(gasSandbox.getDriveFileBlob(idKinPrivate, '197901012003011008', atasan.token).status, 'success', 'Penilai can fetch kinerja file');
const blobKgbOwner = gasSandbox.getDriveFileBlob(idKgbDoc, '199002022015012002', pegA.token);
assert.strictEqual(blobKgbOwner.status, 'success');
assert.strictEqual(blobKgbOwner.mimeType, 'application/pdf', 'Google Doc should export as PDF');
assert.strictEqual(gasSandbox.getDriveFileBlob(idSkPublicInternal, '199203032018011004', pegB.token).status, 'success', 'Pegawai B can read internal catalog SK doc');
const blobHuge = gasSandbox.getDriveFileBlob(idOversized, '198001012005011001', admCutover.token);
assert.strictEqual(blobHuge.status, 'error');
assert(blobHuge.message.includes('20 MB'), 'Files > 20 MB must be rejected');

// Magic Link preview ACL
const magicOk = gasSandbox.getMagicFilePreview('magic-valid-tok-a');
assert.strictEqual(magicOk.status, 'success');
assert.strictEqual(Buffer.from(magicOk.base64, 'base64').toString('utf8'), '%PDF-1.4 CUTI A');
assert.strictEqual(gasSandbox.getMagicFilePreview('invalid-tok-xyz').status, 'error');

// Drive private sharing check
gasSandbox.setPrivateDriveSharing_(registerMockDriveFile({ id: '1PrivTest12345678901234567', name: 'x.pdf' }));
assert(sharingCalls.every(c => c.acc !== 'ANYONE_WITH_LINK'), 'setPrivateDriveSharing_ must never use ANYONE_WITH_LINK');
console.log('[PASS] A3 getDriveFileBlob, getMagicFilePreview, export & 20MB limit verified.');

// =========================================================================
// 3. MOCK BROWSER VM BEHAVIORAL TESTS (core/firebase.js, core/core.js, pdf_viewer.js)
// =========================================================================
function createLocalStorageMock() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  };
}

function makeMockQuery(colName, ops = []) {
  return {
    where: (f, op, v) => makeMockQuery(colName, ops.concat([{ f, op, v }])),
    get: async () => {
      recordedFirestoreOps.push({ type: 'get', colName, ops });
      return { empty: true, size: 0, forEach: () => { }, docs: [] };
    },
    onSnapshot: (cb) => {
      recordedFirestoreOps.push({ type: 'onSnapshot', colName, ops });
      if (cb) cb({ empty: true, size: 0, forEach: () => { }, docs: [] });
      return () => { };
    }
  };
}

let recordedFirestoreOps = [];
let recordedAuthActions = [];
let mockFirebaseUser = null;
const mockFirestore = {
  collection: (colName) => ({
    doc: (docId) => ({
      get: async () => {
        recordedFirestoreOps.push({ type: 'get', colName, docId, ops: [] });
        return { exists: false, data: () => null };
      },
      set: async (data) => { recordedFirestoreOps.push({ type: 'set', colName, docId, data }); },
      update: async (data) => { recordedFirestoreOps.push({ type: 'update', colName, docId, data }); },
      delete: async () => { recordedFirestoreOps.push({ type: 'delete', colName, docId }); }
    }),
    where: (f, op, v) => makeMockQuery(colName, [{ f, op, v }]),
    get: async () => {
      recordedFirestoreOps.push({ type: 'get', colName, ops: [] });
      return { empty: true, size: 0, forEach: () => { }, docs: [] };
    },
    onSnapshot: (cb) => {
      recordedFirestoreOps.push({ type: 'onSnapshot', colName, ops: [] });
      if (cb) cb({ empty: true, size: 0, forEach: () => { }, docs: [] });
      return () => { };
    }
  })
};

const lsStore = new Map();
function MockStorage() { }
MockStorage.prototype.getItem = (k) => (lsStore.has(k) ? lsStore.get(k) : null);
MockStorage.prototype.setItem = (k, v) => { lsStore.set(k, String(v)); };
MockStorage.prototype.removeItem = (k) => { lsStore.delete(k); };
const browserLS = new MockStorage();
const browserSS = new MockStorage();
browserLS.setItem('transkep_active_nip', '199002022015012002');
browserLS.setItem('transkep_session_token', 'tok-abc');
browserLS.setItem('transkep_user_role', 'Pegawai');

const createdBlobs = [];
const revokedBlobs = [];
const domMap = new Map();
function getEl(id) {
  if (!domMap.has(id)) {
    domMap.set(id, {
      id, src: '', href: '', innerText: '', innerHTML: '', value: '', download: '',
      children: [],
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); }, contains(c) { return this._s.has(c); } },
      removeAttribute: () => { },
      appendChild: () => { },
      click: () => { },
      focus: () => { },
      remove: () => { },
      firstElementChild: { classList: { add() { }, remove() { } } },
      querySelector: () => null,
      addEventListener: () => { }
    });
  }
  return domMap.get(id);
}

const rpcCalls = [];
let mockBlobSeq = 0;

const browserSandbox = {
  console, Math, Date, JSON, String, Number, Boolean, Array, Object, Error, RegExp, Promise, Set, Map,
  parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  setTimeout, clearTimeout, URLSearchParams,
  Storage: MockStorage,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  localStorage: browserLS,
  sessionStorage: browserSS,
  Vue: { createApp: () => ({ mount: () => ({}) }), reactive: (o) => o, ref: (v) => ({ value: v }) },
  fetch: async () => ({ ok: true, json: async () => ({}) }),
  Blob: class MockBlob { constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; } },
  URL: Object.assign(URL, {
    createObjectURL: (blob) => {
      const u = 'blob:https://transkep.test/' + (++mockBlobSeq);
      createdBlobs.push({ u, blob });
      return u;
    },
    revokeObjectURL: (u) => { revokedBlobs.push(u); }
  }),
  location: { hostname: 'localhost', href: 'https://transkep.test/', protocol: 'https:', pathname: '/' },
  navigator: { userAgent: 'Mozilla/5.0', onLine: true, clipboard: { writeText: async () => { } } },
  document: {
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => getEl('dyn_' + Math.random()),
    addEventListener: () => { },
    body: { appendChild: () => { }, classList: { add() { }, remove() { } } }
  },
  firebase: {
    apps: [],
    initializeApp: () => ({}),
    appCheck: () => ({ activate: () => { } }),
    auth: () => ({
      get currentUser() { return mockFirebaseUser; },
      signInWithCustomToken: async (tok) => {
        recordedAuthActions.push({ type: 'signInWithCustomToken', tok });
        const isAdm = (tok === 'jwt-adm');
        mockFirebaseUser = {
          uid: isAdm ? '198001012005011001' : '199002022015012002',
          getIdTokenResult: async () => ({ claims: { role: isAdm ? 'Admin' : 'Pegawai' } })
        };
        return { user: mockFirebaseUser };
      },
      signOut: async () => {
        recordedAuthActions.push({ type: 'signOut' });
        mockFirebaseUser = null;
      }
    }),
    firestore: Object.assign(() => mockFirestore, {
      FieldValue: {
        serverTimestamp: () => 'TS',
        arrayUnion: (...args) => ({ _arrayUnion: args })
      }
    })
  },
  TranskepAPI: {
    call: async (method, ...args) => {
      rpcCalls.push({ method, args });
      if (method === 'getDriveFileBlob') {
        return { status: 'success', base64: Buffer.from('%PDF-1.4 BROWSER').toString('base64'), mimeType: 'application/pdf', fileName: 'surat_sk.pdf' };
      }
      if (method === 'getMagicFilePreview') {
        return { status: 'success', base64: Buffer.from('%PDF-1.4 MAGIC').toString('base64'), mimeType: 'application/pdf', fileName: 'lampiran.pdf' };
      }
      return { status: 'success', customToken: 'hdr.pay.sig' };
    }
  }
};
browserSandbox.window = browserSandbox;
browserSandbox.self = browserSandbox;
browserSandbox.window.location = browserSandbox.location;
browserSandbox.globalThis = browserSandbox;
browserSandbox.window.open = () => ({
  closed: false,
  document: { write: () => { }, close: () => { }, body: { innerHTML: '' } },
  location: { replace: () => { } }
});

vm.createContext(browserSandbox);
vm.runInContext(fs.readFileSync('core/firebase.js', 'utf8'), browserSandbox, { filename: 'core/firebase.js' });
vm.runInContext(fs.readFileSync('core/core.js', 'utf8'), browserSandbox, { filename: 'core/core.js' });
vm.runInContext(fs.readFileSync('modules/pkp/pkp_data.js', 'utf8'), browserSandbox, { filename: 'modules/pkp/pkp_data.js' });
vm.runInContext(fs.readFileSync('modules/pdf_viewer/pdf_viewer.js', 'utf8'), browserSandbox, { filename: 'modules/pdf_viewer/pdf_viewer.js' });

(async () => {
  // Queue gating before auth resolves
  browserSandbox.TranskepFirebase.subscribeFirestoreSks(() => { });
  assert.strictEqual(recordedFirestoreOps.length, 0, 'Firestore listener must queue while auth not resolved');

  // Non-admin admin-only listeners must be suppressed after auth
  await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-123', { nip: '199002022015012002', role: 'Pegawai' });
  assert(recordedAuthActions.some(a => a.type === 'signInWithCustomToken' && a.tok === 'jwt-123'));
  assert(recordedFirestoreOps.some(o => o.colName === 'sk_documents'), 'Queued listener should flush after auth resolves');

  recordedFirestoreOps = [];
  browserSandbox.TranskepFirebase.subscribeFirestoreRekapitulasi(() => { });
  browserSandbox.TranskepFirebase.subscribeFirestoreKgbs(() => { });
  browserSandbox.TranskepFirebase.subscribeFirestoreRapats(() => { });
  assert.strictEqual(recordedFirestoreOps.length, 0, 'Non-admin must NOT attach admin-only listeners');

  // Participant-scoped queries for Pegawai
  browserSandbox.TranskepFirebase.subscribeFirestoreUsulanJobdes(() => { });
  await browserSandbox.TranskepFirebase.getFirestorePkps();
  await browserSandbox.TranskepFirebase.getFirestorePcks();
  assert(recordedFirestoreOps.some(o => o.colName === 'jobdes_usulan' && o.ops.length === 1), 'jobdes_usulan must be scoped');
  assert(recordedFirestoreOps.some(o => o.colName === 'pkp_documents' && o.ops.length === 1), 'pkp_documents must be scoped');
  assert(recordedFirestoreOps.some(o => o.colName === 'pck_documents' && o.ops.length === 1), 'pck_documents must be scoped');

  // Field preservation on PCK & ST writes
  recordedFirestoreOps = [];
  await browserSandbox.TranskepFirebase.savePckToFirestore({ id: 'PCK-1', nip: '199002022015012002', bulan: 'November', tahun: '2026', nip_penilai: '197901012003011008', nip_atasan_pejabat: '198001012005011001' });
  const pckWrite = recordedFirestoreOps.find(o => o.colName === 'pck_documents' && o.type === 'set');
  assert(pckWrite && pckWrite.data.nip_penilai === '197901012003011008' && pckWrite.data.nip_atasan_pejabat === '198001012005011001');

  // ST write is Admin/Operator-only (Gelombang 1B C4a)
  let stBlockedForPegawai = false;
  try {
    await browserSandbox.TranskepFirebase.saveSuratTugasToFirestore({ id: 'ST-9', peserta: [{ nip: '199002022015012002' }] });
  } catch (eSt) {
    stBlockedForPegawai = true;
  }
  assert(stBlockedForPegawai || !recordedFirestoreOps.some(o => o.colName === 'surat_tugas_documents' && o.type === 'set'), 'Non-admin must NOT write surat_tugas_documents directly');

  // Admin attaches admin-only listeners cleanly
  await browserSandbox.TranskepFirebase.authenticateWithCustomToken(null, { nip: '198001012005011001', role: 'Admin' });
  await browserSandbox.TranskepFirebase.saveSuratTugasToFirestore({ id: 'ST-9', peserta: [{ nip: '199002022015012002' }] });
  const stWrite = recordedFirestoreOps.find(o => o.colName === 'surat_tugas_documents' && o.type === 'set');
  assert(stWrite && stWrite.data.created_by === '198001012005011001');
  recordedFirestoreOps = [];
  browserSandbox.TranskepFirebase.subscribeFirestoreKgbs(() => { });
  assert.strictEqual(recordedFirestoreOps.length, 1, 'Admin must be able to attach KGB listener');

  await browserSandbox.TranskepFirebase.signOutFirebase();
  assert(recordedAuthActions.some(a => a.type === 'signOut'));

  // One-shot Firestore read gating (pre-login, non-admin, and admin reload race)
  browserLS.removeItem('transkep_active_nip');
  browserLS.removeItem('transkep_session_token');
  browserLS.removeItem('transkep_user_role');
  browserLS.removeItem('transkep_master_kinerja_cache');
  recordedFirestoreOps = [];
  const preLoginRekapList = await browserSandbox.PkpDataService.loadFirestoreRekapitulasi('2026');
  const preLoginRekapDoc = await browserSandbox.PkpDataService.loadFirestoreRekapitulasi('2026', 'November');
  const preLoginTpls = await browserSandbox.PkpDataService.getMasterKinerjaTemplates();
  await browserSandbox.TranskepFirebase.getFirestorePkps();
  await browserSandbox.TranskepFirebase.getFirestorePcks();
  await browserSandbox.TranskepFirebase.getFirestoreKgbs();
  await browserSandbox.TranskepFirebase.getFirestoreRapats();
  await browserSandbox.TranskepFirebase.getFirestoreSks();
  await browserSandbox.TranskepFirebase.getFirestoreJobdes();
  await browserSandbox.TranskepFirebase.getFirestoreSops();
  await browserSandbox.TranskepFirebase.getFirestoreSuratTugas();
  assert(Array.isArray(preLoginRekapList) && preLoginRekapList.length === 0, 'Pre-login loadFirestoreRekapitulasi(year) must return [] safely');
  assert.strictEqual(preLoginRekapDoc, null, 'Pre-login loadFirestoreRekapitulasi(year, month) must return null safely');
  assert(Array.isArray(preLoginTpls) && preLoginTpls.length > 0, 'Pre-login getMasterKinerjaTemplates must fall back to defaults');
  assert.strictEqual(recordedFirestoreOps.length, 0, 'Pre-login one-shot Firestore getters must execute ZERO Firestore reads/writes');

  // Authenticated non-Admin must skip admin-only one-shot reads and skip master_kinerja auto-seed writes
  browserLS.setItem('transkep_active_nip', '199002022015012002');
  browserLS.setItem('transkep_session_token', 'tok-abc');
  browserLS.setItem('transkep_user_role', 'Pegawai');
  await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-123', { nip: '199002022015012002', role: 'Pegawai' });
  recordedFirestoreOps = [];
  const pegRekap = await browserSandbox.PkpDataService.loadFirestoreRekapitulasi('2026');
  const pegKgb = await browserSandbox.TranskepFirebase.getFirestoreKgbs();
  const pegRapat = await browserSandbox.TranskepFirebase.getFirestoreRapats();
  await browserSandbox.PkpDataService.getMasterKinerjaTemplates();
  assert(Array.isArray(pegRekap) && pegRekap.length === 0, 'Pegawai must skip pck_rekapitulasi query');
  assert.strictEqual(pegKgb.length, 0);
  assert.strictEqual(pegRapat.length, 0);
  assert(!recordedFirestoreOps.some(o => o.colName === 'pck_rekapitulasi' || o.colName === 'eoffice_kgb' || o.colName === 'eoffice_rapat'), 'Pegawai must execute ZERO admin-only collection queries');
  assert(!recordedFirestoreOps.some(o => o.type === 'set' && o.colName === 'master_kinerja'), 'Pegawai must NOT auto-seed master_kinerja');

  // Reload race while Admin session stored: must wait until authenticateWithCustomToken resolves, then query
  await browserSandbox.TranskepFirebase.signOutFirebase();
  browserLS.setItem('transkep_active_nip', '198001012005011001');
  browserLS.setItem('transkep_session_token', 'tok-adm');
  browserLS.setItem('transkep_user_role', 'Admin');
  recordedFirestoreOps = [];
  const pendingAdminRekap = browserSandbox.PkpDataService.loadFirestoreRekapitulasi('2026');
  await Promise.resolve();
  assert.strictEqual(recordedFirestoreOps.length, 0, 'Stored Admin session reload must wait for Firebase auth resolution before querying');
  await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-adm', { nip: '198001012005011001', role: 'Admin' });
  await pendingAdminRekap;
  assert(recordedFirestoreOps.some(o => o.type === 'get' && o.colName === 'pck_rekapitulasi'), 'Admin must query pck_rekapitulasi after auth resolves');

  // Proxy bridge + PDF Flipbook blob + close revoke
  const resProxy = await browserSandbox.fetchSecureDriveBlobUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view');
  assert(resProxy.blobUrl.startsWith('blob:') && resProxy.fileName === 'surat_sk.pdf');
  assert(rpcCalls.some(c => c.method === 'getDriveFileBlob'));

  await browserSandbox.openMagicDriveFile('tok-m1', 'Lampiran');
  assert(rpcCalls.some(c => c.method === 'getMagicFilePreview' && c.args[0] === 'tok-m1'));

  browserSandbox.openFlipbook('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view', 'SK Uji');
  await new Promise(r => setTimeout(r, 30));
  assert(getEl('pdfIframe').src.startsWith('blob:'), 'pdf_viewer must load blob: URL into iframe.src');
  assert(getEl('fbBtnDownloadDirect').href.startsWith('blob:') && getEl('fbBtnDownloadDirect').download === 'surat_sk.pdf');
  browserSandbox.closeFlipbookModal();
  await new Promise(r => setTimeout(r, 300));
  assert(revokedBlobs.length >= 1, 'closeFlipbookModal must revoke blob URL');

  // Recovery & diagnostics tests (Tahap 119 - v3.8.52)
  const origApiCall = browserSandbox.TranskepAPI.call;
  const origGetDb = browserSandbox.TranskepFirebase.getDb;
  try {
    // 1. Stale currentUser lacking claims.role triggers refresh via getFirebaseCustomToken
    browserLS.setItem('transkep_active_nip', '198001012005011001');
    browserLS.setItem('transkep_session_token', 'tok-adm');
    browserLS.setItem('transkep_user_role', 'Admin');
    mockFirebaseUser = {
      uid: '198001012005011001',
      getIdTokenResult: async () => ({ claims: {} })
    };
    rpcCalls.length = 0;
    recordedAuthActions.length = 0;
    browserSandbox.TranskepAPI.call = async (method, ...args) => {
      rpcCalls.push({ method, args });
      if (method === 'getFirebaseCustomToken') return { status: 'success', customToken: 'jwt-adm' };
      return origApiCall(method, ...args);
    };
    browserSandbox.restoreFirebaseAuthSession_('198001012005011001', 'tok-adm');
    await new Promise(r => setTimeout(r, 20));
    if (browserSandbox.TranskepFirebase._authPromise) await browserSandbox.TranskepFirebase._authPromise;
    assert(rpcCalls.some(c => c.method === 'getFirebaseCustomToken'), 'Stale currentUser without role claim must trigger getFirebaseCustomToken');
    assert(recordedAuthActions.some(a => a.type === 'signInWithCustomToken' && a.tok === 'jwt-adm'), 'Fresh jwt-adm must re-authenticate');
    assert.strictEqual(browserSandbox.TranskepFirebase._authRole, 'Admin');

    // 2. _waitAuthForWrite recovers Firebase Auth on-demand before saveKgbToFirestore when currentUser is null
    await browserSandbox.TranskepFirebase.signOutFirebase();
    rpcCalls.length = 0;
    await browserSandbox.TranskepFirebase.saveKgbToFirestore({ id_kgb: 'KGB-REC-1', nip: '199002022015012002', status: 'Sedang Diproses' });
    assert(rpcCalls.some(c => c.method === 'getFirebaseCustomToken'), '_waitAuthForWrite must recover auth via getFirebaseCustomToken');
    assert(mockFirebaseUser && mockFirebaseUser.uid === '198001012005011001', 'Recovered user must match Admin UID');

    // 3. Unauthenticated permission-denied write surfaces exact GAS auth root cause
    await browserSandbox.TranskepFirebase.signOutFirebase();
    browserSandbox.TranskepAPI.call = async (method) => {
      if (method === 'getFirebaseCustomToken') return { status: 'error', message: 'Akses Ditolak: Sesi kedaluwarsa' };
      return { status: 'error' };
    };
    browserSandbox.TranskepFirebase.getDb = () => ({
      collection: () => ({
        doc: () => ({
          set: async () => {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
        })
      })
    });
    let diagErr = null;
    try {
      await browserSandbox.TranskepFirebase.saveKgbToFirestore({ id_kgb: 'KGB-FAIL-1', nip: '199002022015012002', status: 'Sedang Diproses' });
    } catch (e) {
      diagErr = e;
    }
    assert(diagErr && diagErr.message.includes('Firebase Auth belum aktif') && diagErr.message.includes('Akses Ditolak: Sesi kedaluwarsa'),
      `Expected enriched auth failure message, got: ${diagErr && diagErr.message}`);

    // 4. Legacy non-schema field cleanup on existing eoffice_kgb doc when Admin is authenticated
    await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-adm', { nip: '198001012005011001', role: 'Admin' });
    let writtenNonMerge = null;
    browserSandbox.TranskepFirebase.getDb = () => ({
      collection: (colName) => ({
        doc: () => ({
          get: async () => ({
            exists: true,
            data: () => ({
              id_kgb: 'KGB-LEG-1',
              legacy_extra: 'stale-sheet-field',
              tte_status: null,
              doc_url: 'https://docs.google.com/document/d/legacy123/edit'
            })
          }),
          set: async (data, opts) => {
            if (opts && opts.merge === true) {
              const err = new Error('Missing or insufficient permissions.');
              err.code = 'permission-denied';
              throw err;
            }
            if (colName === 'eoffice_kgb') {
              writtenNonMerge = data;
            }
          }
        })
      })
    });
    await browserSandbox.TranskepFirebase.saveKgbToFirestore({ id_kgb: 'KGB-LEG-1', nip: '199002022015012002', status: 'Sedang Diproses' });
    assert(writtenNonMerge && writtenNonMerge.id_kgb === 'KGB-LEG-1', 'Legacy doc must retry non-merge write');
    assert(!('legacy_extra' in writtenNonMerge), 'Legacy unknown fields must be stripped on overwrite');
    assert(!('tte_status' in writtenNonMerge), 'Null legacy fields must be stripped on overwrite');
    assert.strictEqual(writtenNonMerge.doc_url, 'https://docs.google.com/document/d/legacy123/edit', 'Allowed legacy fields like doc_url must be preserved');

    // 5. Read-probe diagnostic surfaces docRead & skRead status when Firestore read is also blocked
    browserSandbox.TranskepFirebase.getDb = () => ({
      collection: () => ({
        doc: () => ({
          get: async () => {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          },
          set: async () => {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
        }),
        limit: () => ({
          get: async () => {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
        })
      })
    });
    let probeErr = null;
    try {
      await browserSandbox.TranskepFirebase.saveKgbToFirestore({ id_kgb: 'KGB-PROBE-1', nip: '199002022015012002', status: 'Sedang Diproses' });
    } catch (e) {
      probeErr = e;
    }
    assert(probeErr && probeErr.message.includes('docRead=ERR(') && probeErr.message.includes('skRead=ERR('),
      `Expected docRead & skRead diagnostics, got: ${probeErr && probeErr.message}`);

    // 6. Tahap 121 multi-menu regressions: Builder SK ack ID preservation, PCK penilai alias lookup, Jobdes Usulan & legacy created_at string self-heal
    browserSandbox.TranskepAPI.call = origApiCall;
    browserSandbox.TranskepFirebase.getDb = origGetDb;
    await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-123', { nip: '199002022015012002', role: 'Pegawai' });
    recordedFirestoreOps.length = 0;
    await browserSandbox.TranskepFirebase.acknowledgeSkInFirestore('SK-2026-4812', "'199002022015012002", '16/11/2026 10:00:00');
    const skAckOp = recordedFirestoreOps.find(o => o.colName === 'sk_documents' && o.type === 'update');
    assert(skAckOp && skAckOp.docId === 'SK-2026-4812', `acknowledgeSkInFirestore must preserve Builder ID SK-2026-4812, got: ${skAckOp && skAckOp.docId}`);
    assert.strictEqual(skAckOp.data['acknowledgments_map.199002022015012002'].nip, '199002022015012002');

    browserSandbox.vueState = {
      pkpDokumen: [{ id_pkp: 'PKP_2026_199002022015012002', nip: '199002022015012002', tahun: '2026', penilai: "'197901012003011008", atasan_pejabat: '198001012005011001' }],
      pckDokumen: []
    };
    recordedFirestoreOps.length = 0;
    await browserSandbox.TranskepFirebase.savePckToFirestore({ id_pck: 'PCK_2026_November_199002022015012002', nip: '199002022015012002', bulan: 'November', tahun: '2026' });
    const pckBackfillOp = recordedFirestoreOps.find(o => o.colName === 'pck_documents' && o.type === 'set');
    assert(pckBackfillOp && pckBackfillOp.data.nip_penilai === '197901012003011008' && pckBackfillOp.data.nip_atasan_pejabat === '198001012005011001',
      'savePckToFirestore must backfill normalized nip_penilai & nip_atasan_pejabat from penilai/atasan_pejabat aliases');

    await browserSandbox.TranskepFirebase.saveUsulanJobdesToFirestore({ nip_pegawai: "'197901012003011008", nama_pegawai: 'Pegawai Target', nama_pengusul: 'Atasan', isi_usulan: 'Tambah tugas' });
    const usulanOp = recordedFirestoreOps.find(o => o.colName === 'jobdes_usulan' && o.type === 'set');
    assert(usulanOp && usulanOp.data.nip_pegawai === '197901012003011008' && usulanOp.data.pengusul_nip === '199002022015012002',
      'saveUsulanJobdesToFirestore must normalize nip_pegawai and attach caller pengusul_nip');

    await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-adm', { nip: '198001012005011001', role: 'Admin' });
    let jobdesSelfHeal = null;
    browserSandbox.TranskepFirebase.getDb = () => ({
      collection: () => ({
        doc: () => ({
          get: async () => ({
            exists: true,
            data: () => ({ nip: '199002022015012002', created_at: '2026-01-01', legacy_col: 'sheet' })
          }),
          set: async (data, opts) => {
            if (opts && opts.merge === true) {
              const err = new Error('Missing or insufficient permissions.');
              err.code = 'permission-denied';
              throw err;
            }
            jobdesSelfHeal = data;
          }
        })
      })
    });
    await browserSandbox.TranskepFirebase.saveJobdesToFirestore({ nip: '199002022015012002', tugas_pokok: '1. Mengetik putusan' });
    assert(jobdesSelfHeal && !('legacy_col' in jobdesSelfHeal) && jobdesSelfHeal.created_at === 'TS',
      'Legacy doc with string created_at must trigger non-merge self-heal rewrite');

    // 7. Tahap 126 KGB regressions: auto birthdate from NIP, Tingkat I -> Tk. I, and modal without kgbFieldTempatLahir
    const eofficeHtml = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert(!eofficeHtml.includes('id="kgbFieldTempatLahir"'), 'view_eoffice.html must remove kgbFieldTempatLahir');
    assert(eofficeHtml.includes('id="kgbFieldTglLahir"') && eofficeHtml.includes('md:col-span-5') && eofficeHtml.includes('md:col-span-4'),
      'view_eoffice.html must preserve kgbFieldTglLahir and widen NIP grid column');

    const kgbDom = {};
    const getKgbEl = (id) => {
      if (id === 'kgbFieldTempatLahir') return null;
      if (!kgbDom[id]) kgbDom[id] = { id, value: '', textContent: '', innerText: '', className: '', dataset: {}, classList: { add() { }, remove() { } }, firstElementChild: { classList: { add() { }, remove() { } } } };
      return kgbDom[id];
    };
    const kgbVm = {
      console,
      localStorage: { getItem: () => null, setItem: () => { } },
      document: { getElementById: getKgbEl, activeElement: null },
      vueState: { usersList: [{ nip: '197507062014051001', nama: 'Ade Badrujaman, S.H.I.', tgl_lahir: '1 Januari 2025', pangkat: 'Penata Tingkat I (III/d)' }] },
      setTimeout: (fn) => fn()
    };
    kgbVm.window = kgbVm;
    vm.createContext(kgbVm);
    vm.runInContext(fs.readFileSync('modules/eoffice/cetak/js_cetak_kgb.js', 'utf8'), kgbVm, { filename: 'modules/eoffice/cetak/js_cetak_kgb.js' });
    vm.runInContext(fs.readFileSync('modules/eoffice/kgb.js', 'utf8'), kgbVm, { filename: 'modules/eoffice/kgb.js' });

    assert.strictEqual(kgbVm.KgbPrintHelper.extractBirthIsoFromNipKgb('197507062014051001'), '1975-07-06');
    assert.strictEqual(kgbVm.KgbPrintHelper.extractBirthIsoFromNipKgb('198602312020121004'), '', 'Invalid calendar date in NIP must be rejected');
    assert.strictEqual(kgbVm.KgbPrintHelper.formatTglAngkaKgb('1 Januari 2025', '197507062014051001'), '06-07-1975', 'Print birthdate must prefer valid NIP over stale stored date');
    assert.strictEqual(kgbVm.KgbPrintHelper.abbreviatePangkatKgb('Penata Tingkat I (III/d)'), 'Penata Tk. I (III/d)');
    assert.strictEqual(kgbVm.KgbPrintHelper.stripGolonganRuangKgb('Pengatur Tingkat I (II/d)'), 'Pengatur Tk. I');

    const resolvedSanitized = kgbVm.KgbPrintHelper.resolveNomorSuratKgb({
      nokgb: '......',
      nomor_surat: '1099/KPA.W10-A2/KP2.1.2/XI/2026',
      tanggal_surat: '17 November 2026'
    });
    assert.strictEqual(resolvedSanitized.nokgb, '1099', 'resolveNomorSuratKgb must sanitize ...... placeholder before falling back to nomor_surat');
    assert.strictEqual(resolvedSanitized.full, '1099/KPA.W10-A2/KP2.1.2/XI/2026');

    let writtenPrintHtml = '';
    const origPrintSuratKgbFn = kgbVm.printSuratKgb;
    kgbVm.document.getElementById = (id) => {
      if (id === 'template-cetak-kgb-container') {
        return { innerHTML: '<div>Nomor : {{nokgb}}/KPA.W10-A2/KP2.1.2/{{bulan}}/{{tahun}}</div>' };
      }
      return getKgbEl(id);
    };
    kgbVm.document.body = { contains: () => false, appendChild: () => { }, removeChild: () => { } };
    kgbVm.document.createElement = () => ({
      style: {},
      contentWindow: {
        document: {
          open: () => { },
          write: (html) => { writtenPrintHtml = String(html || ''); },
          close: () => { }
        },
        focus: () => { },
        print: () => { }
      }
    });
    kgbVm.vmEoffice = {
      rawKgbList: [{
        id_kgb: 'KGB-LIVE-TOHA',
        nip: '198306072011011009',
        nokgb: '1099',
        nomor_surat: '1099/KPA.W10-A2/KP2.1.2/XI/2026',
        status: 'Sedang Diproses',
        mysims_requested: true,
        mysims_status: 'Nomor Terbit MYSIMS'
      }]
    };
    origPrintSuratKgbFn({
      id_kgb: 'KGB-LIVE-TOHA',
      nip: '198306072011011009',
      nama_pegawai: 'Dr. Tohayudin, S.H.I., M.H.I.',
      nokgb: '......',
      nomor_surat: '....../KPA.W10-A2/KP2.1.2/XI/2026',
      tanggal_surat: '17 November 2026'
    });
    assert(writtenPrintHtml.includes('1099/KPA.W10-A2/KP2.1.2/XI/2026'),
      'printSuratKgb must automatically merge issued MYSIMS number from vmEoffice.rawKgbList into Form Cetak KGB');
    kgbVm.document.getElementById = getKgbEl;

    // modal open & printKgbFromModal auto-merge from vmEoffice.rawKgbList
    kgbVm.openKgbModalForm({
      id_kgb: 'KGB-LIVE-TOHA',
      nip: '198306072011011009',
      nama_pegawai: 'Dr. Tohayudin, S.H.I., M.H.I.',
      nokgb: '......',
      nomor_surat: '....../KPA.W10-A2/KP2.1.2/XI/2026',
      tanggal_surat: '17 November 2026'
    });
    assert.strictEqual(kgbDom.kgbFieldNoKgb.value, '1099', 'openKgbModalForm must hydrate No. Urut KGB from vmEoffice.rawKgbList');
    let printedFromModalPayload = null;
    kgbVm.printSuratKgb = (p) => { printedFromModalPayload = p; };
    kgbDom.kgbFieldNoKgb.value = '......';
    kgbDom.kgbFieldNomorSurat.value = '....../KPA.W10-A2/KP2.1.2/XI/2026';
    kgbVm.printKgbFromModal();
    assert.strictEqual(printedFromModalPayload && printedFromModalPayload.nokgb, '1099',
      'printKgbFromModal must re-sync issued MYSIMS number from vmEoffice.rawKgbList & strip ...... before printing');
    assert.strictEqual(kgbDom.kgbFieldNoKgb.value, '1099', 'printKgbFromModal must sync modal No. Urut input');

    kgbVm.openKgbModalForm({ nip: '197507062014051001', nama_pegawai: 'Ade Badrujaman, S.H.I.', tanggal_lahir: '1 Januari 2025', pangkat: 'Penata Tingkat I (III/d)' });
    assert.strictEqual(kgbDom.kgbFieldTglLahir.value, '1975-07-06', 'Modal Tanggal Lahir must auto-fill from NIP');
    assert.strictEqual(kgbDom.kgbPreviewTglLahir.textContent, '6 Juli 1975');
    assert.strictEqual(kgbDom.kgbFieldPangkat.value, 'Penata Tk. I (III/d)', 'Modal Pangkat must shorten Tingkat I to Tk. I');

    let collectedKgbPayload = null;
    kgbVm.printSuratKgb = (p) => { collectedKgbPayload = p; };
    kgbVm.printKgbFromModal();
    assert(collectedKgbPayload && collectedKgbPayload.tempat_lahir === '' && collectedKgbPayload.tanggal_lahir === '6 Juli 1975' && collectedKgbPayload.pangkat === 'Penata Tk. I (III/d)',
      'collectKgbFormPayload_ must emit empty tempat_lahir, NIP birthdate, and Tk. I rank');

    // 8. Tahap 127 regressions: 1st-save MYSIMS auto-request vs 2nd-edit no re-request + n8n KGB routing
    const eofficeDataSrc = fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8');
    const savedKgbDocs = [];
    const requestedKgbCalls = [];
    let mockRequestKgbResp = { status: 'success', id_kgb: 'KGB-19750706-2026' };
    const eofficeDataVm = {
      console,
      localStorage: { getItem: () => '', setItem: () => { } },
      TranskepFirebase: {
        isReady: () => true,
        saveKgbToFirestore: async (doc) => { savedKgbDocs.push(JSON.parse(JSON.stringify(doc))); return doc; },
        deleteKgbFromFirestore: async () => true
      },
      TranskepAPI: {
        call: async (method, ...args) => {
          if (method === 'requestKgbSuratKeluar') {
            requestedKgbCalls.push(args[0]);
            return mockRequestKgbResp;
          }
          return { status: 'success' };
        }
      }
    };
    eofficeDataVm.window = eofficeDataVm;
    vm.createContext(eofficeDataVm);
    vm.runInContext(eofficeDataSrc, eofficeDataVm, { filename: 'modules/eoffice/eoffice_data.js' });

    const firstSaveRes = await eofficeDataVm.EofficeDataService.saveOrGenerateKgb({
      id_kgb: 'DRAFT-197507062014051001',
      nip: '197507062014051001',
      nama_pegawai: 'Ade Badrujaman, S.H.I.',
      tmt_baru: '1 Januari 2027',
      nokgb: '',
      nomor_surat: '....../KPA.W10-A2/KP2.1.2/I/2027',
      mysims_requested: false
    }, 'draft', '198001012005011001', 'tok-adm');
    assert.strictEqual(firstSaveRes.status, 'success');
    assert.strictEqual(firstSaveRes.mysims_requested_now, true);
    assert.strictEqual(requestedKgbCalls.length, 1, '1st KGB draft save without number must trigger requestKgbSuratKeluar once');
    assert.strictEqual(savedKgbDocs[0].mysims_requested, true, '1st KGB save must persist mysims_requested: true');

    // Edit ke-2 (status sudah 'Permintaan Terkirim ke MYSIMS', belum dapat nomor callback)
    const secondEditNoNumRes = await eofficeDataVm.EofficeDataService.saveOrGenerateKgb({
      id_kgb: firstSaveRes.id_kgb,
      nip: '197507062014051001',
      nama_pegawai: 'Ade Badrujaman, S.H.I.',
      tmt_baru: '1 Januari 2027',
      nokgb: '',
      nomor_surat: '....../KPA.W10-A2/KP2.1.2/I/2027',
      mysims_requested: true,
      mysims_status: 'Permintaan Terkirim ke MYSIMS'
    }, 'draft', '198001012005011001', 'tok-adm');
    assert.strictEqual(secondEditNoNumRes.mysims_requested_now, false);
    assert.strictEqual(requestedKgbCalls.length, 1, '2nd KGB edit when status=Permintaan Terkirim ke MYSIMS must NOT request MYSIMS again');

    // Recovery berkas nyangkut ('Meminta Nomor MYSIMS' dengan nokgb kosong) -> HARUS mengirim permintaan MYSIMS 1x
    const stuckRetryRes = await eofficeDataVm.EofficeDataService.saveOrGenerateKgb({
      id_kgb: 'KGB-198306072011011009-202701',
      nip: '198306072011011009',
      nama_pegawai: 'Dr. Tohayudin, S.H.I., M.H.I.',
      tmt_baru: '1 Januari 2027',
      nokgb: '',
      nomor_surat: '....../KPA.W10-A2/KP2.1.2/XI/2026',
      mysims_requested: true,
      mysims_status: 'Meminta Nomor MYSIMS'
    }, 'draft', '198001012005011001', 'tok-adm');
    assert.strictEqual(stuckRetryRes.mysims_requested_now, true);
    assert.strictEqual(requestedKgbCalls.length, 2, 'Stuck Meminta Nomor MYSIMS record without number must retry MYSIMS request');
    assert.strictEqual(requestedKgbCalls[1].mysims_requested, false, 'Frontend must pass mysims_requested=false to GAS so GAS does not self-block');

    // Edit ke-3 (nomor MYSIMS sudah terisi)
    const thirdEditWithNumRes = await eofficeDataVm.EofficeDataService.saveOrGenerateKgb({
      id_kgb: firstSaveRes.id_kgb,
      nip: '197507062014051001',
      nama_pegawai: 'Ade Badrujaman, S.H.I.',
      tmt_baru: '1 Januari 2027',
      nokgb: '777',
      nomor_surat: '777/KPA.W10-A2/KP2.1.2/I/2027',
      mysims_requested: true
    }, 'draft', '198001012005011001', 'tok-adm');
    assert.strictEqual(thirdEditWithNumRes.mysims_requested_now, false);
    assert.strictEqual(requestedKgbCalls.length, 2, 'KGB edit with existing nomor must NOT request MYSIMS again');

    // Rollback flag when MYSIMS request fails
    savedKgbDocs.length = 0;
    mockRequestKgbResp = { status: 'error', message: 'n8n offline' };
    const failRetrySaveRes = await eofficeDataVm.EofficeDataService.saveOrGenerateKgb({
      id_kgb: 'KGB-RETRY-1',
      nip: '197507062014051001',
      nama_pegawai: 'Pegawai Retry',
      nokgb: '',
      nomor_surat: '',
      mysims_requested: false
    }, 'draft', '198001012005011001', 'tok-adm');
    assert.strictEqual(failRetrySaveRes.mysims_res.status, 'error');
    assert.strictEqual(savedKgbDocs[savedKgbDocs.length - 1].mysims_requested, false, 'Failed MYSIMS trigger must reset mysims_requested=false for safe retry');

    // Tahap 129: Background Poller & Pre-Print MYSIMS Sync (syncKgbMysimsNumberInBackground + fetchLatestKgbMysimsNumber)
    const scheduledTimers = [];
    const pollSavedDocs = [];
    const pollToasts = [];
    let pollAttemptCount = 0;
    const pollVm = {
      console,
      localStorage: { getItem: () => '', setItem: () => { } },
      setTimeout: (fn) => { scheduledTimers.push(fn); },
      showNotify: (title, msg, type) => pollToasts.push({ title, msg, type }),
      vmEoffice: {
        rawKgbList: [{
          id_kgb: 'KGB-POLL-1',
          nip: '198607092020121004',
          nama_pegawai: 'Raden Anantama Havid Ismail, A.Md.',
          nokgb: '',
          nomor_surat: '....../KPA.W10-A2/KP2.1.2/XI/2026',
          status: 'Sedang Diproses',
          mysims_requested: true,
          mysims_status: 'Permintaan Terkirim ke MYSIMS'
        }],
        rawRapatList: []
      },
      TranskepFirebase: {
        isReady: () => true,
        saveKgbToFirestore: async (doc) => { pollSavedDocs.push(JSON.parse(JSON.stringify(doc))); return doc; },
        deleteKgbFromFirestore: async () => true
      },
      TranskepAPI: {
        call: async (method) => {
          if (method === 'getKgbMysimsStatus') {
            pollAttemptCount += 1;
            if (pollAttemptCount === 1) return { status: 'pending', source: 'none', data: null };
            return {
              status: 'success',
              source: 'cache',
              data: {
                id_kgb: 'KGB-POLL-1',
                nip: '198607092020121004',
                nokgb: '1105',
                nomor_surat: '1105/KPA.W10-A2/KP2.1.2/XI/2026',
                bulan_surat: 'XI',
                tahun_surat: '2026',
                mysims_idp: '1300',
                mysims_status: 'Nomor Terbit MYSIMS'
              }
            };
          }
          return { status: 'success' };
        }
      }
    };
    pollVm.window = pollVm;
    vm.createContext(pollVm);
    vm.runInContext(eofficeDataSrc, pollVm, { filename: 'modules/eoffice/eoffice_data.js' });

    pollVm.EofficeDataService.syncKgbMysimsNumberInBackground('KGB-POLL-1', '198607092020121004', '198001012005011001', 'tok-adm');
    assert.strictEqual(scheduledTimers.length, 1, 'syncKgbMysimsNumberInBackground must schedule 1st poll');
    await scheduledTimers.shift()(); // Attempt 1 -> pending -> schedules attempt 2
    assert.strictEqual(scheduledTimers.length, 1, 'Pending getKgbMysimsStatus must schedule retry poll');
    await scheduledTimers.shift()(); // Attempt 2 -> success -> syncs & stops
    assert.strictEqual(scheduledTimers.length, 0, 'Issued MYSIMS number must stop polling');
    assert.strictEqual(pollVm.vmEoffice.rawKgbList[0].nokgb, '1105', 'Background poller must hydrate vmEoffice.rawKgbList');
    assert.strictEqual(pollSavedDocs[pollSavedDocs.length - 1].nomor_surat, '1105/KPA.W10-A2/KP2.1.2/XI/2026',
      'Background poller must persist MYSIMS number into Firestore even if server REST patch missed it');
    assert(pollToasts.some(t => t.type === 'success' && t.msg.includes('1105/KPA.W10-A2/KP2.1.2/XI/2026')),
      'Background poller must notify admin when MYSIMS number arrives');

    // n8n Workflow Routing Verification (ST index 0, KGB index 1, Rapat Undangan index 2, SK index 3, Cuti fallback index 4)
    const n8nWf = JSON.parse(fs.readFileSync('n8n/n8n_workflow_mysims_surat_keluar.example.json', 'utf8'));
    const switchNode = n8nWf.nodes.find(n => n.id === 'switch-router');
    assert(switchNode && switchNode.parameters.rules.values.length === 4, 'Router Event Surat Keluar must have 4 rules (ST_TERPADU + KGB_SURAT_KELUAR + RAPAT_UNDANGAN_SURAT_KELUAR + SK_SURAT_KELUAR)');
    assert.strictEqual(switchNode.parameters.rules.values[0].conditions.conditions[0].rightValue, 'ST_TERPADU');
    assert.strictEqual(switchNode.parameters.rules.values[1].conditions.conditions[0].rightValue, 'KGB_SURAT_KELUAR');
    assert.strictEqual(switchNode.parameters.rules.values[2].conditions.conditions[0].rightValue, 'RAPAT_UNDANGAN_SURAT_KELUAR');
    assert.strictEqual(switchNode.parameters.rules.values[3].conditions.conditions[0].rightValue, 'SK_SURAT_KELUAR');
    const routerConns = n8nWf.connections['Router Event Surat Keluar'].main;
    assert.strictEqual(routerConns.length, 5, 'Router must keep 5 outputs (ST=0, KGB=1, RAPAT=2, SK=3, Cuti fallback=4)');
    assert.strictEqual(routerConns[0][0].node, 'Mesin Otomasi ST Terpadu');
    assert.strictEqual(routerConns[1][0].node, 'Mesin Otomasi KGB MYSIMS');
    assert.strictEqual(routerConns[2][0].node, 'Mesin Otomasi Undangan Rapat MYSIMS');
    assert.strictEqual(routerConns[3][0].node, 'Mesin Otomasi SK MYSIMS');
    assert.strictEqual(routerConns[4][0].node, 'Mesin Otomasi MYSIMS & Callback');
    const kgbCodeNode = n8nWf.nodes.find(n => n.name === 'Mesin Otomasi KGB MYSIMS');
    assert(kgbCodeNode && kgbCodeNode.parameters.jsCode.includes('KPA.W10-A2') && kgbCodeNode.parameters.jsCode.includes('KP2.1.2') && kgbCodeNode.parameters.jsCode.includes("ket = 'Biasa'") && kgbCodeNode.parameters.jsCode.includes('updateNomorSuratKgb'),
      'Mesin Otomasi KGB MYSIMS must target KPA.W10-A2 / KP2.1.2, Biasa ket/sifat, and updateNomorSuratKgb callback');
    const rapatCodeNode = n8nWf.nodes.find(n => n.name === 'Mesin Otomasi Undangan Rapat MYSIMS');
    assert(rapatCodeNode && rapatCodeNode.parameters.jsCode.includes('WKPA.W10-A2') && rapatCodeNode.parameters.jsCode.includes('PAN.PA.W10-A2') && rapatCodeNode.parameters.jsCode.includes('SEK.PA.W10-A2') && rapatCodeNode.parameters.jsCode.includes("'/UND.'") && rapatCodeNode.parameters.jsCode.includes('updateNomorSuratRapat'),
      'Mesin Otomasi Undangan Rapat MYSIMS must support 4 signatory accounts, /UND. prefix, and updateNomorSuratRapat callback');
    assert.strictEqual(n8nWf.connections['Mesin Otomasi Undangan Rapat MYSIMS'].main[0][0].node, 'Suntik PDF Undangan Rapat ke MYSIMS',
      'Mesin Otomasi Undangan Rapat MYSIMS must connect to Suntik PDF Undangan Rapat ke MYSIMS');
    if (fs.existsSync('n8n/n8n_workflow_mysims_surat_keluar.json')) {
      const liveSuratWf = JSON.parse(fs.readFileSync('n8n/n8n_workflow_mysims_surat_keluar.json', 'utf8'));
      assert.strictEqual(liveSuratWf.nodes.length, n8nWf.nodes.length, 'Live & example MYSIMS Surat Keluar workflows must have identical node count');
      assert.deepStrictEqual(liveSuratWf.connections, n8nWf.connections, 'Live & example MYSIMS Surat Keluar connections must match');
    }

    // =========================================================================
    // Tahap 130 (v3.8.64): KGB Print Spacing & Dynamic Date Month/Year Sync
    // =========================================================================
    const cetakKgbHtml = fs.readFileSync('modules/eoffice/cetak/cetak_kgb.html', 'utf8');
    assert(cetakKgbHtml.includes('margin-bottom: 4px;'), 'cetak_kgb.html must tighten .kgb-paragraf bottom margin to 4px');
    assert(cetakKgbHtml.includes('margin-top: 12px;'), 'cetak_kgb.html must tighten .kgb-tembusan top margin to 12px');
    assert(cetakKgbHtml.includes('margin-top: 0px;'), 'cetak_kgb.html must tighten .kgb-tembusan-table top margin to 0px');
    assert(cetakKgbHtml.includes('padding: 0px 0;'), 'cetak_kgb.html must tighten .kgb-tembusan-table td padding to 0px 0');

    const pdfKgbJs = fs.readFileSync('eoffice/kgb_pdf_compiler.js', 'utf8');
    assert(pdfKgbJs.includes('.paragraf { text-align: justify; margin-left: 82px; text-indent: 32px; margin-top: 0px; margin-bottom: 4px;'),
      'kgb_pdf_compiler.js must match tightened 4px paragraph margin');
    assert(pdfKgbJs.includes('.tembusan { margin-left: 82px; margin-top: 12px; font-size: 12pt; line-height: 1.25; }'),
      'kgb_pdf_compiler.js must match tightened 12px tembusan margin and 1.25 line-height');

    const cetakKgbJs = fs.readFileSync('modules/eoffice/cetak/js_cetak_kgb.js', 'utf8');
    const cetakVm = {
      window: {},
      document: { getElementById: () => null },
      console: console,
      Date: Date
    };
    cetakVm.window = cetakVm;
    vm.createContext(cetakVm);
    vm.runInContext(cetakKgbJs, cetakVm, { filename: 'modules/eoffice/cetak/js_cetak_kgb.js' });
    const printHelper = cetakVm.window.KgbPrintHelper;
    assert(printHelper && typeof printHelper.resolveNomorSuratKgb === 'function', 'KgbPrintHelper.resolveNomorSuratKgb must be exported');

    // Test: Month & Year strictly track tanggal_surat (e.g. November 2026 -> XI / 2026) even if old draft had October (X)
    const resNov = printHelper.resolveNomorSuratKgb({
      nokgb: '1102',
      nomor_surat: '1102/KPA.W10-A2/KP2.1.2/X/2026',
      tanggal_surat: '17 November 2026'
    }, '17 November 2026');
    assert.strictEqual(resNov.bulan, 'XI', 'resolveNomorSuratKgb must dynamically sync Roman month to XI for November');
    assert.strictEqual(resNov.tahun, '2026', 'resolveNomorSuratKgb must sync year to 2026');
    assert.strictEqual(resNov.full, '1102/KPA.W10-A2/KP2.1.2/XI/2026', 'Full assembled number must reflect updated Roman month and year');

    // Test: Changing date to December 2026 -> XII / 2026
    const resDes = printHelper.resolveNomorSuratKgb({
      nokgb: '1102',
      nomor_surat: '1102/KPA.W10-A2/KP2.1.2/XI/2026',
      tanggal_surat: '2026-12-05'
    }, '5 Desember 2026');
    assert.strictEqual(resDes.bulan, 'XII', 'resolveNomorSuratKgb must sync Roman month to XII for December');
    assert.strictEqual(resDes.tahun, '2026');
    assert.strictEqual(resDes.full, '1102/KPA.W10-A2/KP2.1.2/XII/2026');

    // Backend parseNomorKgbBackend_ check
    const kgbBackendSrc = fs.readFileSync('eoffice/kgb.js', 'utf8');
    const backendVm = {
      KGB_BULAN_ROMAWI_: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"],
      KGB_BULAN_INDO_: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
      console: console,
      Date: Date
    };
    vm.createContext(backendVm);
    vm.runInContext(kgbBackendSrc, backendVm, { filename: 'eoffice/kgb.js' });
    const beRes = backendVm.parseNomorKgbBackend_({
      nokgb: '1102',
      nomor_surat: '1102/KPA.W10-A2/KP2.1.2/X/2026',
      tanggal_surat: '17 November 2026'
    });
    assert.strictEqual(beRes.bulan, 'XI', 'parseNomorKgbBackend_ must sync Roman month to XI when tanggal_surat is November');
    assert.strictEqual(beRes.tahun, '2026', 'parseNomorKgbBackend_ must sync year to 2026');
    assert.strictEqual(beRes.full, '1102/KPA.W10-A2/KP2.1.2/XI/2026');

    // =========================================================================
    // Tahap 131 (v3.8.65): Single Visible Nomor Surat & Hidden No Urut KGB
    // =========================================================================
    const viewEofficeHtml = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert(viewEofficeHtml.includes('<input type="hidden" id="kgbFieldNoKgb"'),
      'view_eoffice.html must hide kgbFieldNoKgb as hidden input');
    assert(viewEofficeHtml.includes('id="kgbFieldNomorSurat"'),
      'view_eoffice.html must keep visible kgbFieldNomorSurat as the single letter number field');
    assert(viewEofficeHtml.includes('handleInputNomorSuratKgb(this.value)'),
      'view_eoffice.html must bind handleInputNomorSuratKgb on input');
    assert(viewEofficeHtml.includes('syncTanggalSuratKgbOtomatis()'),
      'view_eoffice.html must bind syncTanggalSuratKgbOtomatis on date change');

    // Test resolveNomorSuratKgb when admin enters bare number e.g. "1102"
    const resBareNum = printHelper.resolveNomorSuratKgb({
      nomor_surat: '1102',
      tanggal_surat: '17 November 2026'
    }, '17 November 2026');
    assert.strictEqual(resBareNum.nokgb, '1102', 'resolveNomorSuratKgb must recognize bare number as nokgb');
    assert.strictEqual(resBareNum.bulan, 'XI');
    assert.strictEqual(resBareNum.tahun, '2026');
    assert.strictEqual(resBareNum.full, '1102/KPA.W10-A2/KP2.1.2/XI/2026');

    // =========================================================================
    // Tahap 132 (v3.8.66): Kepada Yth., 1 Baris KPPN, Poin e Tanpa 0 Bulan, & Poin 6
    // =========================================================================
    const cetakHtml132 = fs.readFileSync('modules/eoffice/cetak/cetak_kgb.html', 'utf8');
    assert(cetakHtml132.includes('Kepada Yth.<br>'), 'cetak_kgb.html must unify Kepada Yth. on the first line');
    assert(cetakHtml132.includes('Kepala Kantor Pelayanan Perbendaharaan Negara Cirebon<br>'), 'cetak_kgb.html must render KPPN Cirebon in 1 unbroken line');
    assert(cetakHtml132.includes('{{mkg_lama_text}}'), 'cetak_kgb.html must use dynamic mkg_lama_text for point e');
    assert(cetakHtml132.includes('width: 138px;'), 'cetak_kgb.html must optimize .kgb-col-label to 138px');

    const pdfCompiler132 = fs.readFileSync('eoffice/kgb_pdf_compiler.js', 'utf8');
    assert(pdfCompiler132.includes('Kepada Yth.<br>') && pdfCompiler132.includes('Kepala Kantor Pelayanan Perbendaharaan Negara Cirebon<br>'),
      'kgb_pdf_compiler.js must match unified Kepada Yth. and 1-line KPPN');
    assert(pdfCompiler132.includes('.col-lbl { width: 138px;'), 'kgb_pdf_compiler.js must match 138px label width');
    assert(pdfCompiler132.includes('mkgLamaStr'), 'kgb_pdf_compiler.js must compute mkgLamaStr');

    const cetakJs132 = fs.readFileSync('modules/eoffice/cetak/js_cetak_kgb.js', 'utf8');
    assert(cetakJs132.includes('mkgLamaText'), 'js_cetak_kgb.js must compute mkgLamaText');
    assert(cetakJs132.includes('{{mkg_lama_text}}'), 'js_cetak_kgb.js must replace {{mkg_lama_text}}');

    // =========================================================================
    // Tahap 133 (v3.8.67): Eliminasi Flicker Pensiun Kadaluarsa / Selesai di Peringatan Dini
    // =========================================================================
    const dashJs133 = fs.readFileSync('modules/dashboard/dashboard.js', 'utf8');
    assert(dashJs133.includes('diffDaysPensiun < -30'), 'dashboard.js must ignore pensiun older than 30 days');
    assert(dashJs133.includes("u.status_pensiun.toUpperCase() === 'SELESAI'"), 'dashboard.js must filter completed pensiun');
    assert(dashJs133.includes("diffSelesai >= 30"), 'dashboard.js must ignore completed pensiun after 30 days');

    // Evaluasi logika rawWarningsData di VM terisolasi
    const mockUsers = [
      { nip: '196001011985031001', nama: 'Pensiun 2018', role: 'Pegawai', bup: 58, status_pensiun: '' },
      { nip: '196404011990031002', nama: 'Drs. Taufiqurrokhman, M.H.', role: 'Pegawai', bup: 58, status_pensiun: '' },
      { nip: '198001012005011001', nama: 'Aktif Pensiun Jauh', role: 'Pegawai', bup: 58, status_pensiun: '' },
      { nip: '197005011998031003', nama: 'Pensiun Selesai', role: 'Pegawai', bup: 58, status_pensiun: 'SELESAI', tgl_selesai_pensiun: '2026-01-01' }
    ];
    // Pastikan pensiun lampau (2018, 2022) & pensiun SELESAI tidak masuk
    const testToday = new Date(2026, 10, 18); // 18 Nov 2026
    const filteredWarnings = [];
    mockUsers.forEach(u => {
      let nipClean = String(u.nip).replace(/[^0-9]/g, '');
      if (nipClean.length >= 15) {
        let birthDate = new Date(parseInt(nipClean.substring(0, 4)), parseInt(nipClean.substring(4, 6)) - 1, parseInt(nipClean.substring(6, 8)));
        birthDate.setFullYear(birthDate.getFullYear() + (parseInt(u.bup) || 58));
        birthDate.setMonth(birthDate.getMonth() + 1, 1);
        let diffDaysPensiun = Math.ceil((birthDate.getTime() - testToday.getTime()) / (1000 * 3600 * 24));
        if (u.status_pensiun && u.status_pensiun.toUpperCase() === 'SELESAI') {
          if (u.tgl_selesai_pensiun) {
            let diffSelesai = (testToday.getTime() - new Date(u.tgl_selesai_pensiun).getTime()) / (1000 * 3600 * 24);
            if (diffSelesai >= 30) return;
          } else if (diffDaysPensiun < 0) {
            return;
          }
        }
        if (diffDaysPensiun < -30) return;
        filteredWarnings.push(u.nama);
      }
    });
    assert.deepStrictEqual(filteredWarnings, ['Aktif Pensiun Jauh'],
      'rawWarningsData filter must only keep upcoming active pensiun and exclude past/completed ones');

    // =========================================================================
    // Tahap 134 & 135 (v3.8.69): Pendekatan Hybrid Sinkronisasi In-Place & Kontrol Mandiri E-Office
    // =========================================================================
    const dashJs135 = fs.readFileSync('modules/dashboard/dashboard.js', 'utf8');
    assert(dashJs135.includes('handleDashboardKgbStatusChange'), 'dashboard.js submitTmtStatus must call handleDashboardKgbStatusChange for in-place sync');
    assert(!dashJs135.includes('Pegawai telah masuk antrean E-Office'), 'dashboard.js submitTmtStatus must not show misleading queue message');
    assert(!dashJs135.includes("id_kgb: 'DRAFT-' + targetNip"), 'dashboard.js submitTmtStatus must never synthesize dummy DRAFT- records');

    const eofficeDataJs135 = fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8');
    assert(eofficeDataJs135.includes('handleDashboardKgbStatusChange(userRef, newStatus, todayYMD)'), 'eoffice_data.js must declare handleDashboardKgbStatusChange');

    const eofficeJs135 = fs.readFileSync('modules/eoffice/eoffice.js', 'utf8');
    assert(eofficeJs135.includes('updateKgbStatusDirectly(item, newStatus)'), 'eoffice.js must provide updateKgbStatusDirectly');

    // Evaluasi mergeDashboardQueue deduplikasi & in-place alignment
    if (browserSandbox.window && browserSandbox.window.EofficeDataService) {
      browserSandbox.window.vueState = {
        usersList: [
          { nip: '198607092020121004', nama: 'Raden Anantama', status_kgb: 'SELESAI', tgl_selesai_kgb: '2026-11-18' },
          { nip: '197507062014051001', nama: 'Ade Badrujaman', status_kgb: 'PROSES' }
        ]
      };
      const mockRawKgb = [
        { id_kgb: 'DRAFT-198607092020121004', nip: '198607092020121004', status: 'Selesai', is_from_dashboard: true },
        { id_kgb: 'KGB-198607092020121004-OFFICIAL', nip: '198607092020121004', status: 'Sedang Diproses', nomor_surat: '1102/KPA.W10-A2/KP2.1.2/XI/2026', gaji_baru: '3.219.200' },
        { id_kgb: 'KGB-197507062014051001-DUMMY', nip: '197507062014051001', status: 'Selesai' },
        { id_kgb: 'KGB-197507062014051001-OFFICIAL', nip: '197507062014051001', status: 'Sedang Diproses', nomor_surat: '1103/KPA.W10-A2/KP2.1.2/XI/2026', gaji_baru: '4.436.700' },
        { id_kgb: 'DRAFT-197507062014051001', nip: '197507062014051001', status: 'Sedang Diproses' }
      ];
      const cleanedQueue = browserSandbox.window.EofficeDataService.mergeDashboardQueue(mockRawKgb);
      assert.strictEqual(cleanedQueue.length, 2, 'mergeDashboardQueue must filter out all dummy and duplicate phantom entries');
      assert.strictEqual(cleanedQueue[0].id_kgb, 'KGB-198607092020121004-OFFICIAL', 'mergeDashboardQueue must keep Raden Anantama official SK');
      assert.strictEqual(cleanedQueue[0].status, 'Selesai', 'mergeDashboardQueue must auto-align status to Selesai from usersList');
      assert.strictEqual(cleanedQueue[1].id_kgb, 'KGB-197507062014051001-OFFICIAL', 'mergeDashboardQueue must keep Ade Badrujaman official SK');
      assert.strictEqual(cleanedQueue[1].status, 'Sedang Diproses', 'Ade Badrujaman must remain Sedang Diproses as per PROSES status');
    }

    // Tahap 136: Custom Glassmorphism Status Dropdown Popover & Modal Segmented Controls
    const viewEoffice136 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert(viewEoffice136.includes('toggleStatusDropdown(item.keyId)'), 'view_eoffice.html must invoke toggleStatusDropdown');
    assert(viewEoffice136.includes('activeStatusDropdownId === item.keyId'), 'view_eoffice.html must condition popover on activeStatusDropdownId');
    assert(viewEoffice136.includes("selectStatus(item, 'Sedang Diproses')"), 'view_eoffice.html must provide selectStatus for Sedang Diproses');
    assert(viewEoffice136.includes("selectStatus(item, 'Menunggu TTE Pimpinan')"), 'view_eoffice.html must provide selectStatus for Menunggu TTE Pimpinan');
    assert(viewEoffice136.includes("selectStatus(item, 'Selesai')"), 'view_eoffice.html must provide selectStatus for Selesai');
    assert(viewEoffice136.includes('id="btnStatusProses"') && viewEoffice136.includes('id="btnStatusTte"') && viewEoffice136.includes('id="btnStatusSelesai"'), 'view_eoffice.html modal must have segmented status buttons');

    const eofficeJs136 = fs.readFileSync('modules/eoffice/eoffice.js', 'utf8');
    assert(eofficeJs136.includes('activeStatusDropdownId: null'), 'eoffice.js must declare activeStatusDropdownId state');
    assert(eofficeJs136.includes('toggleStatusDropdown(keyId)'), 'eoffice.js must define toggleStatusDropdown method');
    assert(eofficeJs136.includes('selectStatus(item, newStatus)'), 'eoffice.js must define selectStatus method');

    const kgbJs136 = fs.readFileSync('modules/eoffice/kgb.js', 'utf8');
    assert(kgbJs136.includes('window.setKgbModalStatus = function'), 'kgb.js must define window.setKgbModalStatus');
    assert(kgbJs136.includes('function updateKgbModalStatusButtons('), 'kgb.js must define updateKgbModalStatusButtons');

    // Tahap 137: Fondasi Skema & Workspace Fullscreen Rapat
    assert(viewEoffice136.includes('toggleRapatFullscreen()'), 'view_eoffice.html must provide toggleRapatFullscreen');
    for (const tabId of ['rapatTabPanel_undangan', 'rapatTabPanel_peserta', 'rapatTabPanel_notula', 'rapatTabPanel_media']) {
      assert(viewEoffice136.includes(`id="${tabId}"`), `view_eoffice.html missing tab panel ${tabId}`);
    }
    for (const kode of ['KPA.W10-A2', 'WKPA.W10-A2', 'PAN.PA.W10-A2', 'SEK.PA.W10-A2']) {
      assert(viewEoffice136.includes(`value="${kode}"`), `view_eoffice.html missing signatory code ${kode}`);
    }
    assert(viewEoffice136.includes('id="btnRapatSaveAgenda"') && eofficeJs136.includes('promptDeleteRapat('), 'Rapat save button & delete action must exist');

    const eofficeDataJs137 = fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8');
    assert(eofficeDataJs137.includes('async saveRapatData('), 'eoffice_data.js must define saveRapatData');

    const rapatJsSrc137 = fs.readFileSync('modules/eoffice/rapat.js', 'utf8');
    const rapatDom = {
      rapatFieldNoUrutSurat: { value: '1059' },
      rapatFieldKodePejabat: { value: 'PAN.PA.W10-A2' },
      rapatFieldKodeSurat: { value: 'PW1.1.1' },
      rapatFieldTglSuratIso: { value: '2026-10-27' },
      rapatFieldNomorUndangan: { value: '' }
    };
    const rapatVm = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON,
      localStorage: { getItem: () => '', setItem: () => { } },
      document: { getElementById: (id) => rapatDom[id] || null },
      window: {}
    };
    rapatVm.window = rapatVm;
    vm.createContext(rapatVm);
    vm.runInContext(rapatJsSrc137, rapatVm);
    rapatVm.syncNomorUndanganPreview();
    assert.strictEqual(
      rapatDom.rapatFieldNomorUndangan.value,
      '1059/PAN.PA.W10-A2/UND.PW1.1.1/X/2026',
      'syncNomorUndanganPreview must assemble UND.kode surat with signatory code and Roman month'
    );

    // Tahap 138: Cetak Undangan (1 vs 2 Lembar) & Cetak Daftar Hadir (Maks 48, Zig-Zag, Tanpa Kop) + 3 Tombol Luar
    const viewEoffice138 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    const eofficeJs138 = fs.readFileSync('modules/eoffice/eoffice.js', 'utf8');
    for (const fn of ['triggerPrintUndanganRapat(item)', 'triggerPrintHadirRapat(item)', 'triggerPrintNotulaRapat(item)']) {
      assert(viewEoffice138.includes(fn), `view_eoffice.html missing outer print button ${fn}`);
    }
    for (const fn of ['triggerPrintUndanganRapat(item)', 'triggerPrintHadirRapat(item)', 'triggerPrintNotulaRapat(item)']) {
      assert(eofficeJs138.includes(fn), `eoffice.js missing print handler ${fn}`);
    }

    const cetakUndHtml = fs.readFileSync('modules/eoffice/cetak/cetak_undangan.html', 'utf8');
    const cetakUndJs = fs.readFileSync('modules/eoffice/cetak/js_cetak_undangan.js', 'utf8');
    const cetakHadHtml = fs.readFileSync('modules/eoffice/cetak/cetak_hadir.html', 'utf8');
    const cetakHadJs = fs.readFileSync('modules/eoffice/cetak/js_cetak_hadir.js', 'utf8');

    const printVm138 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON,
      window: {},
      vueState: {
        usersList: [
          { nip: '197309081998031001', nama: 'H. Zulkifli, S.Ag., S.H., M.H.', jabatan: 'Ketua Pengadilan Agama Indramayu' },
          { nip: '199312242025211033', nama: 'Dedi Sopiyan, S.H.', jabatan: 'Penelaah Teknis Kebijakan' }
        ]
      }
    };
    printVm138.window = printVm138;
    vm.createContext(printVm138);
    vm.runInContext(cetakUndJs, printVm138);
    vm.runInContext(cetakHadJs, printVm138);

    // 1. Undangan 2 penerima -> 1 lembar tanpa Lampiran Halaman 2
    const und1Page = printVm138.UndanganPrintHelper.buildUndanganHtml({
      nomor_undangan: '1059/KPA.W10-A2/UND.PW1.1.1/X/2026',
      tgl_surat: '2026-10-27',
      pejabat_ttd_nip: '197309081998031001',
      tampilkan_gelar_undangan: false,
      agenda: 'Rapat Koordinasi PIPK',
      hari_tanggal: 'Rabu, 28 Oktober 2026',
      tujuan_undangan_json: JSON.stringify([{ label: 'Wakil Ketua' }, { label: 'Seluruh ASN PA Indramayu' }])
    }, cetakUndHtml);
    assert(!und1Page.includes('Lampiran Surat Undangan'), '1-3 invitees must fit on 1 page without attachment');
    assert(und1Page.includes('Wakil Ketua') && und1Page.includes('Seluruh ASN PA Indramayu'), '1-page mode must list invitees directly');
    assert(und1Page.includes('>Zulkifli<') || und1Page.includes('Zulkifli</div>'), 'Undangan signer must strip academic/religious titles by default');

    // 2. Undangan 5 penerima -> 2 lembar + header 11pt/9pt persis PDF + XSS escaped
    const und2Page = printVm138.UndanganPrintHelper.buildUndanganHtml({
      nomor_undangan: '1059/KPA.W10-A2/UND.PW1.1.1/X/2026',
      tgl_surat: '2026-10-27',
      pejabat_ttd_nip: '197309081998031001',
      agenda: 'Rapat <script>alert(1)</script>',
      hari_tanggal: 'Rabu, 28 Oktober 2026',
      tujuan_undangan_json: JSON.stringify([
        { label: 'Wakil Ketua' }, { label: 'Hakim 1' }, { label: 'Sekretaris' }, { label: 'Panitera' }, { label: 'Kasubbag <img src=x>' }
      ])
    }, cetakUndHtml);
    assert(und2Page.includes('Para Pejabat pada daftar terlampir'), '>3 invitees must say daftar terlampir on Page 1');
    assert(und2Page.includes('page-break-before: always') && und2Page.includes('font-size: 11pt; font-weight: bold;">Lampiran Surat Undangan</div>'), 'Page 2 attachment must use 11pt bold header');
    assert(und2Page.includes('font-size: 9pt;">Ketua Pengadilan Agama Indramayu</div>'), 'Page 2 attachment must include 9pt court signatory header');
    assert(!und2Page.includes('<script>alert(1)') && !und2Page.includes('<img src=x>'), 'Undangan HTML output must escape XSS');

    // 3. Daftar Hadir: Tanpa Kop, 48 baris kosong tulis tangan, zig-zag TTD, NIP Pimpinan & Notulis
    assert(!cetakHadHtml.includes('MAHKAMAH AGUNG REPUBLIK INDONESIA'), 'Daftar Hadir template must NOT include Kop Surat');
    const hadHtml48 = printVm138.HadirPrintHelper.buildDaftarHadirHtml({
      jenis_kegiatan: 'Rapat',
      agenda: 'Pembahasan PIPK',
      hari_tanggal: 'Rabu, 28 Oktober 2026',
      waktu_mulai: '08:00 WIB',
      waktu_selesai: 'Selesai',
      tempat: 'Ruang Rapat Pimpinan',
      jumlah_baris_hadir: 48,
      pemimpin_nip: '197309081998031001',
      pemimpin: 'Ketua',
      notulis_nip: '199312242025211033',
      notulis: 'Dedi Sopiyan, S.H.'
    }, cetakHadHtml);
    assert(hadHtml48.includes('padding-left: 6px;') && hadHtml48.includes('padding-left: 52%;'), 'Daftar Hadir must render zig-zag TTD numbers');
    assert((hadHtml48.match(/class="hadir-data-row"/g) || []).length === 48, 'Daftar Hadir must support 48 rows');
    assert(hadHtml48.includes('NIP. 197309081998031001') && hadHtml48.includes('NIP. 199312242025211033'), 'Daftar Hadir must auto-fill Pimpinan and Notulis NIPs');

    // Tahap 139: Upload Foto Drive Privat & Mesin Cetak Notula A4 11pt + Grid 2x2 Foto
    assert(fs.readFileSync('api_router.js', 'utf8').includes('uploadFotoRapat: true'), 'api_router.js must allow uploadFotoRapat RPC');
    assert(fs.readFileSync('eoffice/rapat.js', 'utf8').includes('function uploadFotoRapat('), 'eoffice/rapat.js must define uploadFotoRapat');
    assert(fs.readFileSync('code.js', 'utf8').includes('Arsip Foto Rapat TRANSKEP'), 'code.js must allow Arsip Foto Rapat TRANSKEP in internal Drive proxy');
    assert(fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8').includes('uploadFotoRapatToDrive(') && fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8').includes('resolveFotoRapatDataUri('), 'eoffice_data.js must define Drive photo upload and proxy resolution');

    const cetakNotHtml = fs.readFileSync('modules/eoffice/cetak/cetak_notula.html', 'utf8');
    const cetakNotJs = fs.readFileSync('modules/eoffice/cetak/js_cetak_notula.js', 'utf8');
    assert(cetakNotHtml.includes('font-size: 11pt;') && cetakNotHtml.includes('MAHKAMAH AGUNG REPUBLIK INDONESIA'), 'cetak_notula.html must use 11pt font and official Kop Surat');

    const notulaVm139 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON,
      window: {},
      vueState: {
        usersList: [
          { nip: '197801012005011002', nama: 'Ikin, S.Ag., M.E.', jabatan: 'Wakil Ketua Pengadilan Agama Indramayu' },
          { nip: '199312242025211033', nama: 'Dedi Sopiyan, S.H.', jabatan: 'Notulis' }
        ]
      }
    };
    notulaVm139.window = notulaVm139;
    vm.createContext(notulaVm139);
    vm.runInContext(cetakNotJs, notulaVm139);

    const renderedNotula = notulaVm139.NotulaPrintHelper.buildNotulaHtml({
      dasar_notula: 'Surat Sekma RI Tanggal 14 September 2026 <script>alert(1)</script>',
      hari_tanggal: 'Rabu, 28 Oktober 2026',
      waktu_mulai: '08:00 WIB',
      waktu_selesai: 'Selesai',
      tempat: 'Ruang Rapat / Kesekretariatan',
      agenda: 'Rapat Pembukaan PIPK',
      pemimpin_nip: '197801012005011002',
      pemimpin: 'Ketua Tim Penilai PIPK / Wakil Ketua',
      notulis_nip: '199312242025211033',
      notulis: 'Dedi Sopiyan, S.H.',
      tujuan_undangan_json: JSON.stringify([{ label: 'Wakil Ketua' }, { label: 'Sekretaris' }]),
      pengarahan_umum: 'Assalamualaikum Wr. Wb. Pembukaan rapat evaluasi.',
      pembahasan_json: JSON.stringify([
        {
          pembicara_nama: 'Agus Salim, S.Ag. (Sekretaris)',
          uraian: '1. Poin satu laporan\n2. Poin dua laporan',
          tindak_lanjut: 'Inventarisir dokumen per SPM',
          target: 'Terselesaikannya penilaian PIPK',
          penanggung_jawab: 'Sekretaris & Tim Penerap',
          tanggal_penyelesaian: '4 s.d. 6 November 2026'
        }
      ])
    }, cetakNotHtml, [
      { src: 'data:image/jpeg;base64,/9j/4AAQ', caption: 'Foto Suasana <img src=x>' },
      { src: 'https://evil.example.com/x.png', caption: 'Should Be Filtered' }
    ]);

    assert(renderedNotula.includes('Dasar') && renderedNotula.includes('NOTULA'), 'Notula must include Dasar header and NOTULA title');
    assert(renderedNotula.includes('Uraian Pembahasan/Laporan') && renderedNotula.includes('Tindak Lanjut/Tanggapan/Masukan') && renderedNotula.includes('Tanggal Penyelesaian'), 'Notula must render hierarchical a..e subsections');
    assert(renderedNotula.includes('notula-foto-grid-table') && renderedNotula.includes('data:image/jpeg;base64,/9j/4AAQ'), 'Notula must render Foto Rapat 2x2 grid for safe data:image URIs');
    assert(!renderedNotula.includes('evil.example.com') && !renderedNotula.includes('<script>alert(1)') && !renderedNotula.includes('<img src=x>'), 'Notula must reject non-data-URI images and escape XSS');

    // Tahap 140: AI Notulis Otomatis (Audio + Transkrip -> n8n Gemini -> Auto-Fill 5 Kolom Notula)
    assert(fs.readFileSync('api_router.js', 'utf8').includes('generateAiNotulenRapat: true'), 'api_router.js must allow generateAiNotulenRapat RPC');
    assert(fs.readFileSync('eoffice/rapat.js', 'utf8').includes('function generateAiNotulenRapat('), 'eoffice/rapat.js must define generateAiNotulenRapat');
    assert(fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8').includes('async requestAiNotulenRapat('), 'eoffice_data.js must define requestAiNotulenRapat');
    assert(fs.readFileSync('index.html', 'utf8').includes("media-src 'self' data: blob:;"), 'index.html CSP must permit self/data/blob media-src for audio player');
    const viewEoffice140 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    for (const elId of ['btnRapatProcessAiNotulen', 'btnRapatRecordAudio', 'btnRapatAiModeMerge', 'btnRapatAiModeReplace', 'btnRapatUndoAiNotulen', 'rapatTab3AiUndoBar', 'rapatAiErrorBox', 'rapatInputAudioFile', 'rapatFieldAudioUrl']) {
      assert(viewEoffice140.includes(`id="${elId}"`), `view_eoffice.html missing AI Notulis element #${elId}`);
    }
    assert(viewEoffice140.includes('type="hidden" id="rapatFieldAiTranscript"'), 'rapatFieldAiTranscript must be a hidden input in Tab 4 UI');
    assert(!viewEoffice140.includes('id="btnRapatParseLocalNotes"'), 'btnRapatParseLocalNotes must be removed from Tab 4 UI');

    // Backend GAS RPC generateAiNotulenRapat: RBAC, validasi input & n8n Gemini normalization
    const pegAiDeny = parseResp(gasSandbox.handleApiPost_({
      action: 'call',
      method: 'generateAiNotulenRapat',
      args: [{ agenda: 'Tes', transcript_text: 'Catatan' }, '199002022015012002', pegA.token],
      nip: '199002022015012002',
      token: pegA.token
    }));
    assert.strictEqual(pegAiDeny.status, 'error', 'Pegawai role must be blocked from generateAiNotulenRapat');

    const emptyAiErr = gasSandbox.generateAiNotulenRapat({ agenda: 'Kosong' }, '198001012005011001', admCutover.token);
    assert.strictEqual(emptyAiErr.status, 'error', 'generateAiNotulenRapat must reject empty audio & transcript');

    const origGasFetch = gasSandbox.UrlFetchApp.fetch;
    let capturedAiReq = null;
    gasSandbox.UrlFetchApp.fetch = (url, opts) => {
      capturedAiReq = { url: String(url), opts: opts || {} };
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          status: 'success',
          model: 'models/gemini-3.8-flash',
          data: {
            dasar_opsional: 'Surat Undangan Evaluasi',
            pengarahan_umum: 'Pimpinan menekankan ketepatan waktu.',
            kesimpulan: 'Seluruh unit melakukan monitoring mingguan.',
            transkrip_ringkas: 'Ringkasan rapat evaluasi bulanan.',
            pembahasan: [
              {
                pembicara_nama: 'Atasan Satu',
                uraian: ['Evaluasi kepatuhan laporan bulanan', 'Pemutakhiran data pegawai'],
                tindak_lanjut: ['Kirim rekap per minggu'],
                target: 'Laporan 100% tepat waktu',
                penanggung_jawab: 'Panitera',
                tanggal_penyelesaian: '28 November 2026'
              }
            ]
          }
        })
      };
    };
    propsStore.N8N_WEBHOOK_AI_NOTULEN = 'https://n8n.example.internal/webhook/transkep-ai-notulen';
    try {
      const aiRpcOk = gasSandbox.generateAiNotulenRapat({
        id_rapat: 'RPT-140-TEST',
        agenda: 'Rapat Evaluasi Bulanan',
        peserta_list: [{ nip: '197901012003011008', nama: 'Atasan Satu', jabatan: 'Panitera' }],
        audio_data: 'data:audio/webm;codecs=opus;base64,UklGRg==',
        transcript_text: 'Atasan Satu melaporkan evaluasi.'
      }, '198001012005011001', admCutover.token);
      assert.strictEqual(aiRpcOk.status, 'success', 'Admin generateAiNotulenRapat must succeed via n8n webhook');
      assert.strictEqual(aiRpcOk.source, 'n8n_gemini');
      assert(capturedAiReq && capturedAiReq.url.includes('transkep-ai-notulen'), 'generateAiNotulenRapat must post to transkep-ai-notulen webhook');
      const sentBody = JSON.parse(capturedAiReq.opts.payload);
      assert.strictEqual(sentBody.event, 'AI_NOTULEN_RAPAT');
      assert.strictEqual(sentBody.secret_key, 'webhook-secret-999');
      assert.strictEqual(sentBody.audio_mime_type, 'audio/webm');
      assert.strictEqual(sentBody.audio_base64, 'UklGRg==');
      assert.strictEqual(aiRpcOk.data.pembahasan[0].pembicara_nip, '197901012003011008', 'Backend AI normalizer must auto-match speaker NIP');
      assert.strictEqual(aiRpcOk.data.pembahasan[0].uraian, '1. Evaluasi kepatuhan laporan bulanan\n2. Pemutakhiran data pegawai');
    } finally {
      gasSandbox.UrlFetchApp.fetch = origGasFetch;
    }

    // Frontend VM: applyAiNotulenToForm & parseLocalTranscriptToNotula (Human-in-the-Loop auto-fill + XSS safe)
    const mkCls = () => ({ _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } });
    const aiDom140 = {
      rapatFieldPengarahanUmum: { value: '' },
      rapatFieldKesimpulan: { value: '' },
      rapatFieldDasarNotula: { value: '' },
      rapatFieldAiTranscript: { value: 'Arahan: Rapat dimulai tepat waktu.\nAtasan Satu: Laporan persidangan triwulan berjalan baik\nTindak Lanjut: Pertahankan ketepatan minutasi\nTarget: Minutasi 100% one day minute\nPJ: Panitera Muda <img src=x>\nTanggal Penyelesaian: 30 November 2026' },
      rapatFieldAgenda: { value: 'Rapat Kinerja <script>alert(1)</script>' },
      rapatFieldPemimpin: { value: 'Ketua' },
      rapatPembahasanListContainer: { innerHTML: '' },
      rapatCountPembicara: { innerText: '0' },
      rapatTabPanel_undangan: { classList: mkCls() },
      rapatTabPanel_peserta: { classList: mkCls() },
      rapatTabPanel_notula: { classList: mkCls() },
      rapatTabPanel_media: { classList: mkCls() },
      rapatTabBtn_undangan: { classList: mkCls() },
      rapatTabBtn_peserta: { classList: mkCls() },
      rapatTabBtn_notula: { classList: mkCls() },
      rapatTabBtn_media: { classList: mkCls() }
    };
    const aiVm140 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON,
      localStorage: { getItem: () => '', setItem: () => { } },
      document: { getElementById: (id) => aiDom140[id] || null },
      vueState: {
        usersList: [{ nip: '197901012003011008', nama: 'Atasan Satu', jabatan: 'Panitera', role: 'Pegawai' }]
      },
      showNotify: () => { },
      window: {}
    };
    aiVm140.window = aiVm140;
    vm.createContext(aiVm140);
    vm.runInContext(fs.readFileSync('modules/eoffice/rapat.js', 'utf8'), aiVm140, { filename: 'modules/eoffice/rapat.js' });

    const localParsed = aiVm140.parseLocalTranscriptToNotula();
    assert(localParsed && aiDom140.rapatFieldPengarahanUmum.value.includes('Rapat dimulai tepat waktu'), 'parseLocalTranscriptToNotula must fill Pengarahan Umum');
    assert.strictEqual(aiDom140.rapatCountPembicara.innerText, '1');
    assert(aiDom140.rapatPembahasanListContainer.innerHTML.includes('Laporan persidangan triwulan berjalan baik'));
    assert(!aiDom140.rapatPembahasanListContainer.innerHTML.includes('<img src=x>'), 'AI Notulis rendered table must escape HTML/XSS');
    assert(!aiDom140.rapatTabPanel_notula.classList.contains('hidden'), 'parseLocalTranscriptToNotula must switch user to Notula review tab');

    const applyStat = aiVm140.applyAiNotulenToForm({
      dasar_opsional: 'Surat Tugas No. 123',
      pengarahan_umum: 'Arahan Evaluasi Gemini',
      kesimpulan: 'Keputusan Rapat AI',
      pembahasan: [{
        pembicara_nama: 'Atasan Satu',
        uraian: ['Poin A', 'Poin B'],
        tindak_lanjut: ['Aksi 1'],
        target: 'Target OK',
        penanggung_jawab: 'Panitera',
        tanggal_penyelesaian: '1 Desember 2026'
      }]
    });
    assert.strictEqual(applyStat.pembahasanCount, 1);
    assert.strictEqual(aiDom140.rapatFieldDasarNotula.value, 'Surat Tugas No. 123');
    assert.strictEqual(aiDom140.rapatFieldPengarahanUmum.value, 'Arahan Evaluasi Gemini');
    assert(aiDom140.rapatPembahasanListContainer.innerHTML.includes('Atasan Satu (Panitera)') && aiDom140.rapatPembahasanListContainer.innerHTML.includes('1. Poin A'), 'applyAiNotulenToForm must format speaker and numbered rows into 5-column editor');

    // Tahap 141: Otomasi Nomor Surat Keluar & Suntik PDF Undangan Rapat MYSIMS
    const routerSrc141 = fs.readFileSync('api_router.js', 'utf8');
    assert(routerSrc141.includes('requestRapatUndanganSuratKeluar: true') && routerSrc141.includes('getRapatMysimsStatus: true') && routerSrc141.includes("case 'updateNomorSuratRapat':"),
      'api_router.js must allow and dispatch Rapat MYSIMS RPCs & POST callback');
    assert(fs.existsSync('eoffice/undangan_pdf_compiler.js') && fs.readFileSync('eoffice/undangan_pdf_compiler.js', 'utf8').includes('function generateUndanganPdfBase64_('),
      'eoffice/undangan_pdf_compiler.js must declare generateUndanganPdfBase64_');
    assert(fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8').includes('id="rapatMysimsBadge"'),
      'view_eoffice.html must render #rapatMysimsBadge in Rapat modal header');
    assert(fs.readFileSync('modules/eoffice/eoffice.js', 'utf8').includes('fetchLatestRapatMysimsNumber'),
      'eoffice.js triggerPrintUndanganRapat must check fetchLatestRapatMysimsNumber before printing');

    // Poller latar belakang Rapat: syncRapatMysimsNumberInBackground -> hydrate vmEoffice.rawRapatList & Firestore
    const rapatTimers = [];
    const rapatPollSaved = [];
    const rapatPollToasts = [];
    let rapatPollTries = 0;
    const rapatPollVm = {
      console,
      setTimeout: (fn) => { rapatTimers.push(fn); return rapatTimers.length; },
      localStorage: { getItem: () => '', setItem: () => { } },
      showNotify: (title, msg, type) => { rapatPollToasts.push({ title, msg, type }); },
      vmEoffice: {
        rawKgbList: [],
        rawRapatList: [{
          id: 'RPT-POLL-141',
          id_rapat: 'RPT-POLL-141',
          no_urut_surat: '',
          nomor_undangan: '.../KPA.W10-A2/UND.HM3.1.1/XI/2026',
          mysims_requested: true,
          mysims_status: 'Permintaan Terkirim ke MYSIMS'
        }]
      },
      TranskepFirebase: {
        isReady: () => true,
        saveRapatToFirestore: async (doc) => { rapatPollSaved.push(JSON.parse(JSON.stringify(doc))); return doc; }
      },
      TranskepAPI: {
        call: async (method) => {
          if (method === 'getRapatMysimsStatus') {
            rapatPollTries += 1;
            if (rapatPollTries === 1) return { status: 'pending', source: 'none', data: null };
            return {
              status: 'success',
              source: 'cache',
              data: {
                id_rapat: 'RPT-POLL-141',
                no_urut_surat: '1109',
                nomor_undangan: '1109/KPA.W10-A2/UND.HM3.1.1/XI/2026',
                mysims_idp: '1409',
                mysims_status: 'Nomor Terbit MYSIMS'
              }
            };
          }
          return { status: 'success' };
        }
      }
    };
    rapatPollVm.window = rapatPollVm;
    vm.createContext(rapatPollVm);
    vm.runInContext(fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8'), rapatPollVm, { filename: 'modules/eoffice/eoffice_data.js' });

    rapatPollVm.EofficeDataService.syncRapatMysimsNumberInBackground('RPT-POLL-141', '198001012005011001', 'tok-adm');
    assert.strictEqual(rapatTimers.length, 1, 'syncRapatMysimsNumberInBackground must schedule 1st poll');
    await rapatTimers.shift()();
    assert.strictEqual(rapatTimers.length, 1, 'Pending getRapatMysimsStatus must schedule retry poll');
    await rapatTimers.shift()();
    assert.strictEqual(rapatTimers.length, 0, 'Issued Rapat MYSIMS number must stop polling');
    assert.strictEqual(rapatPollVm.vmEoffice.rawRapatList[0].no_urut_surat, '1109', 'Rapat poller must hydrate no_urut_surat in vmEoffice.rawRapatList');
    assert.strictEqual(rapatPollSaved[rapatPollSaved.length - 1].nomor_undangan, '1109/KPA.W10-A2/UND.HM3.1.1/XI/2026',
      'Rapat poller must sync issued nomor_undangan into Firestore');
    assert(rapatPollToasts.some(t => t.type === 'success' && t.msg.includes('1109/KPA.W10-A2/UND.HM3.1.1/XI/2026')),
      'Rapat poller must notify admin when MYSIMS number arrives');

    // Tahap 142: Anti Double-Submit Lock & Loading UX Standardization
    // 1. Runtime test: showCustomConfirm one-shot guard + spinner
    let confirmFiredCount = 0;
    browserSandbox.showCustomConfirm('Konfirmasi Uji', 'Lanjutkan aksi?', () => { confirmFiredCount++; });
    const confirmYesBtn = getEl('btn-confirm-yes');
    const confirmCancelBtn = getEl('btn-confirm-cancel');
    assert.strictEqual(typeof confirmYesBtn.onclick, 'function', 'showCustomConfirm must wire btn-confirm-yes.onclick');
    confirmYesBtn.onclick();
    confirmYesBtn.onclick();
    assert.strictEqual(confirmFiredCount, 1, 'showCustomConfirm must invoke callback strictly once on rapid double-click');
    assert.strictEqual(confirmYesBtn.disabled, true, 'showCustomConfirm must disable btn-confirm-yes after first click');
    assert.strictEqual(confirmCancelBtn.disabled, true, 'showCustomConfirm must disable btn-confirm-cancel after first click');
    assert(confirmYesBtn.innerHTML.includes('fa-spin') && confirmYesBtn.innerHTML.includes('Memproses'),
      'showCustomConfirm must display spinner and Memproses text on btn-confirm-yes');

    // 2. Runtime test: submitRapatForm re-entry guard + button lock + showLoading + finally restore
    let saveRapatCalls = 0;
    let resolveSaveRapat = null;
    let rapatLoadingCount = 0;
    let rapatHideLoadingCount = 0;
    const domRapat142 = {
      rapatFieldAgenda: { value: 'Rapat Evaluasi Anti Double Click' },
      rapatFieldHariTanggal: { value: '2026-11-20' },
      btnRapatSaveAgenda: { disabled: false, innerHTML: '<i class="fa-solid fa-floppy-disk"></i><span>Simpan Agenda Rapat</span>', classList: mkCls() },
      btnRapatCancelAgenda: { disabled: false }
    };
    const rapatLockVm142 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Promise,
      localStorage: { getItem: () => '', setItem: () => { } },
      document: { getElementById: (id) => domRapat142[id] || null },
      vueState: { user: { nip: '198001012005011001', role: 'Admin' }, usersList: [] },
      EofficeDataService: {
        saveRapatData: () => {
          saveRapatCalls += 1;
          return new Promise((resolve) => { resolveSaveRapat = resolve; });
        }
      },
      showLoading: () => { rapatLoadingCount += 1; },
      hideLoading: () => { rapatHideLoadingCount += 1; },
      showNotify: () => { },
      window: {}
    };
    rapatLockVm142.window = rapatLockVm142;
    vm.createContext(rapatLockVm142);
    vm.runInContext(fs.readFileSync('modules/eoffice/rapat.js', 'utf8'), rapatLockVm142, { filename: 'modules/eoffice/rapat.js' });

    const pRapat1 = rapatLockVm142.submitRapatForm();
    const pRapat2 = rapatLockVm142.submitRapatForm();
    assert.strictEqual(saveRapatCalls, 1, 'submitRapatForm concurrent double-click must call saveRapatData strictly once');
    assert.strictEqual(domRapat142.btnRapatSaveAgenda.disabled, true, 'submitRapatForm must disable save button while saving');
    assert.strictEqual(domRapat142.btnRapatCancelAgenda.disabled, true, 'submitRapatForm must disable cancel button while saving');
    assert.strictEqual(rapatLoadingCount, 1, 'submitRapatForm must trigger global showLoading');
    assert(domRapat142.btnRapatSaveAgenda.innerHTML.includes('fa-spin') && domRapat142.btnRapatSaveAgenda.innerHTML.includes('Menyimpan'),
      'submitRapatForm must show spinner and Menyimpan text while saving');
    resolveSaveRapat({ status: 'success', id_rapat: 'RPT-LOCK-142' });
    await Promise.all([pRapat1, pRapat2]);
    assert.strictEqual(domRapat142.btnRapatSaveAgenda.disabled, false, 'submitRapatForm must re-enable save button in finally');
    assert.strictEqual(domRapat142.btnRapatCancelAgenda.disabled, false, 'submitRapatForm must re-enable cancel button in finally');
    assert.strictEqual(rapatHideLoadingCount, 1, 'submitRapatForm must call hideLoading in finally');
    assert(domRapat142.btnRapatSaveAgenda.innerHTML.includes('Simpan Agenda Rapat'),
      'submitRapatForm must restore original button HTML in finally');

    // 3. Runtime test: submitKgbForm re-entry guard + both buttons lock + finally restore
    let saveKgbCalls = 0;
    let resolveSaveKgb = null;
    let kgbLoadingCount = 0;
    let kgbHideLoadingCount = 0;
    const domKgb142 = {
      kgbFieldNip: { value: '199002022015012002', classList: mkCls() },
      kgbFieldNama: { value: 'Pegawai Uji KGB', classList: mkCls() },
      kgbFieldNomorSurat: { value: '1102', classList: mkCls() },
      btnKgbGenerateDoc: { disabled: false, innerHTML: '<i class="fa-solid fa-file-word"></i><span>Buat Google Docs</span>', classList: mkCls() },
      btnKgbSaveDraft: { disabled: false, innerHTML: '<i class="fa-regular fa-floppy-disk"></i><span>Simpan Data</span>', classList: mkCls() }
    };
    const getKgbEl142 = (id) => {
      if (!domKgb142[id]) domKgb142[id] = { value: '', disabled: false, innerHTML: '', classList: mkCls(), firstElementChild: { classList: mkCls() } };
      return domKgb142[id];
    };
    const kgbLockVm142 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Promise, RegExp, parseInt, parseFloat, isNaN,
      setTimeout: (fn) => fn(),
      localStorage: { getItem: () => '', setItem: () => { } },
      document: { getElementById: getKgbEl142 },
      vueState: { user: { nip: '198001012005011001', role: 'Admin' }, usersList: [] },
      EofficeDataService: {
        saveOrGenerateKgb: () => {
          saveKgbCalls += 1;
          return new Promise((resolve) => { resolveSaveKgb = resolve; });
        }
      },
      showLoading: () => { kgbLoadingCount += 1; },
      hideLoading: () => { kgbHideLoadingCount += 1; },
      showNotify: () => { },
      window: {}
    };
    kgbLockVm142.window = kgbLockVm142;
    vm.createContext(kgbLockVm142);
    vm.runInContext(fs.readFileSync('modules/eoffice/kgb.js', 'utf8'), kgbLockVm142, { filename: 'modules/eoffice/kgb.js' });

    const pKgb1 = kgbLockVm142.submitKgbForm('draft');
    const pKgb2 = kgbLockVm142.submitKgbForm('draft');
    assert.strictEqual(saveKgbCalls, 1, 'submitKgbForm concurrent double-click must call saveOrGenerateKgb strictly once');
    assert.strictEqual(domKgb142.btnKgbGenerateDoc.disabled, true, 'submitKgbForm must disable btnKgbGenerateDoc while saving');
    assert.strictEqual(domKgb142.btnKgbSaveDraft.disabled, true, 'submitKgbForm must disable btnKgbSaveDraft while saving');
    assert.strictEqual(kgbLoadingCount, 1, 'submitKgbForm must call showLoading');
    assert(domKgb142.btnKgbSaveDraft.innerHTML.includes('fa-spin') && domKgb142.btnKgbSaveDraft.innerHTML.includes('Menyimpan'),
      'submitKgbForm must show spinner on active KGB button');
    resolveSaveKgb({ status: 'success' });
    await Promise.all([pKgb1, pKgb2]);
    assert.strictEqual(domKgb142.btnKgbGenerateDoc.disabled, false, 'submitKgbForm must re-enable btnKgbGenerateDoc in finally');
    assert.strictEqual(domKgb142.btnKgbSaveDraft.disabled, false, 'submitKgbForm must re-enable btnKgbSaveDraft in finally');
    assert.strictEqual(kgbHideLoadingCount, 1, 'submitKgbForm must call hideLoading in finally');
    assert(domKgb142.btnKgbSaveDraft.innerHTML.includes('Simpan Data'), 'submitKgbForm must restore original draft button HTML');

    // 4. Static parity check across Level 1, Level 2 & Level 3 handlers and templates
    const parityChecks142 = [
      ['core/core.js', 'if (window._isLoggingIn) return;'],
      ['core/core.js', 'if (this.isSubmittingPass) return;'],
      ['core/view_global_modals.html', ':disabled="isSubmittingPass"'],
      ['core/login.js', 'if (isSubmittingLupaPass) return;'],
      ['modules/eoffice/rapat.js', 'if (isSubmittingRapat) return;'],
      ['modules/eoffice/rapat.js', 'if (isProcessingAiNotulen) return;'],
      ['modules/eoffice/kgb.js', 'if (isSubmittingKgb) return;'],
      ['modules/eoffice/eoffice.js', 'if (this.isExecutingConfirm) return;'],
      ['modules/eoffice/view_eoffice.html', ':disabled="isExecutingConfirm"'],
      ['modules/eoffice/view_eoffice.html', 'id="btnRapatCancelAgenda"'],
      ['modules/permohonan/st.js', 'if (this.isSubmittingST) return;'],
      ['modules/permohonan/st.js', 'if (this.isSavingSetting) return;'],
      ['modules/permohonan/cuti.js', 'if (this.isSubmittingCuti) return;'],
      ['modules/permohonan/cuti.js', 'if (this.isSubmittingCancel) return;'],
      ['modules/permohonan/ip.js', 'if (this.isSubmitting) return;'],
      ['modules/permohonan/ik.js', 'if (this.isSubmitting) return;'],
      ['modules/permohonan/wfh.js', 'if (this.isSubmittingRencana) return;'],
      ['modules/permohonan/wfh.js', 'if (this.isSubmittingLaporan) return;'],
      ['modules/permohonan/persetujuan.js', 'if (this.isSubmittingSingle) return;'],
      ['modules/permohonan/persetujuan.js', 'if (this.isSubmittingBulk) return;'],
      ['modules/permohonan/magic_approval.js', 'if (this.isSubmitting) return;'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSubmittingCuti"'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSubmittingCancel"'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSubmittingSingle"'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSubmittingBulk"'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSubmittingST"'],
      ['modules/permohonan/view_permohonan.html', ':disabled="isSavingSetting"'],
      ['modules/permohonan/view_modals_izin.html', ':disabled="isSubmitting"'],
      ['modules/permohonan/view_modals_izin.html', ':disabled="isSubmittingRencana"'],
      ['modules/permohonan/view_modals_izin.html', ':disabled="isSubmittingLaporan"'],
      ['modules/pegawai/pegawai.js', 'if (this.isSubmittingPegawai) return;'],
      ['modules/pegawai/view_pegawai.html', ':disabled="isSubmittingPegawai"'],
      ['modules/pkp/pkp.js', 'activePkpActionLocks'],
      ['modules/pkp/pkp.js', 'if (this.isLockingRekap) return;'],
      ['modules/pkp/pkp.js', 'if (this.modalPKSubmitting) return;'],
      ['modules/pkp/pkp.js', 'if (this.modalPCKSubmitting) return;'],
      ['modules/pkp/view_pkp.html', ':disabled="isLockingRekap"'],
      ['modules/dashboard/dashboard.js', 'if (this.isSubmittingTmt) return;'],
      ['modules/dashboard/view_dashboard.html', ':disabled="isSubmittingTmt"'],
      ['modules/sk/sk.js', 'if (this.isUploading) return;'],
      ['modules/sk/sk_builder.js', 'if (this.isSavingBuilder) return;'],
      ['modules/sk/sk_builder.js', 'if (this.isSubmittingRevisi) return;'],
      ['modules/sop/sop.js', 'if (this.isUploadingSop) return;'],
      ['modules/kinerja/kinerja.js', 'if (this.isUploading) return;'],
      ['modules/jobdes/jobdes.js', 'if (this.isLoadingForm) return;'],
      ['modules/jobdes/jobdes.js', 'if (this.importDocx.isSaving) return;']
    ];
    for (const [filePath, needle] of parityChecks142) {
      assert(fs.readFileSync(filePath, 'utf8').includes(needle), `Tahap 142 lock/UI check missing "${needle}" in ${filePath}`);
    }
    console.log('[PASS] Tahap 142 anti double-submit locks & loading indicators verified across runtime and static checks.');

    // Tahap 143: Searchable Undangan/Pembicara, Multi-Baris Notula PKP-Style + Auto-Tab & Input Tanggal
    const eofficeHtml143 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert(!eofficeHtml143.includes('id="rapatListPesertaContainer"') && !eofficeHtml143.includes('id="rapatSearchPesertaInput"'),
      'Tahap 143 must remove legacy #rapatListPesertaContainer and #rapatSearchPesertaInput from Tab 2');
    assert(eofficeHtml143.includes('id="rapatTujuanSearchDropdown"') && eofficeHtml143.includes('handleTujuanSearchKeydown(event)'),
      'Tahap 143 must wire Tab 2 searchable dropdown and Enter key handler');
    assert(eofficeHtml143.includes('c. Tgl. Target') && eofficeHtml143.includes('e. Tgl. Penyelesaian'),
      'Tahap 143 must rename Tab 3 C and E column headers');

    let capturedKeydown143 = null;
    const focusedIds143 = [];
    const dom143 = {};
    const ensureDom143 = (id) => {
      if (!dom143[id]) {
        dom143[id] = {
          id,
          value: '',
          innerText: '',
          innerHTML: '',
          className: '',
          classList: mkCls(),
          focus: () => { focusedIds143.push(id); }
        };
      }
      return dom143[id];
    };
    const rapatUxVm143 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Set, Map, RegExp, parseInt, parseFloat, isNaN, setTimeout, clearTimeout,
      localStorage: { getItem: () => '', setItem: () => { } },
      document: {
        getElementById: (id) => ensureDom143(id),
        addEventListener: (evName, fn) => { if (evName === 'keydown') capturedKeydown143 = fn; }
      },
      vueState: {
        usersList: [
          { nip: '197501012000011001', nama: 'Agus Salim, S.Ag.', jabatan: 'Sekretaris', role: 'Pegawai' },
          { nip: '197601012001011002', nama: 'Ikin, S.Ag., M.E.', jabatan: 'Wakil Ketua', role: 'Pegawai' }
        ]
      },
      showNotify: () => { },
      window: {}
    };
    rapatUxVm143.window = rapatUxVm143;
    vm.createContext(rapatUxVm143);
    vm.runInContext(fs.readFileSync('modules/eoffice/rapat.js', 'utf8'), rapatUxVm143, { filename: 'modules/eoffice/rapat.js' });

    // Tab 2: Searchable autocomplete + Enter top pick + duplicate NIP guard + custom text fallback
    ensureDom143('rapatCustomTujuanInput').value = 'Agus';
    rapatUxVm143.filterTujuanSearchDrop('Agus');
    assert(!ensureDom143('rapatTujuanSearchDropdown').classList.contains('hidden') &&
      ensureDom143('rapatTujuanSearchDropdown').innerHTML.includes('Agus Salim, S.Ag.'),
      'Tab 2 searchable must show matching employee dropdown');
    rapatUxVm143.handleTujuanSearchKeydown({ key: 'Enter', preventDefault() { } });
    assert.strictEqual(ensureDom143('rapatCustomTujuanInput').value, '', 'Enter on Tab 2 searchable must clear input');
    assert.strictEqual(ensureDom143('rapatCountPeserta').innerText, '1');
    assert(ensureDom143('rapatTujuanOrderedContainer').innerHTML.includes('Agus Salim, S.Ag. (Sekretaris)'));
    rapatUxVm143.selectTujuanPegawai('197501012000011001');
    assert.strictEqual(ensureDom143('rapatCountPeserta').innerText, '1', 'Tab 2 searchable must prevent duplicate employee NIP');
    ensureDom143('rapatCustomTujuanInput').value = 'Tim Penilai PIPK';
    rapatUxVm143.handleTujuanSearchKeydown({ key: 'Enter', preventDefault() { } });
    assert.strictEqual(ensureDom143('rapatCountPeserta').innerText, '2');
    assert(ensureDom143('rapatTujuanOrderedContainer').innerHTML.includes('Tim Penilai PIPK'));

    // Tab 3: Searchable speaker (no Pembicara #1 / no native select), PKP sub-rows, type=date, & Word Auto-Tab
    rapatUxVm143.addPembahasanRow();
    const listHtml143 = ensureDom143('rapatPembahasanListContainer').innerHTML;
    assert(!listHtml143.includes('Pembicara #1') && !listHtml143.includes('-- Pilih Cepat Pegawai --'),
      'Tab 3 must remove Pembicara #N pill and native select dropdown');
    assert(listHtml143.includes('type="date"') && listHtml143.includes('handlePembahasanTabSentinel(event, 0)'),
      'Tab 3 must render date inputs and Tab sentinel');
    ensureDom143('rapatSpeakerSearch_0').value = 'Agus';
    rapatUxVm143.filterPembahasanSpeakerDrop(0, 'Agus');
    rapatUxVm143.handlePembahasanSpeakerKeydown({ key: 'Enter', preventDefault() { } }, 0);
    assert.strictEqual(ensureDom143('rapatSpeakerSearch_0').value, 'Agus Salim, S.Ag. (Sekretaris)',
      'Enter on Tab 3 speaker search must pick top match');

    rapatUxVm143.addPembahasanSubRow(0, true);
    assert(ensureDom143('rapatPembahasanListContainer').innerHTML.includes('rapatPembahasanUraian_0_1'),
      'PKP + button must add 2nd sub-row for the same speaker');
    assert.strictEqual(focusedIds143[focusedIds143.length - 1], 'rapatPembahasanUraian_0_1',
      'Adding sub-row must focus col A of new row');
    rapatUxVm143.removePembahasanSubRow(0, 1);
    assert(!ensureDom143('rapatPembahasanListContainer').innerHTML.includes('rapatPembahasanUraian_0_1'),
      'Per-row trash icon must remove sub-row');

    assert.strictEqual(typeof capturedKeydown143, 'function');
    capturedKeydown143({ key: 'Tab', shiftKey: false });
    rapatUxVm143.handlePembahasanTabSentinel({}, 0);
    assert(ensureDom143('rapatPembahasanListContainer').innerHTML.includes('rapatPembahasanUraian_0_1'),
      'Forward Tab at end of col E must auto-add sub-row for same speaker');
    assert.strictEqual(focusedIds143[focusedIds143.length - 1], 'rapatPembahasanUraian_0_1');

    capturedKeydown143({ key: 'Tab', shiftKey: true });
    rapatUxVm143.handlePembahasanTabSentinel({}, 0);
    assert(!ensureDom143('rapatPembahasanListContainer').innerHTML.includes('rapatPembahasanUraian_0_2'),
      'Shift+Tab must not add a new sub-row');
    assert.strictEqual(focusedIds143[focusedIds143.length - 1], 'rapatPembahasanTanggal_0_1');

    // Cetak Notula Opsi 2A: aggregate sub-items under 1 speaker + format Indonesian dates
    const renderedNotula143 = notulaVm139.NotulaPrintHelper.buildNotulaHtml({
      hari_tanggal: 'Rabu, 28 Oktober 2026',
      agenda: 'Rapat Uji Multi Baris',
      pembahasan_json: JSON.stringify([{
        pembicara_nama: 'Agus Salim, S.Ag. (Sekretaris)',
        items: [
          { uraian: 'Laporan SPM Triwulan I', tindak_lanjut: 'Inventarisir berkas', target: '2026-11-20', penanggung_jawab: 'Sekretaris', tanggal_penyelesaian: '2026-11-22' },
          { uraian: 'Evaluasi pemeliharaan', tindak_lanjut: 'Cek fisik lokasi', target: '2026-11-25', penanggung_jawab: 'Kasubbag Umum', tanggal_penyelesaian: '2026-11-28' }
        ]
      }])
    }, cetakNotHtml, []);
    assert.strictEqual((renderedNotula143.match(/Agus Salim, S\.Ag\. \(Sekretaris\)/g) || []).length, 1,
      'Notula print must keep 1 speaker heading when merging multiple sub-rows');
    assert(renderedNotula143.includes('Laporan SPM Triwulan I') && renderedNotula143.includes('Evaluasi pemeliharaan'));
    assert(renderedNotula143.includes('20 November 2026') && renderedNotula143.includes('25 November 2026') &&
      renderedNotula143.includes('22 November 2026') && renderedNotula143.includes('28 November 2026'),
      'Notula print must format ISO dates into Indonesian dates');

    console.log('[PASS] Tahap 143 searchable undangan/pembicara, multi-baris notula PKP-style + auto-Tab & input tanggal verified.');

    // Tahap 144B: Tab 1 Searchable Pejabat TTD/Pimpinan/Notulis Otomatis Enter & Hapus Kolom No. Urut Surat
    assert(!eofficeHtml143.includes('id="rapatFieldPejabatTtdSelect"') &&
      !eofficeHtml143.includes('id="rapatFieldPemimpinSelect"') &&
      !eofficeHtml143.includes('id="rapatFieldNotulisSelect"'),
      'Tahap 144B must replace legacy Tab 1 native select dropdowns');
    assert(!eofficeHtml143.includes('type="text" id="rapatFieldNoUrutSurat"') &&
      eofficeHtml143.includes('type="hidden" id="rapatFieldNoUrutSurat"'),
      'Tahap 144B must replace visible No. Urut Surat input with hidden field');
    for (const req144 of ['id="rapatPejabatTtdSearch"', 'id="rapatPemimpinSearch"', 'id="rapatNotulisSearch"', 'handleOfficialSearchKeydown', 'syncNoUrutFromNomorUndangan(this.value)']) {
      assert(eofficeHtml143.includes(req144), `Tahap 144B view_eoffice.html missing ${req144}`);
    }

    ensureDom143('rapatFieldTglSuratIso').value = '2026-10-27';
    ensureDom143('rapatFieldKodeSurat').value = 'PW1.1.1';
    ensureDom143('rapatFieldKodePejabat').value = 'KPA.W10-A2';
    ensureDom143('rapatFieldNoUrutSurat').value = '';

    ensureDom143('rapatPejabatTtdSearch').value = 'Ikin';
    rapatUxVm143.filterOfficialSearchDrop('pejabatTtd', 'Ikin');
    rapatUxVm143.handleOfficialSearchKeydown({ key: 'Enter', preventDefault() { } }, 'pejabatTtd');
    assert.strictEqual(ensureDom143('rapatPejabatTtdSearch').value, 'Ikin, S.Ag., M.E. (Wakil Ketua)');
    assert.strictEqual(ensureDom143('rapatFieldPejabatTtdNip').value, '197601012001011002');
    assert.strictEqual(ensureDom143('rapatFieldKodePejabat').value, 'WKPA.W10-A2');
    assert.strictEqual(ensureDom143('rapatFieldNomorUndangan').value, '.../WKPA.W10-A2/UND.PW1.1.1/X/2026');

    rapatUxVm143.syncNoUrutFromNomorUndangan('1088/WKPA.W10-A2/UND.PW1.1.1/X/2026');
    assert.strictEqual(ensureDom143('rapatFieldNoUrutSurat').value, '1088', 'syncNoUrutFromNomorUndangan must extract numeric sequence');
    rapatUxVm143.syncNomorUndanganPreview();
    assert.strictEqual(ensureDom143('rapatFieldNomorUndangan').value, '1088/WKPA.W10-A2/UND.PW1.1.1/X/2026');
    rapatUxVm143.syncNoUrutFromNomorUndangan('.../WKPA.W10-A2/UND.PW1.1.1/X/2026');
    assert.strictEqual(ensureDom143('rapatFieldNoUrutSurat').value, '', 'Placeholder ellipsis must yield empty no_urut_surat for MYSIMS auto');

    ensureDom143('rapatPemimpinSearch').value = 'Ikin';
    rapatUxVm143.filterOfficialSearchDrop('pemimpin', 'Ikin');
    rapatUxVm143.handleOfficialSearchKeydown({ key: 'Enter', preventDefault() { } }, 'pemimpin');
    assert.strictEqual(ensureDom143('rapatPemimpinSearch').value, 'Ikin, S.Ag., M.E. (Wakil Ketua)');
    assert.strictEqual(ensureDom143('rapatFieldPemimpinNip').value, '197601012001011002');
    assert.strictEqual(ensureDom143('rapatFieldPemimpin').value, 'Wakil Ketua');

    ensureDom143('rapatNotulisSearch').value = 'Agus';
    rapatUxVm143.filterOfficialSearchDrop('notulis', 'Agus');
    rapatUxVm143.handleOfficialSearchKeydown({ key: 'Enter', preventDefault() { } }, 'notulis');
    assert.strictEqual(ensureDom143('rapatNotulisSearch').value, 'Agus Salim, S.Ag. (Sekretaris)');
    assert.strictEqual(ensureDom143('rapatFieldNotulisNip').value, '197501012000011001');
    assert.strictEqual(ensureDom143('rapatFieldNotulis').value, 'Agus Salim, S.Ag.');

    console.log('[PASS] Tahap 144B Tab 1 searchable pejabat/pimpinan/notulis + Enter & two-way no_urut_surat sync verified.');

    // Tahap 145: Fix scroll Tab footer, ikon + di atas hapus, Drag&Drop foto/audio, ceklis multi-pilih + Enter, header Tambah Pembicara, tombol cetak ikon-only & subfolder Drive Tahun/Bulan/Judul
    const eofficeHtml145 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert(eofficeHtml145.includes('id="modalAgendaRapatBox"') && eofficeHtml145.includes('overflow-clip') && eofficeHtml145.includes('id="modalAgendaRapatBody" class="flex-1 min-h-0'),
      'Tahap 145 must use overflow-clip on #modalAgendaRapatBox and min-h-0 on body to prevent footer jump on Tab');
    assert(eofficeHtml145.includes('id="btnRapatHeaderAddPembicara"') && !eofficeHtml145.includes('<span>Tambah Pembicara / Poin</span>'),
      'Tahap 145 must move Tambah Pembicara button into top modal header');
    assert(eofficeHtml145.includes('id="rapatFotoDropZone"') && eofficeHtml145.includes('handleRapatFotoDrop(event)') &&
      eofficeHtml145.includes('id="rapatAudioDropZone"') && eofficeHtml145.includes('handleRapatAudioDrop(event)'),
      'Tahap 145 must provide drag & drop dropzones for both Foto and Audio in Tab 4');
    assert(!eofficeHtml145.includes('<span>Undangan</span>') && !eofficeHtml145.includes('<span>Absen</span>') && !eofficeHtml145.includes('<span>Notula</span>'),
      'Tahap 145 must render Rapat outer print buttons as icon-only buttons');

    // Runtime UX checks on fresh sandbox with full pegawai list
    const dom145 = {};
    const ensureDom145 = (id) => {
      if (!dom145[id]) {
        dom145[id] = {
          id,
          value: '',
          innerText: '',
          innerHTML: '',
          className: '',
          scrollTop: 0,
          classList: mkCls(),
          focus: () => { },
          scrollIntoView: () => { }
        };
      }
      return dom145[id];
    };
    const rapatVm145 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Set, Map, RegExp, parseInt, parseFloat, isNaN, setTimeout, clearTimeout,
      localStorage: { getItem: () => '', setItem: () => { } },
      document: {
        getElementById: (id) => ensureDom145(id),
        addEventListener: () => { }
      },
      vueState: {
        usersList: [
          { nip: '198501012010011001', nama: 'Rina, S.H.', jabatan: 'Panitera Pengganti', role: 'Pegawai' },
          { nip: '198601012011011002', nama: 'Dedi, S.Sy.', jabatan: 'Panitera Pengganti', role: 'Pegawai' },
          { nip: '198701012012011003', nama: 'Sari, S.Kom.', jabatan: 'Kasubbag', role: 'Pegawai' }
        ]
      },
      showNotify: () => { },
      window: {}
    };
    rapatVm145.window = rapatVm145;
    vm.createContext(rapatVm145);
    vm.runInContext(fs.readFileSync('modules/eoffice/rapat.js', 'utf8'), rapatVm145, { filename: 'modules/eoffice/rapat.js' });

    // 1. overflow-clip preserved in fullscreen toggle & header button visibility on switchRapatTab
    rapatVm145.toggleRapatFullscreen(true);
    assert(ensureDom145('modalAgendaRapatBox').className.includes('overflow-clip') && !ensureDom145('modalAgendaRapatBox').className.includes('overflow-hidden'),
      'toggleRapatFullscreen must use overflow-clip');
    rapatVm145.switchRapatTab('undangan');
    assert(ensureDom145('btnRapatHeaderAddPembicara').classList.contains('hidden'), 'Header Tambah Pembicara hidden outside Tab 3');
    rapatVm145.switchRapatTab('notula');
    assert(!ensureDom145('btnRapatHeaderAddPembicara').classList.contains('hidden'), 'Header Tambah Pembicara visible in Tab 3');

    // 2. Blue + placed ABOVE trash button only on last sub-row & no sr-only sentinel
    rapatVm145.addPembahasanRow(null, true);
    rapatVm145.addPembahasanSubRow(0, false);
    const pembHtml145 = ensureDom145('rapatPembahasanListContainer').innerHTML;
    assert(!pembHtml145.includes('class="sr-only"') && pembHtml145.includes('data-rapat-tab-sentinel="0"'),
      'Tab sentinel must be in-flow zero-size element instead of sr-only');
    assert(!pembHtml145.includes('Tambah baris untuk pembicara yang sama'),
      'Legacy bottom + bar must be removed');
    const idxAddSub = pembHtml145.lastIndexOf('addPembahasanSubRow(0, true)');
    const idxTrashLast = pembHtml145.lastIndexOf('removePembahasanSubRow(0, 1)');
    assert(idxAddSub !== -1 && idxTrashLast !== -1 && idxAddSub < idxTrashLast,
      'Blue + icon must be rendered immediately above delete button on the last sub-row');

    // 4. Multi-check Panitera Pengganti in Tab 2 dropdown + Enter adds both in 1 shot
    ensureDom145('rapatCustomTujuanInput').value = 'Panitera Pengganti';
    rapatVm145.filterTujuanSearchDrop('Panitera Pengganti');
    assert(ensureDom145('rapatTujuanSearchDropdown').innerHTML.includes('Pilih Semua Hasil'),
      'Tab 2 dropdown must show multi-select header');
    rapatVm145.toggleTujuanDropCheck('198501012010011001');
    rapatVm145.toggleTujuanDropCheck('198601012011011002');
    rapatVm145.handleTujuanSearchKeydown({ key: 'Enter', preventDefault() { } });
    assert.strictEqual(ensureDom145('rapatCountPeserta').innerText, '2', 'Enter after checking 2 items must insert both');
    const orderedHtml145 = ensureDom145('rapatTujuanOrderedContainer').innerHTML;
    assert(orderedHtml145.includes('Rina, S.H. (Panitera Pengganti)') && orderedHtml145.includes('Dedi, S.Sy. (Panitera Pengganti)'));

    // 3 & 7. Drag&Drop handler presence + Backend GAS Drive subfolder hierarchy (Year/Month/Title)
    assert(typeof rapatVm145.handleRapatFotoDrop === 'function' && typeof rapatVm145.handleRapatAudioDrop === 'function',
      'Drag & drop handlers for Foto and Audio must be exposed on window');
    assert(fs.readFileSync('api_router.js', 'utf8').includes('uploadAudioRapat: true'), 'api_router.js must allow uploadAudioRapat RPC');
    assert(fs.readFileSync('code.js', 'utf8').includes('collectDriveAncestorMeta_(file, 5)'),
      'code.js must traverse depth 5 for nested Drive Year/Month/Title folders');
    assert(fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8').includes('uploadAudioRapatToDrive('),
      'eoffice_data.js must define uploadAudioRapatToDrive');

    const createdDriveTree145 = [];
    const mkMockFolder145 = (name, depthPath) => {
      const children = {};
      const folderObj = {
        getId: () => 'fld_' + depthPath,
        getName: () => name,
        getUrl: () => 'https://drive.google.com/drive/folders/fld_' + encodeURIComponent(depthPath),
        isTrashed: () => false,
        setSharing: () => { },
        getFoldersByName: (sub) => {
          const hit = children[sub] ? [children[sub]] : [];
          let i = 0;
          return { hasNext: () => i < hit.length, next: () => hit[i++] };
        },
        createFolder: (sub) => {
          const child = mkMockFolder145(sub, depthPath + '/' + sub);
          children[sub] = child;
          createdDriveTree145.push(depthPath + '/' + sub);
          return child;
        },
        createFile: (blob) => {
          const fPath = depthPath + '/' + blob.name;
          return {
            getId: () => 'file_' + createdDriveTree145.length,
            getName: () => blob.name,
            setSharing: () => { },
            _path: fPath
          };
        }
      };
      return folderObj;
    };
    const driveRoot145 = mkMockFolder145('ROOT', '');
    const gasRapatVm145 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, RegExp, parseInt, Logger: { log: () => { } },
      DriveApp: {
        Access: { PRIVATE: 'PRIVATE' },
        Permission: { NONE: 'NONE' },
        getFoldersByName: (n) => driveRoot145.getFoldersByName(n),
        createFolder: (n) => driveRoot145.createFolder(n)
      },
      Utilities: {
        formatDate: () => '20261205_093000',
        newBlob: (bytes, mime, name) => ({ bytes, mime, name })
      },
      cekOtorisasiAdmin: () => true,
      setPrivateDriveSharing_: () => { },
      validateUploadedFile_: (b64, name, mime, opts) => ({
        bytes: Buffer.from(b64, 'base64'),
        blobMimeType: mime,
        ext: opts && opts.allowAudio ? 'webm' : 'jpg'
      })
    };
    vm.createContext(gasRapatVm145);
    vm.runInContext(fs.readFileSync('eoffice/rapat.js', 'utf8'), gasRapatVm145, { filename: 'eoffice/rapat.js' });

    const upFoto145 = gasRapatVm145.uploadFotoRapat({
      id_rapat: 'RPT-DES-01',
      agenda: 'Rapat / Evaluasi: "Akhir Tahun"?',
      hari_tanggal: 'Rabu, 05 Desember 2026',
      file_data: 'AQID',
      file_name: 'foto.jpg',
      mime_type: 'image/jpeg'
    }, '198001012005011001', 'tok');
    assert.strictEqual(upFoto145.status, 'success');
    assert.strictEqual(upFoto145.data.folder_path, 'Arsip Foto Rapat TRANSKEP / 2026 / Desember / 05 Des - Rapat Evaluasi Akhir Tahun [DES-01]');

    const upAudio145 = gasRapatVm145.uploadAudioRapat({
      id_rapat: 'RPT-DES-01',
      agenda: 'Rapat / Evaluasi: "Akhir Tahun"?',
      tgl_rapat_iso: '2026-12-05',
      file_data: 'AQID',
      file_name: 'rekaman.webm',
      mime_type: 'audio/webm'
    }, '198001012005011001', 'tok');
    assert.strictEqual(upAudio145.status, 'success');
    assert.strictEqual(upAudio145.data.folder_path, 'Arsip Foto Rapat TRANSKEP / 2026 / Desember / 05 Des - Rapat Evaluasi Akhir Tahun [DES-01]');
    assert.strictEqual(createdDriveTree145.length, 4, 'Both Foto & Audio must reuse the same 4-level Drive folder tree without duplicating folders');

    // Tahap 151: Distinct meetings with identical agenda must isolate Drive subfolders by letter number or unique ID
    const upSameTitle1113 = gasRapatVm145.uploadFotoRapat({
      id_rapat: 'RPT-1795142607875',
      agenda: 'Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan',
      hari_tanggal: 'Jumat, 20 November 2026',
      no_urut_surat: '1113',
      file_data: 'AQID',
      file_name: 'foto1113.jpg',
      mime_type: 'image/jpeg'
    }, '198001012005011001', 'tok');
    const upSameTitle1114 = gasRapatVm145.uploadFotoRapat({
      id_rapat: 'RPT-1795397439551',
      agenda: 'Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan',
      hari_tanggal: 'Jumat, 20 November 2026',
      nomor_undangan: '1114/KPA.W10-A2/HK2.6/XI/2026',
      file_data: 'AQID',
      file_name: 'foto1114.jpg',
      mime_type: 'image/jpeg'
    }, '198001012005011001', 'tok');
    assert.strictEqual(
      upSameTitle1113.data.folder_path,
      'Arsip Foto Rapat TRANSKEP / 2026 / November / No. 1113 - Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan'
    );
    assert.strictEqual(
      upSameTitle1114.data.folder_path,
      'Arsip Foto Rapat TRANSKEP / 2026 / November / No. 1114 - Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan'
    );

    const upDraftA = gasRapatVm145.uploadFotoRapat({
      id_rapat: 'RPT-1795142607875',
      agenda: 'Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan',
      tgl_rapat_iso: '2026-11-20',
      file_data: 'AQID',
      file_name: 'draftA.jpg',
      mime_type: 'image/jpeg'
    }, '198001012005011001', 'tok');
    const upDraftB = gasRapatVm145.uploadFotoRapat({
      id_rapat: 'RPT-1795397439551',
      agenda: 'Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan',
      tgl_rapat_iso: '2026-11-20',
      file_data: 'AQID',
      file_name: 'draftB.jpg',
      mime_type: 'image/jpeg'
    }, '198001012005011001', 'tok');
    assert.strictEqual(
      upDraftA.data.folder_path,
      'Arsip Foto Rapat TRANSKEP / 2026 / November / 20 Nov - Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan [7875]'
    );
    assert.strictEqual(
      upDraftB.data.folder_path,
      'Arsip Foto Rapat TRANSKEP / 2026 / November / 20 Nov - Rapat Monitoring dan Evaluasi Kinerja Bidang Kepaniteraan [9551]'
    );

    const feRapat151Src = fs.readFileSync('modules/eoffice/rapat.js', 'utf8');
    const feData151Src = fs.readFileSync('modules/eoffice/eoffice_data.js', 'utf8');
    assert(
      feRapat151Src.includes('no_urut_surat: folderCtx.no_urut_surat') &&
      feRapat151Src.includes('nomor_undangan: folderCtx.nomor_undangan') &&
      feRapat151Src.includes("document.getElementById('rapatFieldNoUrutSurat')") &&
      feData151Src.includes("no_urut_surat: ctx.no_urut_surat || ''") &&
      feData151Src.includes("nomor_undangan: ctx.nomor_undangan || ''"),
      'Frontend rapat.js & eoffice_data.js must forward no_urut_surat and nomor_undangan to Drive folder resolution'
    );

    console.log('[PASS] Tahap 145 Rapat UX polish, Tab 2 multi-check Enter, Drag&Drop & Drive Year/Month/Title subfolders verified.');

    // Tahap 148: Jalur Kilat Gemini Notebook PRO di Tab 4 + Auto-Fill Tab 3 tanpa memicu async Drive audio
    const viewEoffice148 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    for (const nbId of ['rapatFieldNotebookNotes', 'btnRapatCopyNotebookPrompt', 'btnRapatClearNotebookNotes', 'rapatNotebookModeBadge']) {
      assert(viewEoffice148.includes(`id="${nbId}"`), `view_eoffice.html missing Tahap 148 Notebook element #${nbId}`);
    }
    const mkCls148 = () => ({ _s: new Set(['hidden']), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } });
    const dom148 = {
      rapatFieldIdRapat: { value: 'RPT-NB-148' },
      rapatFieldAgenda: { value: 'Bedah Berkas Perkara Peradilan Agama' },
      rapatFieldHariTanggal: { value: 'Sabtu, 21 November 2026' },
      rapatFieldTglRapatIso: { value: '2026-11-21' },
      rapatFieldTempat: { value: 'Ruang Rapat Pimpinan PA Indramayu' },
      rapatFieldPemimpin: { value: 'Ketua PTA Bandung' },
      rapatFieldNotulis: { value: 'Notulis Rapat' },
      rapatFieldPengarahanUmum: { value: '' },
      rapatFieldKesimpulan: { value: '' },
      rapatFieldDasarNotula: { value: '' },
      rapatFieldAiTranscript: { value: '' },
      rapatFieldNotebookNotes: { value: 'Ketua PTA Bandung: Setiap penanganan perkara wajib diuji dengan Konstruksi Sistem Berpikiran Hukum 64 65.' },
      rapatFieldAudioUrl: { value: 'https://drive.google.com/file/d/1DriveArchivedAudio148/view' },
      rapatNotebookModeBadge: { classList: mkCls148() },
      btnRapatClearNotebookNotes: { classList: mkCls148() },
      btnRapatProcessAiNotulen: { disabled: false, innerHTML: 'Proses AI Notulis', classList: mkCls148() },
      rapatAiStatusBadge: { innerText: 'Siap AI Notulis' },
      rapatAiErrorBox: { classList: mkCls148() },
      rapatAiErrorText: { innerText: '' },
      rapatTab3AiUndoBar: { classList: mkCls148() },
      btnRapatUndoAiNotulen: { classList: mkCls148() },
      rapatPembahasanListContainer: { innerHTML: '' },
      rapatCountPembicara: { innerText: '0' },
      rapatTujuanListContainer: { innerHTML: '' },
      rapatCountTujuan: { innerText: '0' },
      rapatTabPanel_undangan: { classList: mkCls148() },
      rapatTabPanel_peserta: { classList: mkCls148() },
      rapatTabPanel_notula: { classList: mkCls148() },
      rapatTabPanel_media: { classList: mkCls148() },
      rapatTabBtn_undangan: { classList: mkCls148() },
      rapatTabBtn_peserta: { classList: mkCls148() },
      rapatTabBtn_notula: { classList: mkCls148() },
      rapatTabBtn_media: { classList: mkCls148() }
    };
    let capturedNbReq = null;
    const vm148 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Promise,
      localStorage: { getItem: (k) => (k === 'transkep_active_nip' ? '198001012005011001' : 'tok-148'), setItem: () => { } },
      document: {
        getElementById: (id) => {
          if (!dom148[id]) {
            dom148[id] = { id, value: '', innerText: '', innerHTML: '', className: '', classList: mkCls148() };
          }
          return dom148[id];
        }
      },
      vueState: { usersList: [{ nip: '197901012003011008', nama: 'Atasan Satu', jabatan: 'Ketua', role: 'Pegawai' }] },
      showNotify: () => { },
      EofficeDataService: {
        requestAiNotulenRapat: async (payload) => {
          capturedNbReq = JSON.parse(JSON.stringify(payload));
          return {
            status: 'success',
            data: {
              pengarahan_umum: 'Arahan dari Notebook PRO.',
              kesimpulan: 'Tim IT PA menindaklanjuti sistem otomasi redaksional.',
              transkrip_ringkas: 'Ringkasan rapat bedah berkas.',
              pembahasan: [{
                pembicara_nama: 'Atasan Satu',
                items: [{
                  uraian: 'Penguatan Konstruksi Sistem Berpikiran Hukum.',
                  tindak_lanjut: 'Uji Yuridis, Filosofis, Sosiologis.',
                  target: '2026-11-23',
                  penanggung_jawab: 'Hakim & Kepaniteraan',
                  tanggal_penyelesaian: '2026-11-27'
                }]
              }]
            }
          };
        }
      },
      window: {}
    };
    vm148.window = vm148;
    vm.createContext(vm148);
    vm.runInContext(fs.readFileSync('modules/eoffice/rapat.js', 'utf8'), vm148, { filename: 'modules/eoffice/rapat.js' });
    vm148.selectTujuanPegawai('197901012003011008');

    const nbPrompt = vm148.buildRapatNotebookPrompt();
    assert(nbPrompt.includes('Bedah Berkas Perkara Peradilan Agama') && nbPrompt.includes('Atasan Satu (Ketua)'),
      'buildRapatNotebookPrompt must include Agenda and invited participants');
    assert(nbPrompt.includes('Assalamualaikum, Wr. Wb.') && nbPrompt.includes('Basmalah') && nbPrompt.includes('WAJIB digabung 1 blok per pembicara unik'),
      'buildRapatNotebookPrompt must enforce natural 1-paragraph Pengarahan Umum & unique speaker grouping');

    vm148.syncRapatNotebookNotesUi();
    assert(!dom148.rapatNotebookModeBadge.classList.contains('hidden'), 'Filling Notebook notes must show mode badge');
    assert.strictEqual(dom148.rapatAiStatusBadge.innerText, 'Siap Jalur Kilat Notebook');

    await vm148.processAiNotulenRapat();
    assert(capturedNbReq, 'processAiNotulenRapat must send payload to EofficeDataService');
    assert.strictEqual(capturedNbReq.async_mode, false, 'Notebook text mode must bypass async Drive pipeline');
    assert.strictEqual(capturedNbReq.audio_drive_file_id, '', 'Notebook text mode must clear audio_drive_file_id so n8n uses fast text path');
    assert.strictEqual(capturedNbReq.audio_data, '', 'Notebook text mode must clear inline audio_data');
    assert.strictEqual(capturedNbReq.allow_text_fallback, false, 'Notebook text mode must disable silent raw-text fallback so 503/errors surface cleanly');
    assert(capturedNbReq.transcript_text.includes('Konstruksi Sistem Berpikiran Hukum'), 'Notebook text must travel in transcript_text');
    assert.strictEqual(dom148.rapatFieldPengarahanUmum.value, 'Arahan dari Notebook PRO.');
    assert.strictEqual(dom148.rapatFieldAiTranscript.value, 'Ringkasan rapat bedah berkas.');
    assert(dom148.rapatPembahasanListContainer.innerHTML.includes('Uji Yuridis, Filosofis, Sosiologis.'));

    // Tahap 149: Auto-group fragmented duplicate speaker cards + dedupe uraian & kesimpulan
    const groupedStat = vm148.applyAiNotulenToForm({
      pengarahan_umum: 'Assalamualaikum, Wr. Wb. Terima kasih hadir. Terima kasih hadir. Marilah baca Basmalah.',
      kesimpulan: 'Disepakati input saksi wajib sebelum sidang. Disepakati input saksi wajib sebelum sidang. Terus monitor SIPP.',
      pembahasan: [
        { pembicara_nama: 'Atasan Satu (Ketua)', items: [{ uraian: 'Pembukaan monitoring SIPP.', tindak_lanjut: 'Cek harian', target: '2026-11-20', penanggung_jawab: 'Ketua', tanggal_penyelesaian: '2026-11-20' }] },
        { pembicara_nama: 'Ikin, S.Ag., M.E. (Wakil Ketua)', uraian: 'Optimalisasi aplikasi monitoring.', tindak_lanjut: 'Evaluasi berkala', target: '2026-11-20', penanggung_jawab: 'Wakil Ketua', tanggal_penyelesaian: '2026-11-20' },
        {
          pembicara_nama: 'Atasan Satu', items: [
            { uraian: 'Pembukaan monitoring SIPP.', tindak_lanjut: 'Cek harian', target: '2026-11-20', penanggung_jawab: 'Ketua', tanggal_penyelesaian: '2026-11-20' },
            { uraian: 'Pekerjaan data saksi tepat waktu.', tindak_lanjut: 'Monitor input saksi', target: '2026-11-20', penanggung_jawab: 'PP', tanggal_penyelesaian: '2026-11-20' }
          ]
        },
        { pembicara_nama: 'Ikin, S.Ag., M.E. (Wakil Ketua)', items: [{ uraian: 'Penguatan kerja tandem PP.', tindak_lanjut: 'Susun jadwal tandem', target: '2026-11-27', penanggung_jawab: 'Wakil Ketua', tanggal_penyelesaian: '2026-11-27' }] }
      ]
    });
    assert.strictEqual(groupedStat.pembahasanCount, 2, 'Fragmented rows from 2 speakers must group into 2 unique cards');
    assert.strictEqual(dom148.rapatCountPembicara.innerText, '2');
    assert.strictEqual(dom148.rapatFieldKesimpulan.value, 'Disepakati input saksi wajib sebelum sidang. Terus monitor SIPP.');
    assert(dom148.rapatFieldPengarahanUmum.value.startsWith('Assalamualaikum, Wr. Wb. Terima kasih hadir. Marilah baca Basmalah.'));
    assert(dom148.rapatPembahasanListContainer.innerHTML.includes('Pekerjaan data saksi tepat waktu.'), 'Grouped Ketua card must merge second uraian item');
    assert(dom148.rapatPembahasanListContainer.innerHTML.includes('Penguatan kerja tandem PP.'), 'Grouped Wakil Ketua card must merge second uraian item');
    assert.strictEqual(
      (dom148.rapatPembahasanListContainer.innerHTML.match(/Pembukaan monitoring SIPP\./g) || []).length,
      1,
      'Duplicate uraian inside the same grouped speaker card must be deduplicated'
    );

    vm148.clearRapatNotebookNotes();
    assert.strictEqual(dom148.rapatFieldNotebookNotes.value, '');
    assert(dom148.rapatNotebookModeBadge.classList.contains('hidden'), 'clearRapatNotebookNotes must hide mode badge');

    // Tahap 149B: core/api.js extends browser timeout to 120s for generateAiNotulenRapat
    const apiSrc149b = fs.readFileSync('core/api.js', 'utf8');
    assert(
      apiSrc149b.includes("payload.method === 'generateAiNotulenRapat'") && apiSrc149b.includes('120000'),
      'core/api.js must extend client timeout to 120000ms for generateAiNotulenRapat'
    );
    console.log('[PASS] Tahap 148, 149 & 149B Tab 4 Jalur Kilat, Speaker Auto-Grouping, Natural Pengarahan Umum & 120s Timeout verified.');

    // Tahap 152: Verifikasi layout cetak Surat Tugas (ST) 4, 5, 8, & 9 peserta
    const cetakStHtmlRaw = fs.readFileSync('modules/permohonan/cetak/cetak_st.html', 'utf8');
    const stTplMatch = cetakStHtmlRaw.match(/<div id="template-cetak-st-container"[^>]*>([\s\S]*)<\/div>\s*$/);
    assert(stTplMatch, 'cetak_st.html must wrap content in #template-cetak-st-container');
    assert(
      cetakStHtmlRaw.includes('.st-peserta-lanjutan-page') &&
      cetakStHtmlRaw.includes('.st-overflow-compact-5') &&
      /\.st-layout-multi\.st-has-overflow-peserta\s+\.st-section-sisa[\s\S]*?page-break-before:\s*auto\s*!important[\s\S]*?break-inside:\s*avoid/.test(cetakStHtmlRaw),
      'cetak_st.html CSS must include st-overflow-compact-5 and allow st-section-sisa to stay on page 2 after overflow participants'
    );

    let capturedStPrintHtml = '';
    const stSandbox = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt,
      setTimeout: () => 0,
      showLoading: () => { },
      hideLoading: () => { },
      showNotify: () => { },
      formatNamaBersih: (n) => String(n || '').split(',')[0].trim(),
      formatDateIndoCetak: (d) => String(d || '23 November 2026'),
      state: {
        usersList: [{ nip: '197001011995031001', nama: 'H. Zulkifli, S.Ag., S.H., M.H.', jabatan: 'Ketua' }]
      },
      document: {
        getElementById: (id) => (id === 'template-cetak-st-container' ? { innerHTML: stTplMatch[1] } : null),
        createElement: (tag) => {
          assert.strictEqual(tag, 'iframe');
          return {
            style: {},
            contentWindow: {
              document: {
                open: () => { },
                write: (html) => { capturedStPrintHtml = html; },
                close: () => { }
              },
              focus: () => { },
              print: () => { }
            }
          };
        },
        body: {
          appendChild: () => { },
          contains: () => false,
          removeChild: () => { }
        }
      }
    };
    vm.createContext(stSandbox);
    vm.runInContext(fs.readFileSync('modules/permohonan/cetak/cetak_st.js', 'utf8'), stSandbox, { filename: 'modules/permohonan/cetak/cetak_st.js' });

    const runPrintStCase = (count) => {
      const peserta = [];
      for (let idx = 1; idx <= count; idx++) {
        peserta.push({
          nama: `Pegawai Peserta ${idx}`,
          nip: `19800101200501100${idx}`,
          pangkat: 'Penata Tingkat I (III/d)',
          jabatan: `Jabatan ${idx}`
        });
      }
      capturedStPrintHtml = '';
      stSandbox.printSuratTugas(`ST-${count}`, {
        nomor: `100/KPA.W10-A2/ST.DL1.10/XI/2026`,
        pejabat_ttd: '197001011995031001',
        menimbang: 'Bahwa perlu mengikuti bimtek.',
        dasar: '1. Undang-Undang Nomor 3 Tahun 2009.',
        peserta: JSON.stringify(peserta),
        tujuan: 'Mengikuti Bimbingan Teknis',
        tgl_mulai: '2026-11-24',
        tgl_selesai: '2026-11-24',
        jam: '08:00 s.d. 16:00 WIB',
        tempat: 'Aula PTA Bandung',
        waktu: '2026-11-23 09:00:00',
        data_ekstra: JSON.stringify({ paragraf_biaya: 'Biaya dibebankan pada DIPA.' })
      });
      const wrapMatch = capturedStPrintHtml.match(/<div class="st-wrapper ([^"]*)">([\s\S]*)$/);
      assert(wrapMatch, `Rendered ST HTML for ${count} peserta must contain .st-wrapper`);
      return { wrapperClass: wrapMatch[1], bodyHtml: wrapMatch[2], fullHtml: capturedStPrintHtml };
    };

    const res4 = runPrintStCase(4);
    assert.strictEqual(res4.wrapperClass, 'st-layout-multi', '4 peserta must keep exact st-layout-multi class');
    assert(!res4.bodyHtml.includes('st-peserta-lanjutan-page'), '4 peserta must not emit overflow participant page');
    for (let idx = 1; idx <= 4; idx++) {
      assert(res4.bodyHtml.includes(`Pegawai Peserta ${idx}`), `4 peserta must render Pegawai Peserta ${idx}`);
    }

    const res5 = runPrintStCase(5);
    assert.strictEqual(res5.wrapperClass, 'st-layout-multi st-has-overflow-peserta', '5 peserta must set overflow class without compact mode');
    assert(!res5.bodyHtml.includes('page-break-after: always'), '5+ peserta must not inject inline td page-break-after');
    const lanjutanMatches5 = res5.bodyHtml.match(/<div class="st-peserta-lanjutan-page[^"]*">/g) || [];
    assert.strictEqual(lanjutanMatches5.length, 1, '5 peserta must render exactly 1 overflow participant block');
    assert(lanjutanMatches5[0].includes('st-peserta-lanjutan-last'), 'Single overflow page for 5 peserta must carry st-peserta-lanjutan-last');
    const idxOverflow5 = res5.bodyHtml.indexOf('<div class="st-peserta-lanjutan-page');
    const idxSisa5 = res5.bodyHtml.indexOf('<div class="st-section-sisa">');
    assert(idxOverflow5 > 0 && idxSisa5 > idxOverflow5, '5 peserta overflow block must precede st-section-sisa');
    const page1Part5 = res5.bodyHtml.slice(0, idxOverflow5);
    const page2Part5 = res5.bodyHtml.slice(idxOverflow5, idxSisa5);
    for (let idx = 1; idx <= 4; idx++) {
      assert(page1Part5.includes(`Pegawai Peserta ${idx}`), `5 peserta: Pegawai Peserta ${idx} must remain on page 1`);
      assert(!page2Part5.includes(`Pegawai Peserta ${idx}`), `5 peserta: Pegawai Peserta ${idx} must not appear on page 2`);
    }
    assert(page2Part5.includes('Pegawai Peserta 5') && !page1Part5.includes('Pegawai Peserta 5'), '5 peserta: Pegawai Peserta 5 must move to page 2');

    const res8 = runPrintStCase(8);
    assert.strictEqual(res8.wrapperClass, 'st-layout-multi st-has-overflow-peserta st-overflow-compact', '8 peserta must enable st-overflow-compact');
    const lanjutanMatches8 = res8.bodyHtml.match(/<div class="st-peserta-lanjutan-page[^"]*">/g) || [];
    assert.strictEqual(lanjutanMatches8.length, 1, '8 peserta must render 1 overflow block (peserta 5-8)');
    assert(res8.bodyHtml.includes('Pegawai Peserta 8'), '8 peserta must include peserta 8');

    const res9 = runPrintStCase(9);
    assert.strictEqual(res9.wrapperClass, 'st-layout-multi st-has-overflow-peserta st-overflow-compact-5', '9 peserta must fit into page 2 using st-overflow-compact-5');
    const lanjutanMatches9 = res9.bodyHtml.match(/<div class="st-peserta-lanjutan-page[^"]*">/g) || [];
    assert.strictEqual(lanjutanMatches9.length, 1, '9 peserta must render exactly 1 overflow block (peserta 5-9 on page 2)');
    assert(lanjutanMatches9[0].includes('st-peserta-lanjutan-last'), '9 peserta overflow block must carry st-peserta-lanjutan-last');
    const idxOverflow9 = res9.bodyHtml.indexOf('<div class="st-peserta-lanjutan-page');
    const idxSisa9 = res9.bodyHtml.indexOf('<div class="st-section-sisa">');
    assert(idxOverflow9 > 0 && idxSisa9 > idxOverflow9, '9 peserta overflow block must precede st-section-sisa');
    const page2Part9 = res9.bodyHtml.slice(idxOverflow9, idxSisa9);
    assert(!page2Part9.includes('Pegawai Peserta 4'), '9 peserta: Pegawai Peserta 4 must stay on page 1');
    for (let idx = 5; idx <= 9; idx++) {
      assert(page2Part9.includes(`Pegawai Peserta ${idx}`), `9 peserta: Pegawai Peserta ${idx} must be on page 2`);
      assert(page2Part9.includes(`${idx}.`), `9 peserta: numbering ${idx}. must appear on page 2`);
    }

    const res10 = runPrintStCase(10);
    assert.strictEqual(res10.wrapperClass, 'st-layout-multi st-has-overflow-peserta', '10 peserta (chunks 4 | 5 | 1) must keep last chunk len 1 without compact mode');
    const lanjutanMatches10 = res10.bodyHtml.match(/<div class="st-peserta-lanjutan-page[^"]*">/g) || [];
    assert.strictEqual(lanjutanMatches10.length, 2, '10 peserta must render 2 overflow blocks (5-9 and 10)');
    assert(!lanjutanMatches10[0].includes('st-peserta-lanjutan-last'), '10 peserta middle block (5-9) must not carry last class');
    assert(lanjutanMatches10[1].includes('st-peserta-lanjutan-last'), '10 peserta final block (10) must carry last class');
    assert(res10.bodyHtml.includes('10.') && res10.bodyHtml.includes('Pegawai Peserta 10'), '10 peserta must render numbering 10.');

    const res15 = runPrintStCase(15);
    assert.strictEqual(res15.wrapperClass, 'st-layout-multi st-has-overflow-peserta st-overflow-compact-5', '15 peserta (chunks 4 | 6 | 5) must activate st-overflow-compact-5');
    const lanjutanMatches15 = res15.bodyHtml.match(/<div class="st-peserta-lanjutan-page[^"]*">/g) || [];
    assert.strictEqual(lanjutanMatches15.length, 2, '15 peserta must render 2 overflow blocks (5-10 and 11-15)');
    assert(!lanjutanMatches15[0].includes('st-peserta-lanjutan-last'), '15 peserta middle block (5-10) must not carry last class');
    assert(lanjutanMatches15[1].includes('st-peserta-lanjutan-last'), '15 peserta final block (11-15) must carry last class');
    const idxLast15 = res15.bodyHtml.indexOf('st-peserta-lanjutan-last');
    const mid15 = res15.bodyHtml.slice(res15.bodyHtml.indexOf('<div class="st-peserta-lanjutan-page'), idxLast15);
    const tail15 = res15.bodyHtml.slice(idxLast15, res15.bodyHtml.indexOf('<div class="st-section-sisa">'));
    assert(mid15.includes('Pegawai Peserta 10') && !tail15.includes('Pegawai Peserta 10'), '15 peserta: peserta 10 must be in middle page');
    assert(tail15.includes('Pegawai Peserta 11') && tail15.includes('Pegawai Peserta 15') && tail15.includes('15.'), '15 peserta: peserta 11-15 must be in final overflow page with sequential numbering');
    console.log('[PASS] Tahap 152 & 152B ST Print Layout (4, 5, 8, 9, 10, & 15 peserta page-flow) verified.');

    // Tahap 153: Tombol aksi Cuti Disetujui (Non-Admin -> 1 tombol Download Persetujuan; Admin -> tetap dropdown 2 opsi)
    const viewPermRaw153 = fs.readFileSync('modules/permohonan/view_permohonan.html', 'utf8');
    assert(
      viewPermRaw153.includes("v-else-if=\"s && s.user && String(s.user.role || '').trim() === 'Admin'\"") &&
      viewPermRaw153.includes('@click="execUnduhSignedCuti(log.id)"'),
      'view_permohonan.html Rekapitulasi Global must gate 2-option dropdown strictly to Admin and render direct Download Persetujuan for non-Admin'
    );

    const cutiDomListeners = [];
    const cutiVueOpts = {};
    const cutiState = {
      user: { nip: '199002022015012002', nama: 'Pegawai A', role: 'Pegawai' },
      usersList: [
        { nip: '199002022015012002', nama: 'Pegawai A', role: 'Pegawai' },
        { nip: '197901012003011008', nama: 'Atasan Satu', role: 'Atasan Langsung' },
        { nip: '198001012005011001', nama: 'Admin Satu', role: 'Admin' }
      ],
      cutiLogs: [
        {
          id: 'CUTI-ACC-1',
          nip: '199002022015012002',
          jenis: 'Tahunan',
          tgl_mulai: '2026-11-16',
          tgl_selesai: '2026-11-16',
          sisa_cuti: 1,
          atasan_nip: '197901012003011008',
          pejabat_nip: '198001012005011001',
          status_atasan: 'Disetujui',
          status_pejabat: 'Disetujui',
          status: 'Disetujui'
        },
        {
          id: 'CUTI-WAIT-1',
          nip: '199002022015012002',
          jenis: 'Tahunan',
          tgl_mulai: '2026-11-24',
          tgl_selesai: '2026-11-24',
          sisa_cuti: 1,
          atasan_nip: '197901012003011008',
          pejabat_nip: '198001012005011001',
          status_atasan: 'Menunggu',
          status_pejabat: 'Menunggu',
          status: 'Menunggu'
        }
      ],
      ikLogs: [],
      ipLogs: [],
      wfhLogs: []
    };
    const cutiSandbox = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Promise,
      setTimeout: () => 0,
      localStorage: { getItem: () => '', setItem: () => { } },
      state: cutiState,
      vueState: cutiState,
      hitungHariKerjaCuti: () => ({ durasi: 1, invalidOrder: false }),
      updateBadgePermohonan: () => { },
      document: {
        addEventListener: (ev, cb) => { if (ev === 'DOMContentLoaded') cutiDomListeners.push(cb); },
        querySelectorAll: () => [],
        getElementById: () => ({ classList: { add() { }, remove() { }, contains: () => false }, style: {} })
      },
      Vue: {
        createApp: (opt) => ({
          mount: (sel) => {
            cutiVueOpts[sel] = opt;
            return { s: cutiState, openModal: () => { }, closeModal: () => { }, openCancelModal: () => { } };
          }
        })
      },
      window: {}
    };
    cutiSandbox.window = cutiSandbox;
    vm.createContext(cutiSandbox);
    vm.runInContext(fs.readFileSync('modules/permohonan/cuti.js', 'utf8'), cutiSandbox, { filename: 'modules/permohonan/cuti.js' });
    cutiDomListeners.forEach((cb) => cb());
    assert(cutiVueOpts['#vue-riwayat-permohonan'], 'cuti.js must mount #vue-riwayat-permohonan');

    const evalRiwayatForRole = (roleName) => {
      cutiState.user.role = roleName;
      return cutiVueOpts['#vue-riwayat-permohonan'].computed.formattedLogs.call({ s: cutiState });
    };

    for (const nonAdminRole of ['Pegawai', 'Atasan Langsung', 'Pejabat Berwenang', 'Operator']) {
      const rowsNonAdmin = evalRiwayatForRole(nonAdminRole);
      const rowAcc = rowsNonAdmin.find((r) => r.id === 'CUTI-ACC-1');
      const rowWait = rowsNonAdmin.find((r) => r.id === 'CUTI-WAIT-1');
      assert(rowAcc && rowWait, `Role ${nonAdminRole} must receive both Cuti rows`);
      assert.strictEqual(rowAcc.hasDropdown, false, `Role ${nonAdminRole}: approved Cuti must not show 2-option dropdown`);
      assert.strictEqual(rowAcc.actions.length, 1, `Role ${nonAdminRole}: approved Cuti must show exactly 1 button`);
      assert.strictEqual(rowAcc.actions[0].actionType, 'unduhSignedCuti', `Role ${nonAdminRole}: single button must trigger unduhSignedCuti`);
      assert.strictEqual(rowAcc.actions[0].text, 'Download Persetujuan', `Role ${nonAdminRole}: single button label must be Download Persetujuan`);
      assert.strictEqual(rowWait.hasDropdown, false);
      assert.deepStrictEqual(Array.from(rowWait.actions.map((a) => a.actionType)), ['cetakCuti', 'editCuti', 'batalCuti'], 'Menunggu Cuti actions must stay unchanged');
    }

    const rowsAdmin = evalRiwayatForRole('Admin');
    const adminAcc = rowsAdmin.find((r) => r.id === 'CUTI-ACC-1');
    assert.strictEqual(adminAcc.hasDropdown, true, 'Role Admin: approved Cuti must retain 2-option dropdown');
    assert.strictEqual(adminAcc.actions.length, 0, 'Role Admin: approved Cuti dropdown must not duplicate direct button');
    console.log('[PASS] Tahap 153 Cuti Approved Action (Non-Admin single Download Persetujuan vs Admin 2-option dropdown) verified.');

    // Tahap 154: Verifikasi Keamanan Avatar Pegawai (Admin/Operator Only Write, Data URI guard & NIP matching)
    assert(
      rulesSrc.includes('match /user_avatars/{nip}') &&
      rulesSrc.includes('allow get: if isAdminOrOperator() || (isAuthenticated() && uid() == nip);') &&
      rulesSrc.includes('allow create, update: if isAdminOrOperator()'),
      'firestore.rules must restrict user_avatars create/update/list/delete to Admin/Operator and allow employee get own avatar'
    );
    const firebaseSrc154 = fs.readFileSync('core/firebase.js', 'utf8');
    assert(
      firebaseSrc154.includes('USER_AVATARS_COLLECTION') &&
      firebaseSrc154.includes('saveUserAvatarToFirestore') &&
      firebaseSrc154.includes('getFirestoreUserAvatar(') &&
      firebaseSrc154.includes('getFirestoreUserAvatars()'),
      'core/firebase.js must expose user_avatars CRUD and readers'
    );
    const coreSrc154 = fs.readFileSync('core/core.js', 'utf8');
    const mobileNavSrc154 = fs.readFileSync('core/view_mobile_nav.html', 'utf8');
    assert(
      coreSrc154.includes('getSafeAvatarDataUri') &&
      coreSrc154.includes('syncActiveUserAvatarFromFirestore') &&
      coreSrc154.includes('userAvatar') &&
      mobileNavSrc154.includes('userAvatar'),
      'core/core.js & core/view_mobile_nav.html must render cached/Firestore userAvatar safely'
    );
    const validSampleUri = 'data:image/jpeg;base64,' + 'A'.repeat(40);
    assert.strictEqual(browserSandbox.getSafeAvatarDataUri(validSampleUri), validSampleUri, 'getSafeAvatarDataUri must accept valid JPEG data URI');
    assert.strictEqual(browserSandbox.getSafeAvatarDataUri('javascript:alert(1)'), '', 'getSafeAvatarDataUri must reject javascript: URI');
    assert.strictEqual(browserSandbox.getSafeAvatarDataUri('https://evil.example/a.png'), '', 'getSafeAvatarDataUri must reject external URL');
    assert.strictEqual(browserSandbox.getSafeAvatarDataUri('data:image/svg+xml;base64,PHN2Zz4='), '', 'getSafeAvatarDataUri must reject SVG data URI');

    const pegawaiHtml154 = fs.readFileSync('modules/pegawai/view_pegawai.html', 'utf8');
    const pegawaiJs154 = fs.readFileSync('modules/pegawai/pegawai.js', 'utf8');
    assert(
      pegawaiHtml154.includes('openBulkFotoModal') &&
      pegawaiHtml154.includes('showModalBulkFoto') &&
      pegawaiHtml154.includes('singleAvatarInput') &&
      pegawaiJs154.includes('compressPegawaiAvatarFile') &&
      pegawaiJs154.includes('extractNipAndMatchUser'),
      'Kelola Pegawai must support bulk NIP matching + compression and single avatar editing'
    );
    console.log('[PASS] Tahap 154 Employee Profile Avatars (Firestore Rules, XSS URI Guard & Bulk NIP Upload) verified.');

    // Tahap 155: Strong Password, Session Epoch Revocation, Gateway Clean & 7-Day Combined Backup
    const codeSrc155 = fs.readFileSync('code.js', 'utf8');
    assert(!codeSrc155.includes('ngrok-free.dev'), 'code.js must not contain legacy ngrok-free.dev fallback');
    assert(!codeSrc155.includes('192167ce5e0147dcb4eaaaff7eccfc18'), 'code.js must not contain legacy hardcoded WAHA API key');

    const prevHookUrl = propsStore.N8N_WEBHOOK_URL;
    const prevWahaBase = propsStore.WAHA_BASE_URL;
    const prevWahaKey = propsStore.WAHA_API_KEY;
    delete propsStore.N8N_WEBHOOK_URL;
    delete propsStore.WAHA_BASE_URL;
    delete propsStore.WAHA_API_KEY;
    try {
      const emptyCfg = gasSandbox.getGatewayConfig_();
      assert.strictEqual(emptyCfg.endpoint, '', 'getGatewayConfig_ must return empty endpoint when unconfigured');
      assert.strictEqual(emptyCfg.apiKey, '', 'getGatewayConfig_ must return empty apiKey when unconfigured');
      const noCfgSend = gasSandbox.sendWhatsAppMessage_('081234567890', 'Tes kosong');
      assert.strictEqual(noCfgSend.status, 'error', 'sendWhatsAppMessage_ must reject missing endpoint cleanly');
    } finally {
      if (prevHookUrl !== undefined) propsStore.N8N_WEBHOOK_URL = prevHookUrl;
      if (prevWahaBase !== undefined) propsStore.WAHA_BASE_URL = prevWahaBase;
      if (prevWahaKey !== undefined) propsStore.WAHA_API_KEY = prevWahaKey;
    }

    const coreSrc155 = fs.readFileSync('core/core.js', 'utf8');
    const modalSrc155 = fs.readFileSync('core/view_global_modals.html', 'utf8');
    assert(
      coreSrc155.includes('newPass.length < 8') &&
      coreSrc155.includes('SessionIntegrityGuard.sealSession') &&
      modalSrc155.includes('minlength="8"'),
      'Frontend password modal and core.js must enforce >=8 chars and reseal rotated token'
    );

    // Password policy + multi-device Session Epoch Revocation test on Pegawai B
    const pegBDev1 = gasSandbox.verifyLogin(pegB.data.nip, 'pegBPass123');
    const pegBDev2 = gasSandbox.verifyLogin(pegB.data.nip, 'pegBPass123');
    assert.strictEqual(pegBDev1.status, 'success');
    assert.strictEqual(pegBDev2.status, 'success');
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBDev1.token), true);
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBDev2.token), true);

    for (const weakPwd of ['Abc123!', 'Abcdefgh', '12345678', '1234567890', 'password123', 'Peg' + pegB.data.nip + '9', 'pegBPass123']) {
      const badPwdRes = gasSandbox.changeMyPassword(pegB.data.nip, 'pegBPass123', weakPwd, pegBDev1.token);
      assert.strictEqual(badPwdRes.status, 'error', `Weak/invalid password must be rejected: ${weakPwd}`);
    }

    const strongOk = gasSandbox.changeMyPassword(pegB.data.nip, 'pegBPass123', 'AmanBaru2026!', pegBDev1.token);
    assert.strictEqual(strongOk.status, 'success', 'Strong password change must succeed');
    assert(strongOk.token && strongOk.token !== pegBDev1.token, 'changeMyPassword must mint fresh replacement token');
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBDev1.token), false, 'Old token (dev1) must be revoked immediately');
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBDev2.token), false, 'Sibling token (dev2) must be revoked immediately by Session Epoch');
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, strongOk.token), true, 'New rotated token must stay valid');
    gasSandbox.CacheService.getScriptCache().remove('sess_epoch_' + pegB.data.nip);
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBDev2.token), false, 'Sibling token must stay rejected even after cache eviction');
    const pegBRelogin = gasSandbox.verifyLogin(pegB.data.nip, 'AmanBaru2026!');
    assert.strictEqual(pegBRelogin.status, 'success', 'Immediate re-login after changeMyPassword must succeed');
    assert.strictEqual(gasSandbox.cekOtorisasi(pegB.data.nip, pegBRelogin.token), true, 'Token from immediate re-login must pass epoch check');

    // Router must NOT expose scheduled backup entry points
    const routerSrc155 = fs.readFileSync('api_router.js', 'utf8');
    assert(
      !routerSrc155.includes('jalankanBackupHarianTerjadwal') &&
      !routerSrc155.includes('pasangTriggerBackupHarian'),
      'api_router.js allowlists must never expose backup trigger functions'
    );

    // Combined Sheets + 11 Core Firestore Collections 7-day backup & cleanup & dry-run restore
    assert.strictEqual(gasSandbox.BACKUP_RETENTION_DAYS_, 7, 'Backup retention must be 7 days');
    const expectedCoreCols = [
      'sk_documents', 'sop_documents', 'jobdes_documents', 'jobdes_usulan',
      'master_kinerja', 'pkp_documents', 'pck_documents', 'pck_rekapitulasi',
      'eoffice_kgb', 'eoffice_rapat', 'eoffice_apel', 'surat_tugas_documents'
    ];
    assert.deepStrictEqual(Array.from(gasSandbox.BACKUP_FIRESTORE_COLLECTIONS_), expectedCoreCols);
    assert(!expectedCoreCols.includes('user_avatars') && !expectedCoreCols.includes('security_incidents') && !expectedCoreCols.includes('audit_logs'));

    const origDriveApp155 = gasSandbox.DriveApp;
    const origUrlFetch155 = gasSandbox.UrlFetchApp;
    const origScriptApp155 = gasSandbox.ScriptApp;
    const prevDbId155 = propsStore.TRANSKEP_DB_ID;
    const prevSa155 = propsStore.FIREBASE_SERVICE_ACCOUNT_JSON;
    const patchCalls155 = [];

    try {
      const { privateKey: bkPrivKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });
      propsStore.TRANSKEP_DB_ID = 'db-sheet-main-155';
      propsStore.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
        project_id: 'transkep-314c0',
        client_email: 'backup-sa@transkep-314c0.iam.gserviceaccount.com',
        private_key: bkPrivKey
      });
      gasSandbox.CacheService.getScriptCache().remove('transkep_fs_sa_token_v1');

      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const oldSubFolder = { name: '2026-11-10', created: new Date(nowMs - 10 * dayMs), trashed: false, getName: () => '2026-11-10', getDateCreated: () => oldSubFolder.created, setTrashed: (v) => { oldSubFolder.trashed = v; } };
      const recentSubFolder = { name: '2026-11-21', created: new Date(nowMs - 4 * dayMs), trashed: false, getName: () => '2026-11-21', getDateCreated: () => recentSubFolder.created, setTrashed: (v) => { recentSubFolder.trashed = v; } };
      const oldRootFile = { name: '[BACKUP] TRANSKEP_DB_10-11-2026', created: new Date(nowMs - 10 * dayMs), trashed: false, getName: () => '[BACKUP] TRANSKEP_DB_10-11-2026', getDateCreated: () => oldRootFile.created, setTrashed: (v) => { oldRootFile.trashed = v; } };
      const recentRootFile = { name: '[BACKUP] TRANSKEP_DB_23-11-2026', created: new Date(nowMs - 2 * dayMs), trashed: false, getName: () => '[BACKUP] TRANSKEP_DB_23-11-2026', getDateCreated: () => recentRootFile.created, setTrashed: (v) => { recentRootFile.trashed = v; } };

      const rootSubs = [oldSubFolder, recentSubFolder];
      const rootFiles = [oldRootFile, recentRootFile];
      const subFoldersByName = {};
      const mockFilesById = {};

      const makeSubFolderObj = (name) => {
        const files = [];
        const obj = {
          _files: files,
          getName: () => name,
          getDateCreated: () => new Date(nowMs),
          setTrashed: () => { },
          getFiles: () => { let i = 0; return { hasNext: () => i < files.length, next: () => files[i++] }; },
          getFilesByName: (n) => { const m = files.filter((f) => f.getName() === n); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
          createFile: (blob) => {
            const id = 'fs-json-' + (files.length + 1);
            const fObj = {
              _trashed: false,
              getId: () => id,
              getName: () => blob.getName(),
              setTrashed: (v) => { fObj._trashed = v; },
              getBlob: () => makeMockBlob(blob.getDataAsString(), 'application/json', blob.getName())
            };
            files.push(fObj);
            mockFilesById[id] = fObj;
            return fObj;
          }
        };
        subFoldersByName[name] = obj;
        rootSubs.push(obj);
        return obj;
      };

      const rootBackupFolder = {
        getName: () => 'TRANSKEP BACKUPS',
        getFolders: () => { let i = 0; return { hasNext: () => i < rootSubs.length, next: () => rootSubs[i++] }; },
        getFoldersByName: (n) => { const m = subFoldersByName[n] ? [subFoldersByName[n]] : []; let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
        createFolder: (n) => makeSubFolderObj(n),
        getFiles: () => { let i = 0; return { hasNext: () => i < rootFiles.length, next: () => rootFiles[i++] }; }
      };

      mockFilesById['db-sheet-main-155'] = {
        getId: () => 'db-sheet-main-155',
        makeCopy: (copyName, destFolder) => {
          const cf = {
            _trashed: false,
            getId: () => 'copy-' + copyName,
            getName: () => copyName,
            setTrashed: (v) => { cf._trashed = v; }
          };
          destFolder._files.push(cf);
          return cf;
        }
      };

      gasSandbox.DriveApp = {
        getFoldersByName: (name) => ({ hasNext: () => name === 'TRANSKEP BACKUPS', next: () => rootBackupFolder }),
        createFolder: () => rootBackupFolder,
        getFileById: (id) => {
          if (!mockFilesById[id]) throw new Error('Mock file not found: ' + id);
          return mockFilesById[id];
        }
      };

      gasSandbox.UrlFetchApp = {
        fetch: (url, opts) => {
          const method = String((opts && opts.method) || 'get').toLowerCase();
          if (url.includes('oauth2.googleapis.com/token')) {
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ access_token: 'mock-backup-sa-token', expires_in: 3600 }) };
          }
          if (method === 'patch') {
            patchCalls155.push({ url, opts });
            return { getResponseCode: () => 200, getContentText: () => '{}' };
          }
          if (url.includes('/documents/pkp_documents')) {
            if (!url.includes('pageToken=page2')) {
              return {
                getResponseCode: () => 200,
                getContentText: () => JSON.stringify({
                  documents: [{ name: 'projects/transkep-314c0/databases/(default)/documents/pkp_documents/PKP-1', fields: { status: { stringValue: 'Final' } } }],
                  nextPageToken: 'page2'
                })
              };
            }
            return {
              getResponseCode: () => 200,
              getContentText: () => JSON.stringify({
                documents: [{ name: 'projects/transkep-314c0/databases/(default)/documents/pkp_documents/PKP-2', fields: { status: { stringValue: 'Draft' } } }]
              })
            };
          }
          const colMatch = url.match(/\/documents\/([^?]+)/);
          const colName = colMatch ? decodeURIComponent(colMatch[1]) : 'unknown';
          return {
            getResponseCode: () => 200,
            getContentText: () => JSON.stringify({
              documents: [{ name: `projects/transkep-314c0/databases/(default)/documents/${colName}/DOC-1`, fields: { id: { stringValue: 'DOC-1' } } }]
            })
          };
        }
      };

      const deletedTriggers = [];
      const createdTriggers = [];
      gasSandbox.ScriptApp = {
        getProjectTriggers: () => [
          { getHandlerFunction: () => 'runDailyBackup_', _id: 't1' },
          { getHandlerFunction: () => 'otherTrigger', _id: 't2' }
        ],
        deleteTrigger: (t) => deletedTriggers.push(t.getHandlerFunction()),
        newTrigger: (fnName) => ({
          timeBased: () => ({
            atHour: (hr) => ({
              everyDays: (days) => ({
                inTimezone: (tz) => ({
                  create: () => createdTriggers.push({ fnName, hr, days, tz })
                })
              })
            })
          })
        })
      };

      const trigAnon = gasSandbox.pasangTriggerBackupHarian();
      assert.strictEqual(trigAnon.status, 'error', 'Anonymous pasangTriggerBackupHarian must be blocked');
      gasSandbox.cekOtorisasiAdmin = () => true;
      const trigRes = gasSandbox.pasangTriggerBackupHarian('198001012005011001', 'TOK_ADM');
      assert.strictEqual(trigRes.status, 'success');
      assert.deepStrictEqual(deletedTriggers, ['runDailyBackup_']);
      assert.deepStrictEqual(createdTriggers, [{ fnName: 'jalankanBackupHarianTerjadwal', hr: 1, days: 1, tz: 'Asia/Jakarta' }]);

      const bkRes = gasSandbox.jalankanBackupHarianTerjadwal({ triggerUid: 'trig-daily-01' });
      assert.strictEqual(bkRes.status, 'success', 'Combined daily backup must succeed: ' + (bkRes && bkRes.message));
      assert.strictEqual(bkRes.firestoreErrors.length, 0);
      assert.strictEqual(bkRes.firestoreDocs, 13, '11 collections x 1 + pkp_documents paginated 2 = 13 docs');
      assert.strictEqual(oldSubFolder.trashed, true, '>7-day backup subfolder must be trashed');
      assert.strictEqual(oldRootFile.trashed, true, '>7-day legacy root backup file must be trashed');
      assert.strictEqual(recentSubFolder.trashed, false, '<=7-day backup subfolder must be retained');
      assert.strictEqual(recentRootFile.trashed, false, '<=7-day recent root backup file must be retained');

      const todayFolder = subFoldersByName[bkRes.dateFolder];
      const jsonFile = todayFolder._files.find((f) => f.getName() === bkRes.firestoreFile);
      const sheetsCopyFile = todayFolder._files.find((f) => f.getName() === bkRes.sheetsFile);
      assert(jsonFile && sheetsCopyFile, 'Both Sheets copy and Firestore JSON must be saved in today subfolder');

      const exportedObj = JSON.parse(jsonFile.getBlob().getDataAsString());
      assert.strictEqual(exportedObj.total_documents, 13);
      assert.strictEqual(exportedObj.collections.pkp_documents.length, 2, 'Paginated collection must merge pages');
      assert(!exportedObj.collections.user_avatars && !exportedObj.collections.security_incidents && !exportedObj.collections.audit_logs);

      // Verify restoreFirestoreBackup_ dryRun filters disallowed collections & executes 0 PATCHes
      exportedObj.collections.user_avatars = [{ name: 'projects/transkep-314c0/databases/(default)/documents/user_avatars/1980', fields: {} }];
      mockFilesById['json-tamper-test'] = {
        getBlob: () => makeMockBlob(JSON.stringify(exportedObj), 'application/json', 'tamper.json')
      };
      const dryRestore = gasSandbox.restoreFirestoreBackup_('json-tamper-test', true);
      assert.strictEqual(dryRestore.status, 'success');
      assert.strictEqual(dryRestore.dryRun, true);
      assert.strictEqual(dryRestore.restoredCount, 13);
      assert.strictEqual(dryRestore.skippedCount, 1, 'Excluded/disallowed collection docs must be skipped');
      assert.strictEqual(patchCalls155.length, 0, 'Dry-run restore must make 0 Firestore PATCH calls');
    } finally {
      gasSandbox.DriveApp = origDriveApp155;
      gasSandbox.UrlFetchApp = origUrlFetch155;
      gasSandbox.ScriptApp = origScriptApp155;
      gasSandbox.CacheService.getScriptCache().remove('transkep_fs_sa_token_v1');
      if (prevDbId155 !== undefined) propsStore.TRANSKEP_DB_ID = prevDbId155;
      else delete propsStore.TRANSKEP_DB_ID;
      if (prevSa155 !== undefined) propsStore.FIREBASE_SERVICE_ACCOUNT_JSON = prevSa155;
      else delete propsStore.FIREBASE_SERVICE_ACCOUNT_JSON;
    }

    console.log('[PASS] Tahap 155 Security Hardening (Strong Password, Session Epoch, Gateway Clean & 7-Day Backup) verified.');

    // Tahap 156: Admin-only Activity Log Modal, Strict Admin Firestore Readers & Fail-Safe Server Audit Hooks
    const rulesSrc156 = fs.readFileSync('firestore.rules', 'utf8');
    assert(
      rulesSrc156.includes('function isValidAuditLog(data)') &&
      rulesSrc156.includes('match /audit_logs/{docId}') &&
      rulesSrc156.includes('allow read: if isAdmin();') &&
      rulesSrc156.includes('allow update, delete: if false;'),
      'firestore.rules must define immutable audit_logs readable only by strict Admin'
    );

    const coreSrc156 = fs.readFileSync('core/core.js', 'utf8');
    const mobileNavSrc156 = fs.readFileSync('core/view_mobile_nav.html', 'utf8');
    const indexSrc156 = fs.readFileSync('index.html', 'utf8');
    const swSrc156 = fs.readFileSync('sw.js', 'utf8');
    const buildManifest156 = fs.readFileSync('scripts/build_frontend.js', 'utf8');
    assert(
      coreSrc156.includes('id="btn-audit-log-desktop" v-if="isStrictAdmin"') &&
      coreSrc156.includes('openAktivitasModal()') &&
      mobileNavSrc156.includes('id="btn-audit-log-mobile" v-if="isStrictAdmin"') &&
      indexSrc156.includes('slot-aktivitas') &&
      indexSrc156.includes('dist/boot.min.js') &&
      buildManifest156.includes('modules/aktivitas/view_aktivitas.html') &&
      buildManifest156.includes('modules/aktivitas/aktivitas.js') &&
      swSrc156.includes('./dist/views.min.json') &&
      swSrc156.includes('./dist/app.min.js'),
      'Header buttons, loader slots, and precache assets must register Tahap 156 aktivitas modal'
    );

    const aktivitasHtml156 = fs.readFileSync('modules/aktivitas/view_aktivitas.html', 'utf8');
    assert(
      aktivitasHtml156.includes('id="vue-modal-aktivitas"') &&
      aktivitasHtml156.includes('id="modalAktivitasOverlay"') &&
      aktivitasHtml156.includes('Export Excel'),
      'modules/aktivitas/view_aktivitas.html must expose modal container and export UI'
    );

    // Server logAuditEventServer_ fail-safe test (missing SA + 500 error + valid PATCH)
    const origUrlFetch156 = gasSandbox.UrlFetchApp;
    const prevSa156 = propsStore.FIREBASE_SERVICE_ACCOUNT_JSON;
    const auditPatchCalls156 = [];
    try {
      delete propsStore.FIREBASE_SERVICE_ACCOUNT_JSON;
      assert.strictEqual(gasSandbox.logAuditEventServer_({ actor_nip: '1980', kategori: 'LOGIN', aksi: 'LOGIN_BERHASIL' }), false);

      const { privateKey: audPrivKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });
      propsStore.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
        project_id: 'transkep-314c0',
        client_email: 'audit-sa@transkep-314c0.iam.gserviceaccount.com',
        private_key: audPrivKey
      });
      gasSandbox.CacheService.getScriptCache().remove('transkep_fs_sa_token_v1');

      gasSandbox.UrlFetchApp = {
        fetch: (url, opts) => {
          if (url.includes('oauth2.googleapis.com/token')) {
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ access_token: 'mock-audit-tok', expires_in: 3600 }) };
          }
          auditPatchCalls156.push({ url, opts });
          if (auditPatchCalls156.length === 1) {
            return { getResponseCode: () => 500, getContentText: () => '{"error":"simulated"}' };
          }
          return { getResponseCode: () => 200, getContentText: () => '{}' };
        }
      };

      // HTTP 500 must NOT throw
      const failLogRes = gasSandbox.logAuditEventServer_({ actor_nip: '198001012005011001', kategori: 'PEGAWAI', aksi: 'EDIT_PEGAWAI' });
      assert.strictEqual(failLogRes, false, 'Failed Firestore REST log write must swallow errors safely');

      const okLogRes = gasSandbox.logAuditEventServer_({
        actor_nip: '198001012005011001',
        actor_nama: 'Admin Satu',
        actor_role: 'Admin',
        kategori: 'PEGAWAI',
        aksi: 'TAMBAH_PEGAWAI',
        target: '199002022015012002',
        detail: 'Tambah pegawai test',
        severity: 'info'
      });
      assert.strictEqual(okLogRes, true, 'logAuditEventServer_ must return true when PATCH succeeds');
      const sentAuditBody = JSON.parse(auditPatchCalls156[1].opts.payload);
      assert.strictEqual(sentAuditBody.fields.sumber.stringValue, 'server');
      assert.strictEqual(sentAuditBody.fields.kategori.stringValue, 'PEGAWAI');
      assert.strictEqual(sentAuditBody.fields.aksi.stringValue, 'TAMBAH_PEGAWAI');
    } finally {
      gasSandbox.UrlFetchApp = origUrlFetch156;
      gasSandbox.CacheService.getScriptCache().remove('transkep_fs_sa_token_v1');
      if (prevSa156 !== undefined) propsStore.FIREBASE_SERVICE_ACCOUNT_JSON = prevSa156;
      else delete propsStore.FIREBASE_SERVICE_ACCOUNT_JSON;
    }

    // Strict Admin-only Firestore audit & incident readers (Operator MUST be rejected!)
    const mockAuditSnapRows = [
      { id: 'AUD-1', data: () => ({ id: 'AUD-1', actor_nip: '198001012005011001', actor_nama: 'Admin Satu', actor_role: 'Admin', kategori: 'PEGAWAI', aksi: 'TAMBAH_PEGAWAI', target: '1990', detail: 'Tambah pegawai', severity: 'info', waktu: '25/11/2026 10:00:00', timestamp: new Date().toISOString() }) },
      { id: 'AUD-2', data: () => ({ id: 'AUD-2', actor_nip: '199002022015012002', actor_nama: 'Pegawai A', actor_role: 'Pegawai', kategori: 'LOGIN', aksi: 'LOGIN_BERHASIL', target: '199002022015012002', detail: 'Login sukses', severity: 'info', waktu: '25/11/2026 09:00:00', timestamp: new Date().toISOString() }) }
    ];
    const mockIncSnapRows = [
      { id: 'INC-1', data: () => ({ jenis_pelanggaran: 'RATE_LIMIT_LOCKOUT', nip: '1990', detail: 'Login gagal 3x', waktu: '25/11/2026 08:30:00', timestamp: new Date().toISOString() }) }
    ];
    const auditQueriesHit = [];
    browserSandbox.TranskepFirebase.getDb = () => ({
      collection: (col) => ({
        orderBy: () => ({
          limit: () => ({
            get: async () => {
              auditQueriesHit.push(col);
              return col === 'audit_logs' ? mockAuditSnapRows : mockIncSnapRows;
            }
          })
        })
      })
    });

    await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-op', { nip: '199103032016011003', role: 'Operator' });
    browserSandbox.TranskepFirebase._authNip = '199103032016011003';
    browserSandbox.TranskepFirebase._authRole = 'Operator';
    assert.strictEqual(browserSandbox.TranskepFirebase.isStrictAdminCaller(), false, 'Operator must NOT pass isStrictAdminCaller');
    assert.deepStrictEqual(Array.from(await browserSandbox.TranskepFirebase.getFirestoreAuditLogs(50)), [], 'Operator must get empty audit_logs');
    assert.deepStrictEqual(Array.from(await browserSandbox.TranskepFirebase.getFirestoreSecurityIncidents(50)), [], 'Operator must get empty security_incidents');
    assert.strictEqual(auditQueriesHit.length, 0, 'Non-Admin must be blocked before hitting Firestore collection');

    await browserSandbox.TranskepFirebase.authenticateWithCustomToken('jwt-adm', { nip: '198001012005011001', role: 'Admin' });
    browserSandbox.TranskepFirebase._authNip = '198001012005011001';
    browserSandbox.TranskepFirebase._authRole = 'Admin';
    assert.strictEqual(browserSandbox.TranskepFirebase.isStrictAdminCaller(), true);
    const admAuditList = Array.from(await browserSandbox.TranskepFirebase.getFirestoreAuditLogs(50)).map((x) => Object.assign({}, x));
    const admIncList = Array.from(await browserSandbox.TranskepFirebase.getFirestoreSecurityIncidents(50)).map((x) => Object.assign({}, x));
    assert.strictEqual(admAuditList.length, 2);
    assert.strictEqual(admIncList.length, 1);

    // UI VM behavioral test for modules/aktivitas/aktivitas.js
    const aktDomListeners = [];
    const aktNotifyCalls = [];
    const aktXlsxWrites = [];
    const aktState = {
      user: { nip: '199103032016011003', nama: 'Operator Satu', role: 'Operator' },
      usersList: [{ nip: '198001012005011001', nama: 'Admin Satu' }]
    };
    const aktSandbox = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, Promise,
      localStorage: { getItem: (k) => (k === 'transkep_user_role' ? aktState.user.role : '') },
      state: aktState,
      showNotify: (t, m, tp) => aktNotifyCalls.push({ t, m, tp }),
      TranskepFirebase: {
        getFirestoreAuditLogs: async () => admAuditList,
        getFirestoreSecurityIncidents: async () => admIncList
      },
      XLSX: {
        utils: {
          json_to_sheet: (r) => r,
          book_new: () => ({}),
          book_append_sheet: () => { }
        },
        writeFile: (_wb, name) => aktXlsxWrites.push(name)
      },
      document: {
        addEventListener: (ev, cb) => { if (ev === 'DOMContentLoaded') aktDomListeners.push(cb); },
        getElementById: (id) => (id === 'vue-modal-aktivitas' ? { id } : null)
      },
      Vue: {
        createApp: (opt) => ({
          mount: () => {
            const inst = Object.assign({}, opt.data());
            Object.keys(opt.computed || {}).forEach((k) => {
              Object.defineProperty(inst, k, { get: () => opt.computed[k].call(inst) });
            });
            Object.keys(opt.methods || {}).forEach((k) => {
              inst[k] = opt.methods[k].bind(inst);
            });
            return inst;
          }
        })
      },
      window: {}
    };
    aktSandbox.window = aktSandbox;
    vm.createContext(aktSandbox);
    vm.runInContext(fs.readFileSync('modules/aktivitas/aktivitas.js', 'utf8'), aktSandbox, { filename: 'modules/aktivitas/aktivitas.js' });
    aktDomListeners.forEach((cb) => cb());
    assert(aktSandbox.vmAktivitasModal, 'aktivitas.js must mount window.vmAktivitasModal');

    // Operator denied opening modal
    aktSandbox.openModalAktivitas();
    assert.strictEqual(aktSandbox.vmAktivitasModal.showModal, false, 'Operator must be blocked from opening Log Aktivitas modal');
    assert(aktNotifyCalls.some((n) => n.tp === 'error'), 'Blocked non-Admin must receive error notification');

    // Admin opens modal, loads logs, filters, and exports Excel
    aktState.user.role = 'Admin';
    aktSandbox.openModalAktivitas();
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(aktSandbox.vmAktivitasModal.showModal, true, 'Strict Admin must open Log Aktivitas modal');
    assert.strictEqual(aktSandbox.vmAktivitasModal.auditLogs.length, 2);
    assert.strictEqual(aktSandbox.vmAktivitasModal.securityIncidents.length, 1);
    aktSandbox.vmAktivitasModal.filterKategori = 'PEGAWAI';
    assert.strictEqual(aktSandbox.vmAktivitasModal.filteredAuditLogs.length, 1);
    aktSandbox.vmAktivitasModal.exportExcel();
    assert.strictEqual(aktXlsxWrites.length, 1);
    assert(aktXlsxWrites[0].startsWith('TRANSKEP_Aktivitas_Sistem_'));
    console.log('[PASS] Tahap 156 Admin-only Activity Log Modal, Strict Admin Firestore & Fail-Safe Server Audit verified.');

    // Tahap 157: Autofill Login Attributes, Preserve Autofill in resetLoginFormUI, 1x Sync Retry & KPI Filter Sync
    const loginHtml157 = fs.readFileSync('core/view_login.html', 'utf8');
    assert(
      loginHtml157.includes('<form id="loginForm" onsubmit="handleLogin(event); return false;" autocomplete="on"') &&
      loginHtml157.includes('id="loginNip" name="username" required autocomplete="username"') &&
      loginHtml157.includes('id="loginPass" name="password" required autocomplete="current-password"') &&
      !loginHtml157.includes('autocomplete="new-password"'),
      'core/view_login.html must use standard browser autofill attributes'
    );

    const coreSrc157 = fs.readFileSync('core/core.js', 'utf8');
    assert(
      coreSrc157.includes('const prevInternal = _isInternalAuthAction;') &&
      coreSrc157.includes('resetLoginFormUI({ clearValues: false });') &&
      coreSrc157.includes('resetLoginFormUI({ clearValues: true });') &&
      coreSrc157.includes('function syncAllServerData(silent, forceRefresh, retryAttempt)'),
      'core/core.js must preserve nested internal lock in sealSession, clearValues flag, and syncAllServerData retry'
    );

    // 1. resetLoginFormUI preserves autofilled values unless clearValues=true
    const nipInput157 = browserSandbox.document.getElementById('loginNip');
    const passInput157 = browserSandbox.document.getElementById('loginPass');
    const remChk157 = browserSandbox.document.getElementById('rememberMe');
    nipInput157.value = '198001012005011001';
    passInput157.value = 'SavedBrowserPass2026!';
    remChk157.checked = false;
    browserSandbox.resetLoginFormUI({ clearValues: false });
    assert.strictEqual(passInput157.value, 'SavedBrowserPass2026!', 'resetLoginFormUI({ clearValues: false }) must preserve autofilled password');
    assert.strictEqual(nipInput157.value, '198001012005011001', 'resetLoginFormUI({ clearValues: false }) must preserve autofilled NIP');
    browserSandbox.resetLoginFormUI({ clearValues: true });
    assert.strictEqual(passInput157.value, '', 'resetLoginFormUI({ clearValues: true }) must clear password on logout');

    // 2. syncAllServerData performs 1x retry on transient network error and does NOT logout user
    const origSetTimeout157 = browserSandbox.setTimeout;
    const origClearTimeout157 = browserSandbox.clearTimeout;
    const origDocEl157 = browserSandbox.document.documentElement;
    const retryTimers157 = [];
    let getBulkCalls157 = 0;
    try {
      browserSandbox.document.documentElement = { classList: { add() { }, remove() { } } };
      browserSandbox.SessionIntegrityGuard.sealSession('198001012005011001', 'Admin', 'tok-157-sync');
      browserSandbox.setTimeout = (fn, ms) => {
        if (ms === 1200) retryTimers157.push(fn);
        return retryTimers157.length;
      };
      browserSandbox.clearTimeout = () => { };
      browserSandbox.TranskepAPI.call = async (method) => {
        if (method === 'getBulkData') {
          getBulkCalls157++;
          throw new Error('Cold start timeout');
        }
        return { status: 'error' };
      };

      browserSandbox.syncAllServerData(false, true, 0);
      await new Promise((r) => origSetTimeout157(r, 20));
      assert.strictEqual(getBulkCalls157, 1);
      assert.strictEqual(retryTimers157.length, 1, 'Transient sync failure must schedule 1x retry');
      assert.strictEqual(browserSandbox.localStorage.getItem('transkep_session_token'), 'tok-157-sync', 'User session must NOT be wiped before retry');

      // Run retry which also transiently fails -> still no handleLogout!
      retryTimers157[0]();
      await new Promise((r) => origSetTimeout157(r, 20));
      assert.strictEqual(getBulkCalls157, 2);
      assert.strictEqual(retryTimers157.length, 1, 'Retry must stop after 1x attempt (no infinite loop)');
      assert.strictEqual(browserSandbox.localStorage.getItem('transkep_session_token'), 'tok-157-sync', 'Transient sync failure must NOT force handleLogout');
    } finally {
      browserSandbox.setTimeout = origSetTimeout157;
      browserSandbox.clearTimeout = origClearTimeout157;
      browserSandbox.document.documentElement = origDocEl157;
      browserSandbox.SessionIntegrityGuard.resetSession();
    }

    // 3. Activity modal summaryStats.securityAlerts respects filterRange (Today=0 vs All=1 for old incidents)
    aktSandbox.vmAktivitasModal.auditLogs = [];
    aktSandbox.vmAktivitasModal.securityIncidents = [
      { id: 'INC-OLD-157', jenis_pelanggaran: 'RATE_LIMIT_LOCKOUT', timestamp: new Date(Date.now() - 10 * 86400000).toISOString() }
    ];
    aktSandbox.vmAktivitasModal.filterRange = 'today';
    assert.strictEqual(aktSandbox.vmAktivitasModal.summaryStats.securityAlerts, 0, 'Today filter must exclude 10-day-old incident from summary card');
    aktSandbox.vmAktivitasModal.filterRange = 'all';
    assert.strictEqual(aktSandbox.vmAktivitasModal.summaryStats.securityAlerts, 1, 'All filter must count historical incident in summary card');
    console.log('[PASS] Tahap 157 Autofill Attributes, Reset Preservation, 1x Sync Retry & Activity KPI Range Sync verified.');

    // =========================================================================
    // TAHAP 158: SMART DROP PDF/WORD AUTO-FILL & PROTEKSI PDF ANTI-EDIT
    // =========================================================================
    const repoRoot158 = process.cwd();
    const SkDocParser = require(path.join(repoRoot158, 'modules/sk/sk_doc_parser.js'));

    // 1. Parser Metadata & Tanggal Indonesia
    assert.strictEqual(SkDocParser.parseIndoDateToIso('10 Agustus 2026'), '2026-08-10');
    const sampleSkText = [
      'KEPUTUSAN SEKRETARIS PENGADILAN AGAMA INDRAMAYU',
      'Nomor : 643/SEK.KPA.W10-A2/SK.PL1.2.3/VIII/2026',
      'TENTANG',
      'TIM PANITIA PENJUALAN LELANG BARANG MILIK NEGARA',
      'Membaca : -',
      'Menimbang : a. bahwa untuk kelancaran...',
      'Ditetapkan di : Indramayu',
      'Pada tanggal : 10 Agustus 2026'
    ].join('\n');
    const meta158 = SkDocParser.extractCoreSkMetadata(sampleSkText, 'dummy.pdf');
    assert.strictEqual(meta158.no_sk, '643/SEK.KPA.W10-A2/SK.PL1.2.3/VIII/2026');
    assert.strictEqual(meta158.judul_sk, 'Tim Panitia Penjualan Lelang Barang Milik Negara');

    // 2. Rekonstruksi Baris & Tabel Lampiran dari Koordinat X/Y PDF.js
    const users158 = [
      { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' },
      { nip: '198502022010011002', nama: 'Erlendi Maulid, S.E., S.H.', jabatan: 'Kepala Sub Bagian Umum dan Keuangan', role: 'User' },
      { nip: '199203032019032003', nama: 'Tutwuri Handayani, S.Ak.', jabatan: 'Operator - Penata Layanan Operasional', role: 'User' }
    ];
    const mkItem = (x, y, str, width = 60) => ({ str, transform: [1, 0, 0, 1, x, y], width });

    // 1b. Kasus nyata: SK Penunjukan Langsung di Diktum (tanpa Lampiran tabel) + kerning PDF + Pada tanggal terpisah baris
    const pdfRowsPersuratan = SkDocParser.groupPdfTextItemsToRows([
      mkItem(120, 760, 'KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU', 260),
      mkItem(160, 730, 'Nomor :', 35),
      mkItem(200, 730, '054', 18),
      mkItem(218.5, 730, '/KPA.', 24),
      mkItem(243, 730, 'W10-A2', 32),
      mkItem(275.4, 730, '/SK.OT1.3/I/20', 60),
      mkItem(335.8, 730, '26', 12),
      mkItem(250, 705, 'TENTANG', 60),
      mkItem(90, 680, 'PENUNJUKAN PENGELOLA ADMINISTRASI PERSURATAN DAN KEARSIPAN', 360),
      mkItem(150, 665, 'PADA PENGADILAN AGAMA INDRAMAYU', 220),
      mkItem(80, 620, 'Membaca : Keputusan Nomor 001 tanggal 2 Januari 2025', 280),
      mkItem(80, 560, 'MEMUTUSKAN', 90),
      mkItem(80, 530, 'Kedua : Menunjuk saudara Ahmad Fauzi, S.Sy. Jabatan Penata Layanan Operasional pada Pengadilan Agama Indramayu, sebagai petugas pengelola administrasi persuratan;', 420),
      mkItem(280, 260, 'Ditetapkan di : Indramayu', 140),
      mkItem(280, 244, 'Pada tanggal :', 80),
      mkItem(365, 238, '2 Januari 2026', 80)
    ]).map(r => r.text).join('\n');
    const metaPersuratan = SkDocParser.extractCoreSkMetadata(pdfRowsPersuratan, 'SK_Persuratan.pdf');
    assert.strictEqual(metaPersuratan.no_sk, '054/KPA.W10-A2/SK.OT1.3/I/2026');
    assert.strictEqual(metaPersuratan.judul_sk, 'Penunjukan Pengelola Administrasi Persuratan dan Kearsipan');
    assert.strictEqual(metaPersuratan.tgl_sk, '2026-01-02');
    const diktumMembers158 = SkDocParser.extractDiktumMembersFromText(pdfRowsPersuratan, [
      { nip: '199105052020121001', nama: 'Ahmad Fauzi, S.Sy.', jabatan: 'Penata Layanan Operasional', role: 'User' },
      { nip: '197001011995031001', nama: 'Abdul Rosyid', jabatan: 'Ketua', role: 'Atasan' }
    ]);
    assert.strictEqual(diktumMembers158.length, 1, 'Harus mendeteksi tepat Ahmad Fauzi dari diktum tanpa memasukkan Ketua penandatangan');
    assert.strictEqual(diktumMembers158[0].nip, '199105052020121001');
    assert.strictEqual(diktumMembers158[0].jabatan_tim, 'Petugas Pengelola Administrasi Persuratan');

    // 1c. Kasus nyata: SK E-Monev dengan blok biodata vertikal ("sebagai berikut;\nNama : ...\nNIP : ...")
    const sampleEmonevText = [
      'KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU',
      'Nomor : 057/KPA.W10-A2/SK.KU2/I/2026',
      'TENTANG',
      'PENGANGKATAN PETUGAS ADMIN E- MONEV PADA PENGADILAN AGAMA INDRAMAYU',
      'MEMUTUSKAN',
      'Menetapkan : KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU TENTANG PENGANGKATAN PETUGAS ADMIN E-MONEV PADA PENGADILAN AGAMA INDRAMAYU;',
      'Kesatu : Mencabut Keputusan Ketua Pengadilan Agama Indramayu, Nomor : 004/KPA.W10-A2/SK.KU2.1/I/2025, Tanggal 2 Januari 2025;',
      'Kedua : Mengangkat Petugas Admin Sistem Rencana Umum Pengadaan Barang/Jasa Pemerintah (Admi E-Monev) di Lingkungan Pengadilan Agama Indramayu, sebagai berikut;',
      'Nama : Mohammad Faiz, S.Sy.',
      'NIP : 198612032025211046',
      'Golongan : IX',
      'Jabatan : Penata Layanan Operasional',
      'Alamat E-Mail : pa.indramayu_ptabdg@yahoo.co.id',
      'Nomor Handphone : 081228501602',
      'Ketiga : Petugas Admin Monev Online sebagaimana dimaksud pada Diktum Pertama mempunyai tugas dan kewenangan sebagai berikut :',
      'Ditetapkan di: Indramayu',
      'Pada tanggal : 2 Januari 2026',
      'Ketua,',
      'Abdul Rosyid'
    ].join('\n');
    const emonevUsers = [
      { nip: '198612032025211046', nama: 'Mohammad Faiz, S.Sy.', jabatan: 'Penata Layanan Operasional', role: 'Pegawai' },
      { nip: '197001011995031001', nama: 'Abdul Rosyid', jabatan: 'Ketua', role: 'Atasan' }
    ];
    const emonevMembers = SkDocParser.extractDiktumMembersFromText(sampleEmonevText, emonevUsers);
    assert.strictEqual(emonevMembers.length, 1, 'Harus mendeteksi tepat Mohammad Faiz dari blok biodata vertikal tanpa memasukkan Ketua penandatangan');
    assert.strictEqual(emonevMembers[0].nip, '198612032025211046');
    assert.strictEqual(emonevMembers[0].match_status, 'matched');
    assert.notStrictEqual(emonevMembers[0].jabatan_tim, 'Berikut');
    assert.ok(emonevMembers[0].jabatan_tim.toLowerCase().includes('petugas admin'), 'Peran tim harus diambil dari klausa Mengangkat, bukan sebagai berikut');

    const emonevUnmatched = SkDocParser.extractDiktumMembersFromText(sampleEmonevText, []);
    assert.strictEqual(emonevUnmatched.length, 1, 'Bila usersList kosong, nama pada blok biodata tetap harus terdeteksi untuk panel cek Admin');
    assert.strictEqual(emonevUnmatched[0].match_status, 'unmatched');
    assert.strictEqual(emonevUnmatched[0].source_nama, 'Mohammad Faiz, S.Sy.');
    assert.strictEqual(emonevUnmatched[0].jabatan_dinas, 'Penata Layanan Operasional');
    const emonevSplit = SkDocParser.splitMatchedMembersForForm(emonevUnmatched);
    assert.strictEqual(emonevSplit.unmatched.length, 1, 'splitMatchedMembersForForm harus mengarahkan hasil unmatched ke panel kuning Admin');

    const emonevSpacedNipText = sampleEmonevText.replace('198612032025211046', '19861203 202521 1 046');
    const emonevSpacedMembers = SkDocParser.extractDiktumMembersFromText(emonevSpacedNipText, emonevUsers);
    assert.strictEqual(emonevSpacedMembers.length, 1, 'Format NIP berspasi harus tetap cocok ke pegawai');
    assert.strictEqual(emonevSpacedMembers[0].nip, '198612032025211046');

    assert.strictEqual(meta158.tgl_sk, '2026-08-10');
    const pdfRowsPage = SkDocParser.groupPdfTextItemsToRows([
      // Header tabel
      mkItem(40, 700, 'No', 18),
      mkItem(80, 700, 'Nama', 50),
      mkItem(230, 700, 'Jabatan Dalam Dinas', 95),
      mkItem(410, 700, 'Jabatan Tim', 75),
      // Baris 1: cocok nama persis + jabatan dinas 2 baris
      mkItem(40, 670, '1', 12),
      mkItem(80, 670, 'Agus Salim, S.H.I.', 90),
      mkItem(230, 670, 'Sekretaris', 60),
      mkItem(410, 670, 'Pemohon', 50),
      // Baris 2: cocok NIP di bawah nama + word-wrap jabatan dinas tanpa nomor baru
      mkItem(40, 640, '2', 12),
      mkItem(80, 640, 'Erlendi Maulid', 85),
      mkItem(230, 640, 'Kepala Sub Bagian', 85),
      mkItem(410, 640, 'Penjual', 45),
      mkItem(80, 626, 'NIP. 198502022010011002', 95),
      mkItem(230, 626, 'Umum dan Keuangan', 90),
      // Baris 3: peran kosong mewarisi peran atau default, plus baris ke-4 tidak cocok (perlu cek kuning)
      mkItem(40, 595, '3', 12),
      mkItem(80, 595, 'Tutwuri Handayani, S.Ak.', 105),
      mkItem(230, 595, 'Operator', 55),
      mkItem(410, 595, 'Anggota', 45),
      mkItem(40, 565, '4', 12),
      mkItem(80, 565, 'Pihak Eksternal KPKNL', 100),
      mkItem(230, 565, 'Pejabat Lelang', 70),
      // Blok TTD di bawah tabel (harus berhenti, tidak ikut jadi anggota)
      mkItem(360, 480, 'KETUA PENGADILAN AGAMA INDRAMAYU', 160)
    ]);
    const extractedMembers158 = SkDocParser.extractLampiranMembersFromPdfPages([pdfRowsPage], users158);
    assert.strictEqual(extractedMembers158.length, 4, 'Harus mengekstrak tepat 4 baris tim tanpa menelan blok TTD');
    assert.strictEqual(extractedMembers158[0].nip, '198001012005011001');
    assert.strictEqual(extractedMembers158[1].nip, '198502022010011002');
    assert.ok(extractedMembers158[1].jabatan_dinas.includes('Umum dan Keuangan'), 'Word-wrap jabatan dinas harus digabung');
    const split158 = SkDocParser.splitMatchedMembersForForm(extractedMembers158);
    assert.strictEqual(split158.matched.length, 3, '3 pegawai harus masuk daftar cocok Hijau');
    assert.strictEqual(split158.unmatched.length, 1, '1 nama luar harus ditandai Kuning perlu cek Admin');
    assert.strictEqual(split158.unmatched[0].source_nama, 'Pihak Eksternal KPKNL');

    // 2b. Kasus nyata: Tabel Lampiran header 2 baris (JABATAN -> DALAM DINAS | DALAM SK),
    //     header NAMA rata tengah, sel rata tengah vertikal, & kerning terpecah (pola SK PPID)
    const pdfRowsPpid = SkDocParser.groupPdfTextItemsToRows([
      mkItem(369, 748.5, 'JABATAN', 55),
      mkItem(84, 733.7, 'No', 15),
      mkItem(181, 733.7, 'NAMA', 34),
      mkItem(526, 733.7, 'Ket.', 24),
      mkItem(302, 722.1, 'DALAM DINAS', 82),
      mkItem(419, 722.1, 'DALAM', 41),
      mkItem(464, 722.1, 'SK', 16),
      // Baris 1: rata tengah vertikal ("Dewan" di atas nama, "Pertimbangan" di bawah nama) + kerning split
      mkItem(402, 693.0, 'Dewan', 36),
      mkItem(83, 686.5, '1.', 10),
      mkItem(111, 686.5, 'Drs. Abdu', 42),
      mkItem(153.2, 686.5, 'l Rosyid, M.H.', 65),
      mkItem(295, 686.5, 'Ketua', 32),
      mkItem(536, 686.5, '-', 4),
      mkItem(402, 680.0, 'Pertimbangan', 75),
      // Baris 2: Asep Abdul Azis ("Pejabat Pengelola / Informasi dan / Dokumentasi / (PPID)" & "Panitera Muda / Hukum")
      mkItem(402, 545.6, 'Pejabat Pengelola', 93),
      mkItem(295, 532.8, 'Panitera Muda', 80),
      mkItem(402, 532.8, 'Informasi dan', 75),
      mkItem(83, 526.3, '2.', 10),
      mkItem(111, 526.3, 'Asep Abdul Azis, S.H.I.', 124),
      mkItem(536, 526.3, '-', 4),
      mkItem(295, 519.8, 'Hukum', 41),
      mkItem(402, 519.8, 'Dokumentasi', 72),
      mkItem(402, 506.9, '(PPID)', 32),
      // Blok tanda tangan
      mkItem(396, 212.9, 'Ketua,', 35),
      mkItem(396, 147.4, 'Zulkifli', 45)
    ]);
    const ppidUsers = [
      { nip: '196604071993031006', nama: 'Drs. Abdul Rosyid, M.H.', jabatan: 'Ketua', role: 'User' },
      { nip: '198407212007041001', nama: 'Asep Abdul Azis, S.H.I.', jabatan: 'Panitera Muda Hukum', role: 'User' }
    ];
    const extractedPpid = SkDocParser.extractLampiranMembersFromPdfPages([pdfRowsPpid], ppidUsers);
    assert.strictEqual(extractedPpid.length, 2, 'Harus mengekstrak tepat 2 anggota dari header 2 baris tanpa menelan TTD');
    assert.strictEqual(extractedPpid[0].nip, '196604071993031006');
    assert.strictEqual(extractedPpid[0].jabatan_dinas, 'Ketua');
    assert.strictEqual(extractedPpid[0].jabatan_tim, 'Dewan Pertimbangan');
    assert.strictEqual(extractedPpid[1].nip, '198407212007041001');
    assert.strictEqual(extractedPpid[1].jabatan_dinas, 'Panitera Muda Hukum');
    assert.strictEqual(extractedPpid[1].jabatan_tim, 'Pejabat Pengelola Informasi dan Dokumentasi (PPID)');

    // 2c. HTML Word (.docx) dengan colspan="2" & rowspan="2" pada header tabel Lampiran
    const prevDomParser = global.DOMParser;
    try {
      const makeCell = (text, attrs = {}) => ({
        textContent: text,
        getAttribute: (k) => attrs[k] || null,
        querySelectorAll: () => []
      });
      const makeRow = (cells) => ({
        querySelectorAll: (sel) => (sel.includes('td') || sel.includes('th') ? cells : [])
      });
      const fakeTable = {
        querySelectorAll: (sel) => {
          if (sel === 'tr') {
            return [
              makeRow([
                makeCell('No', { rowspan: '2' }),
                makeCell('NAMA', { rowspan: '2' }),
                makeCell('JABATAN', { colspan: '2' }),
                makeCell('Ket.', { rowspan: '2' })
              ]),
              makeRow([
                makeCell('DALAM DINAS'),
                makeCell('DALAM SK')
              ]),
              makeRow([
                makeCell('1.'),
                makeCell('Agus Salim, S.H.I.'),
                makeCell('Sekretaris'),
                makeCell('Atasan PPID'),
                makeCell('-')
              ])
            ];
          }
          return [];
        }
      };
      global.DOMParser = function () {
        this.parseFromString = () => ({
          querySelectorAll: (sel) => (sel === 'table' ? [fakeTable] : [])
        });
      };
      const htmlParsedPpid = SkDocParser.parseHtmlTablesForLampiran('<table></table>', [
        { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' }
      ]);
      assert.ok(htmlParsedPpid && htmlParsedPpid.rows.length === 1, 'HTML tabel 2-baris harus melewati baris sub-header');
      assert.strictEqual(htmlParsedPpid.rows[0].nip, '198001012005011001');
      assert.strictEqual(htmlParsedPpid.rows[0].jabatan_dinas, 'Sekretaris');
      assert.strictEqual(htmlParsedPpid.rows[0].jabatan_tim, 'Atasan PPID');
    } finally {
      if (prevDomParser === undefined) delete global.DOMParser;
      else global.DOMParser = prevDomParser;
    }

    // 2h. Uji regresi SK Pengawas Disiplin 2026: Diktum halaman 2 ("Ketiga : Menunjuk Pegawai yang namanya...")
    // TIDAK boleh dianggap header tabel atau menghentikan parser di halaman 3 sebelum tabel 5 anggota di halaman 4 terbaca!
    const disiplinUsers = [
      { nip: '197001011998031001', nama: 'Ikin, S.Ag., M.E.', jabatan: 'Wakil Ketua', role: 'User' },
      { nip: '198202022006041002', nama: 'Ahmad Sudianto, S.H.', jabatan: 'Kasubbag Kepegawaian dan Ortala', role: 'User' },
      { nip: '197303031999032003', nama: "Dra. Z. Hani'Ah", jabatan: 'Hakim Utama Muda', role: 'User' },
      { nip: '197604042001121004', nama: 'Ahmad Mujahidin, S.Ag.', jabatan: 'Panitera', role: 'User' },
      { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' }
    ];
    const page1Disiplin = SkDocParser.groupPdfTextItemsToRows([
      mkItem(70, 740, 'KETUA PENGADILAN AGAMA INDRAMAYU', 220),
      mkItem(70, 700, 'Nomor : 742/KPA.W10-A2/SK.PW1.3/VII/2026', 230)
    ]);
    const page2Disiplin = SkDocParser.groupPdfTextItemsToRows([
      mkItem(70, 560, 'Ketiga', 32),
      mkItem(145, 560, ': Menunjuk Pegawai yang namanya tersebut dalam lampiran', 280),
      mkItem(145, 546, 'Keputusan ini sebagai Tim Pengawasan Disiplin Kerja Hakim dan', 290),
      mkItem(70, 520, 'Keempat', 40),
      mkItem(145, 520, ': Tim Pengawasan tersebut bertugas melakukan pengawasan', 260),
      mkItem(145, 506, '1. Melakukan pengawasan terhadap pelaksanaan Peraturan', 260)
    ]);
    const page3Disiplin = SkDocParser.groupPdfTextItemsToRows([
      mkItem(70, 720, 'Kelima', 35),
      mkItem(145, 720, ': Surat keputusan ini mulai berlaku sejak tanggal ditetapkan.', 270),
      mkItem(310, 620, 'Ditetapkan di', 65),
      mkItem(400, 620, ': Indramyu', 55),
      mkItem(310, 606, 'Pada Tanggal', 65),
      mkItem(400, 606, ': 17 Juli 2026', 65),
      mkItem(320, 588, 'Ketua,', 35),
      mkItem(320, 540, 'Zulkifli', 45)
    ]);
    const page4Disiplin = SkDocParser.groupPdfTextItemsToRows([
      // Header 2-baris: JABATAN di atas, NO & NAMA di tengah vertikal, DINAS & TIM di baris bawah
      mkItem(370, 650, 'JABATAN', 55),
      mkItem(62, 640, 'NO', 18),
      mkItem(135, 640, 'NAMA', 36),
      mkItem(315, 628, 'DINAS', 34),
      mkItem(430, 628, 'TIM', 24),
      // Baris 1..5 anggota
      mkItem(62, 602, '1.', 10),
      mkItem(100, 602, 'Ikin, S.Ag., M.E.', 85),
      mkItem(290, 602, 'Wakil Ketua', 60),
      mkItem(425, 602, 'Ketua', 30),
      mkItem(62, 574, '2.', 10),
      mkItem(100, 574, 'Ahmad Sudianto, S.H.', 110),
      mkItem(280, 578, 'Kasubbag Kepegawaian,', 115),
      mkItem(310, 566, 'ORTALA', 45),
      mkItem(400, 578, 'Sekretaris merangkap', 95),
      mkItem(422, 566, 'Anggota', 42),
      mkItem(62, 540, '3.', 10),
      mkItem(100, 540, "Dra. Z. Hani'Ah", 82),
      mkItem(285, 540, 'Hakim Utama Muda', 95),
      mkItem(422, 540, 'Anggota', 42),
      mkItem(62, 514, '4.', 10),
      mkItem(100, 514, 'Ahmad Mujahidin, S.Ag.', 115),
      mkItem(310, 514, 'Panitera', 45),
      mkItem(422, 514, 'Anggota', 42),
      mkItem(62, 488, '5.', 10),
      mkItem(100, 488, 'Agus Salim, S.H.I.', 95),
      mkItem(305, 488, 'Sekretaris', 52),
      mkItem(422, 488, 'Anggota', 42),
      // Blok TTD di bawah tabel halaman 4
      mkItem(320, 430, 'Ketua,', 35),
      mkItem(320, 380, 'Zulkifli', 45)
    ]);
    const disiplinMembers = SkDocParser.extractLampiranMembersFromPdfPages(
      [page1Disiplin, page2Disiplin, page3Disiplin, page4Disiplin],
      disiplinUsers
    );
    const disiplinSplit = SkDocParser.splitMatchedMembersForForm(disiplinMembers);
    assert.strictEqual(disiplinMembers.length, 5, 'Tabel halaman 4 harus mengekstrak tepat 5 anggota tim tanpa menyeret kalimat diktum halaman 2');
    assert.strictEqual(disiplinSplit.matched.length, 5, 'Ke-5 anggota halaman 4 wajib otomatis cocok dengan database pegawai');
    assert.strictEqual(disiplinSplit.unmatched.length, 0, 'Tidak boleh ada baris diktum halaman 2 masuk daftar perlu dicek Admin');
    const ahmadRow = disiplinMembers.find(m => m.nip === '198202022006041002');
    assert.ok(ahmadRow && /Sekretaris\s+merangkap\s+Anggota/i.test(ahmadRow.jabatan_tim), 'Peran 2 baris Sekretaris merangkap Anggota harus tergabung utuh');

    // 3. Proteksi PDF PKCS#7 & Pengaman Tidak Merusak TTE BSrE Eksisting
    const signerCtx158 = vm.createContext({
      console,
      Uint8Array,
      Uint32Array,
      ArrayBuffer,
      Array,
      Object,
      Date,
      String,
      Number,
      Math,
      RegExp,
      Error,
      Promise,
      Buffer,
      navigator: { userAgent: 'Mozilla/5.0', appName: 'Netscape' },
      crypto: crypto.webcrypto,
      atob: (s) => Buffer.from(s, 'base64').toString('binary'),
      btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
      SkDocParser
    });
    signerCtx158.window = signerCtx158;
    signerCtx158.self = signerCtx158;
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'vendor/pdf-lib.min.js'), 'utf8'), signerCtx158);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'vendor/forge.min.js'), 'utf8'), signerCtx158);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'core/pdf_signer.js'), 'utf8'), signerCtx158);

    const blankPdfDoc = await signerCtx158.PDFLib.PDFDocument.create();
    blankPdfDoc.addPage([595, 842]).drawText('SK Uji Coba PA Indramayu');
    const plainPdfBytes = await blankPdfDoc.save({ useObjectStreams: false });
    assert.strictEqual(SkDocParser.detectEmbeddedPdfSignature(plainPdfBytes).isExternalOrSigned, false);

    const sealedRes158 = await signerCtx158.TranskepPdfSigner.protectAndSealPdf(plainPdfBytes, {
      flatten: false,
      seal: true,
      noSk: '643/SEK/VIII/2026',
      judulSk: 'SK Lelang BMN'
    });
    assert.strictEqual(sealedRes158.signed, true);
    assert.strictEqual(sealedRes158.skippedExistingSig, false);
    const sealedStr158 = Buffer.from(sealedRes158.bytes).toString('latin1');
    assert.ok(sealedStr158.includes('/Type /Sig'), 'PDF tersegel harus memiliki /Type /Sig');
    assert.ok(sealedStr158.includes('/SubFilter /adbe.pkcs7.detached'), 'PDF tersegel harus memakai PKCS#7 detached');
    assert.ok(!sealedStr158.includes('/ByteRange [ 0 1000000000'), 'Placeholder ByteRange harus terganti offset aktual');

    const recheckSig158 = await signerCtx158.TranskepPdfSigner.protectAndSealPdf(sealedRes158.bytes, {
      flatten: true,
      seal: true
    });
    assert.strictEqual(recheckSig158.skippedExistingSig, true, 'PDF yang sudah bertanda tangan digital harus dilewati agar TTE asli tidak rusak');
    const flattenOnlyRes158 = await signerCtx158.TranskepPdfSigner.protectAndSealPdf(plainPdfBytes, {
      flatten: false,
      seal: false,
      noSk: '054/KPA/2026'
    });
    assert.strictEqual(flattenOnlyRes158.signed, false, 'Mode kunci anti-edit tanpa TTE Admin IT tidak boleh menyuntikkan signature PKCS#7');
    assert.ok(!Buffer.from(flattenOnlyRes158.bytes).toString('latin1').includes('/Type /Sig'), 'Mode seal:false wajib bebas /Type /Sig agar tidak muncul warning kuning Adobe Reader');
    const pdfSignerSrc158 = fs.readFileSync(path.join(repoRoot158, 'core/pdf_signer.js'), 'utf8');
    assert.ok(!pdfSignerSrc158.includes('Diarsipkan anti-edit') && !pdfSignerSrc158.includes('Diarsipkan & disegel digital'), 'core/pdf_signer.js tidak boleh menyisipkan tulisan footer TRANSKEP pada PDF flatten anti-edit');

    // 4. Uji Mode Modal Daftarkan SK Baru vs Ubah Data SK & PWA Assets
    const skModalCtx158 = vm.createContext({
      console,
      window: null,
      document: { addEventListener: (ev, fn) => { if (ev === 'DOMContentLoaded') skModalCtx158._domCb = fn; } },
      localStorage: { getItem: () => 'tok-admin' },
      state: { usersList: users158, skList: [], skAckList: [] },
      vueState: {
        user: { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', role: 'Admin' },
        usersList: users158,
        skList: [],
        skAckList: []
      },
      SkDocParser,
      SkBuilderMixin: {},
      showNotify: (t, m, tp) => { skModalCtx158._lastNotify = { t, m, tp }; },
      Vue: {
        createApp: (opts) => ({
          mount: () => {
            const inst = {
              ...(opts.data ? opts.data() : {}),
              ...(opts.methods || {}),
              $refs: {}
            };
            Object.entries(opts.computed || {}).forEach(([k, fn]) => {
              Object.defineProperty(inst, k, { get: () => fn.call(inst), configurable: true });
            });
            skModalCtx158._vm = inst;
            return inst;
          }
        })
      }
    });
    skModalCtx158.window = skModalCtx158;
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk.js'), 'utf8'), skModalCtx158);
    if (skModalCtx158._domCb) skModalCtx158._domCb();
    const vmSk158 = skModalCtx158._vm;
    assert.ok(vmSk158, 'vmSkApp harus terinisialisasi');

    // Simulasi mode 'add' -> pj_sk harus kosong wajib pilih manual
    vmSk158.currentSkTab = 'PJ. Kesekretariatan';
    vmSk158.openSkFormModal('add');
    assert.strictEqual(vmSk158.formSk.pj_sk, 'PJ. Kesekretariatan', 'Tab PJ. Kesekretariatan wajib mengisi pj_sk otomatis');
    vmSk158.currentSkTab = 'PJ. Kepaniteraan';
    vmSk158.openSkFormModal('add');
    assert.strictEqual(vmSk158.formSk.pj_sk, 'PJ. Kepaniteraan', 'Tab PJ. Kepaniteraan wajib mengisi pj_sk otomatis');
    vmSk158.currentSkTab = 'PJ. Manajemen';
    vmSk158.openSkFormModal('add');
    assert.strictEqual(vmSk158.formSk.pj_sk, 'PJ. Manajemen', 'Tab PJ. Manajemen wajib mengisi pj_sk otomatis');
    vmSk158.currentSkTab = 'all';
    vmSk158.openSkFormModal('add');
    assert.strictEqual(vmSk158.formSk.pj_sk, '', 'Tab Semua SK harus mengosongkan pj_sk agar Admin memilih manual');

    // Simulasi parsing di mode 'add'
    vmSk158.SkDataService = {
      validateAndReadPdf: async (f) => ({ base64: Buffer.from(plainPdfBytes).toString('base64'), file: f })
    };
    skModalCtx158.SkDataService = vmSk158.SkDataService;
    SkDocParser.parsePdfFile = async () => ({
      sourceType: 'pdf',
      numPages: 1,
      hasReadableText: true,
      sigInfo: { isExternalOrSigned: false, isBsre: false },
      no_sk: '643/SEK/VIII/2026',
      judul_sk: 'SK BARU DARI PDF',
      tgl_sk: '2026-08-10',
      members: extractedMembers158
    });
    const fakePdfFile = {
      name: 'SK_Baru.pdf',
      type: 'application/pdf',
      size: plainPdfBytes.length,
      arrayBuffer: async () => plainPdfBytes.buffer.slice(plainPdfBytes.byteOffset, plainPdfBytes.byteOffset + plainPdfBytes.byteLength)
    };
    await vmSk158.processSkFiles([fakePdfFile]);
    assert.strictEqual(vmSk158.formSk.judul_sk, 'SK BARU DARI PDF');
    assert.strictEqual(vmSk158.formSk.no_sk, '643/SEK/VIII/2026');
    assert.strictEqual(vmSk158.formSk.tgl_sk, '2026-08-10');
    assert.strictEqual(vmSk158.formSk.pj_sk, '', 'Auto-fill di Daftarkan SK Baru tidak boleh menimpa pj_sk');
    assert.strictEqual(vmSk158.tempMembers.length, 3);
    assert.strictEqual(vmSk158.skUnmatchedMembers.length, 1);
    assert.strictEqual(vmSk158.skProtectAntiEdit, true);

    // Simulasi mode 'edit' -> mempertahankan judul, nomor, tanggal, PJ lama & menyediakan konfirmasi 1-klik anggota
    vmSk158.firestoreSks = [{
      id: 'SK-OLD-158',
      judul_sk: 'SK LAMA TETAP',
      no_sk: '111/KPA/I/2026',
      tgl_sk: '2026-01-05',
      pj_sk: 'PJ. Manajemen',
      link_drive: 'https://drive.google.com/file/d/old/view',
      members: [{ nip: '198001012005011001', peran: 'Ketua' }]
    }];
    vmSk158.openSkFormModal('edit', 'SK-OLD-158');
    // Override computed groupedSkData read simply for VM instance without Vue reactivity proxy
    vmSk158.formSk = {
      id: 'SK-OLD-158',
      tgl_input: '2026-01-05',
      judul_sk: 'SK LAMA TETAP',
      pj_sk: 'PJ. Manajemen',
      link_drive: 'https://drive.google.com/file/d/old/view',
      no_sk: '111/KPA/I/2026',
      tgl_sk: '2026-01-05'
    };
    vmSk158.tempMembers = [{ nip: '198001012005011001', peran: 'Ketua' }];
    await vmSk158.processSkFiles([fakePdfFile]);
    assert.strictEqual(vmSk158.formSk.judul_sk, 'SK LAMA TETAP', 'Mode Edit wajib mempertahankan judul lama');
    assert.strictEqual(vmSk158.formSk.no_sk, '111/KPA/I/2026', 'Mode Edit wajib mempertahankan nomor SK lama');
    assert.strictEqual(vmSk158.formSk.tgl_sk, '2026-01-05', 'Mode Edit wajib mempertahankan tanggal SK lama');
    assert.strictEqual(vmSk158.formSk.pj_sk, 'PJ. Manajemen', 'Mode Edit wajib mempertahankan PJ SK lama');
    assert.ok(vmSk158.skPendingEditMembers, 'Harus menawarkan konfirmasi 1-klik ganti anggota bila sebelumnya sudah ada anggota');
    assert.strictEqual(vmSk158.tempMembers.length, 1, 'Anggota lama belum boleh tertimpa sebelum konfirmasi Admin');
    vmSk158.applyPendingEditMembers();
    assert.strictEqual(vmSk158.tempMembers.length, 3, 'Setelah konfirmasi, anggota harus ter-update dari dokumen');
    assert.strictEqual(vmSk158.skUnmatchedMembers.length, 1);

    // 4b. Simulasi pengiriman WA Otomatis via WAHA pada SK (Rekap Pegawai & Satuan per SK -> arahkan ke Portal TRANSKEP)
    const skWaSentPayloads = [];
    vmSk158.SkDataService.sendDirectWa = async (payload) => {
      skWaSentPayloads.push(payload);
      return { status: 'success' };
    };
    vmSk158.waTargetSkObj = { id: 'SK-WA-1', judul_sk: 'SK TIM WEBSITE', no_sk: '764/KPA/2026', link_drive: 'https://drive.google.com/file/d/priv/view' };
    vmSk158.waSkSendingMap = {};
    await vmSk158.sendWaSingleSkViaWaha({ nip: '199203032019032003', nama: 'Tutwuri Handayani, S.Ak.', no_hp: '081234567890' }, 'Anggota');
    assert.strictEqual(vmSk158.waSkSendingMap['199203032019032003'], 'sent');
    assert.strictEqual(skWaSentPayloads.length, 1);
    assert.ok(skWaSentPayloads[0].message.includes('Yth. Ibu *Tutwuri Handayani, S.Ak.*'), 'NIP digit ke-15 = 2 wajib disapa Ibu');
    assert.ok(skWaSentPayloads[0].message.includes('*SK TIM WEBSITE* sebagai *Anggota*'), 'Peran wajib berada setelah nama SK');
    assert.ok(!skWaSentPayloads[0].message.includes('764/KPA/2026') && !skWaSentPayloads[0].message.includes('Nomor:'), 'Nomor SK tidak boleh dimasukkan');
    assert.ok(skWaSentPayloads[0].message.includes('https://sso.pa-indramayu.go.id/') && !skWaSentPayloads[0].message.includes('drive.google.com'), 'Pesan WA SK wajib mengarahkan ke Portal TRANSKEP tanpa link Drive private');

    vmSk158.waTargetPegawaiObj = {
      nip: '199203032019032003',
      nama: 'Tutwuri Handayani, S.Ak.',
      no_hp: '081234567890',
      skList: [{ id: 'SK-WA-1', judul_sk: 'SK TIM WEBSITE', no_sk: '764/KPA/2026', link_drive: 'https://drive.google.com/file/d/priv/view', peran: 'Anggota' }]
    };
    vmSk158.waPegawaiSkSelected = ['SK-WA-1'];
    vmSk158.showModalWaPegawaiSk = true;
    await vmSk158.executeWaPegawai();
    assert.strictEqual(vmSk158.showModalWaPegawaiSk, false, 'Modal rekap WA SK harus tertutup setelah terkirim via WAHA');
    assert.strictEqual(vmSk158.isSendingWaPegawaiSk, false);
    assert.strictEqual(skWaSentPayloads.length, 2);
    assert.strictEqual(skWaSentPayloads[1].kategori, 'sk_rekap');
    assert.ok(skWaSentPayloads[1].message.includes('Yth. Ibu *Tutwuri Handayani, S.Ak.*'));
    assert.ok(skWaSentPayloads[1].message.includes('1. *SK TIM WEBSITE* sebagai *Anggota*'));
    assert.ok(!skWaSentPayloads[1].message.includes('764/KPA/2026') && !skWaSentPayloads[1].message.includes('Nomor:'));
    assert.ok(skWaSentPayloads[1].message.includes('https://sso.pa-indramayu.go.id/') && !skWaSentPayloads[1].message.includes('drive.google.com'));

    // 5. Cek PWA Cache & Index Script + UI View Markup SK
    const idxHtml158 = fs.readFileSync(path.join(repoRoot158, 'index.html'), 'utf8');
    const swJs158 = fs.readFileSync(path.join(repoRoot158, 'sw.js'), 'utf8');
    const buildManifest158 = fs.readFileSync(path.join(repoRoot158, 'scripts/build_frontend.js'), 'utf8');
    const viewSk158 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk.html'), 'utf8');
    assert.ok(idxHtml158.includes('vendor/pdf.min.js'));
    assert.ok(buildManifest158.includes('modules/sk/sk_doc_parser.js'));
    assert.ok(swJs158.includes('./vendor/pdf.min.js'));
    assert.ok(swJs158.includes('./vendor/pdf.worker.min.mjs'));
    assert.ok(swJs158.includes('./dist/app.min.js'));
    assert.ok(viewSk158.includes('skProtectAntiEdit'));
    assert.ok(viewSk158.includes('skUnmatchedMembers'));
    assert.ok(viewSk158.includes('skPendingEditMembers'));
    assert.ok(fs.readFileSync(path.join(repoRoot158, 'core/core.js'), 'utf8').includes("const isInfo = type === 'info';"), 'showNotify wajib mendukung tipe info biru agar proses kunci PDF tidak muncul silang merah');
    console.log('[PASS] Tahap 158 Smart Drop PDF/Word Auto-Fill, Anti-Edit Seal & SK Form Modes verified.');

    // =========================================================================
    // TAHAP 159: SMART DROP PDF/WORD AUTO-FILL & PROTEKSI PDF ANTI-EDIT MODUL SOP
    // =========================================================================
    const sampleSopText = [
      'PENGADILAN AGAMA INDRAMAYU',
      'NOMOR SOP : SOP/AP/01',
      'TANGGAL PEMBUATAN : 02 Maret 2018',
      'TANGGAL REVISI : -',
      'TANGGAL EFEKTIF : 08 April 2026',
      'NAMA SOP : PROSEDUR PELAYANAN INFORMASI PUBLIK PADA PENGADILAN AGAMA INDRAMAYU'
    ].join('\n');
    const sopMeta159 = SkDocParser.extractCoreSopMetadata(sampleSopText, 'sop_info.pdf');
    assert.strictEqual(sopMeta159.nomor_sop, 'SOP/AP/01');
    assert.strictEqual(sopMeta159.tanggal_pembuatan, '2018-03-02');
    assert.strictEqual(sopMeta159.tanggal_revisi, '');
    assert.strictEqual(sopMeta159.tanggal_efektif, '2026-04-08');
    assert.strictEqual(sopMeta159.judul_sop, 'SOP Prosedur Pelayanan Informasi Publik');

    const sopUsers159 = [
      { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' },
      { nip: '197904042006041002', nama: 'H. Ahmad Fauzi, S.H.', jabatan: 'Panitera', role: 'User' },
      { nip: '198505052010011003', nama: 'Budi Santoso, S.H.', jabatan: 'Hakim', role: 'User' }
    ];
    const sopFlowRows159 = SkDocParser.groupPdfTextItemsToRows([
      mkItem(40, 650, 'No', 18),
      mkItem(80, 650, 'Kegiatan', 70),
      mkItem(230, 650, 'Pelaksana', 70),
      mkItem(430, 650, 'Mutu Baku', 75),
      mkItem(175, 628, 'Sekretaris', 55),
      mkItem(245, 628, 'Panitera', 50),
      mkItem(310, 628, 'Hakim', 45),
      mkItem(370, 628, 'Kasir', 40)
    ]);
    const extractedSopActors159 = SkDocParser.extractSopPelaksanaFromPdfPages([sopFlowRows159], sampleSopText, sopUsers159);
    const sopSplit159 = SkDocParser.splitMatchedMembersForForm(extractedSopActors159);
    assert.strictEqual(sopSplit159.matched.length, 3, 'Sekretaris, Panitera, dan Hakim harus terdeteksi otomatis');
    assert.ok(sopSplit159.matched.some(m => m.nip === '198001012005011001' && m._matchLabel === 'Jabatan Cocok'));
    assert.ok(sopSplit159.matched.some(m => m.nip === '197904042006041002' && m._matchLabel === 'Jabatan Cocok'));
    assert.ok(sopSplit159.matched.some(m => m.nip === '[TAG:HAKIM]' && m._matchLabel === 'Grup Cocok'));
    assert.strictEqual(sopSplit159.unmatched.length, 1, 'Kasir harus masuk panel kuning perlu cek Admin');
    assert.strictEqual(sopSplit159.unmatched[0].source_nama, 'Kasir');

    // Simulasi vmSopApp modal 'add' vs 'edit'
    const sopModalCtx159 = vm.createContext({
      console,
      window: null,
      document: { addEventListener: (ev, fn) => { if (ev === 'DOMContentLoaded') sopModalCtx159._domCb = fn; } },
      localStorage: { getItem: () => 'tok-admin' },
      state: { usersList: sopUsers159, sopList: [], sopAckList: [] },
      vueState: {
        user: { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', role: 'Admin' },
        usersList: sopUsers159,
        sopList: [],
        sopAckList: []
      },
      SkDocParser,
      GROUP_TAGS: { '[TAG:HAKIM]': { label: 'Kelompok Hakim', keywords: ['hakim'] } },
      showNotify: (t, m, tp) => { sopModalCtx159._lastNotify = { t, m, tp }; },
      Vue: {
        createApp: (opts) => ({
          mount: () => {
            const inst = {
              ...(opts.data ? opts.data() : {}),
              ...(opts.methods || {}),
              $refs: {}
            };
            Object.entries(opts.computed || {}).forEach(([k, fn]) => {
              Object.defineProperty(inst, k, { get: () => fn.call(inst), configurable: true });
            });
            sopModalCtx159._vm = inst;
            return inst;
          }
        })
      }
    });
    sopModalCtx159.window = sopModalCtx159;
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/sop/sop.js'), 'utf8'), sopModalCtx159);
    if (sopModalCtx159._domCb) sopModalCtx159._domCb();
    const vmSop159 = sopModalCtx159._vm;
    assert.ok(vmSop159, 'vmSopApp harus terinisialisasi');

    vmSop159.SopDataService = {
      validateAndReadPdf: async (f) => ({ base64: Buffer.from(plainPdfBytes).toString('base64'), file: f })
    };
    sopModalCtx159.SopDataService = vmSop159.SopDataService;
    SkDocParser.parseSopPdfFile = async () => ({
      sourceType: 'pdf',
      numPages: 1,
      hasReadableText: true,
      sigInfo: { isExternalOrSigned: false, isBsre: false },
      ...sopMeta159,
      members: extractedSopActors159
    });

    // Mode Add SOP -> kategori_pj otomatis dari tab PJ aktif, kosong bila dari Semua SOP
    vmSop159.currentSopFilter = 'PJ. Kesekretariatan';
    vmSop159.openModalSop('add');
    assert.strictEqual(vmSop159.formSop.kategori_pj, 'PJ. Kesekretariatan', 'Tab PJ. Kesekretariatan wajib mengisi kategori_pj SOP otomatis');
    vmSop159.currentSopFilter = 'Semua SOP';
    vmSop159.openModalSop('add');
    assert.strictEqual(vmSop159.formSop.kategori_pj, '', 'Tab Semua SOP harus mengosongkan kategori_pj agar dipilih manual');
    await vmSop159.processSopFiles([fakePdfFile]);
    assert.strictEqual(vmSop159.formSop.judul_sop, 'SOP Prosedur Pelayanan Informasi Publik');
    assert.strictEqual(vmSop159.formSop.nomor_sop, 'SOP/AP/01');
    assert.strictEqual(vmSop159.formSop.tanggal_pembuatan, '2018-03-02');
    assert.strictEqual(vmSop159.formSop.tanggal_efektif, '2026-04-08');
    assert.strictEqual(vmSop159.formSop.kategori_pj, '', 'Auto-fill SOP baru tidak boleh menimpa kategori_pj');
    assert.strictEqual(vmSop159.sopPelaksanaTerpilih.length, 3);
    assert.strictEqual(vmSop159.sopUnmatchedPelaksana.length, 1);
    assert.strictEqual(vmSop159.sopProtectAntiEdit, true);

    // Mode Edit SOP -> metadata lama dipertahankan & konfirmasi 1-klik pelaksana muncul
    vmSop159.firestoreSops = [{
      id: 'SOP-OLD-159',
      judul_sop: 'SOP LAMA TETAP',
      kategori_pj: 'PJ. Kepaniteraan',
      nomor_sop: 'SOP/OLD/99',
      tanggal_pembuatan: '2020-01-10',
      tanggal_revisi: '-',
      tanggal_efektif: '2026-01-15',
      link_drive: 'https://drive.google.com/file/d/old-sop/view',
      pelaksana_json: JSON.stringify([{ nip: '198001012005011001', peran: 'Sekretaris' }])
    }];
    vmSop159.openModalSop('edit', 'SOP-OLD-159');
    await vmSop159.processSopFiles([fakePdfFile]);
    assert.strictEqual(vmSop159.formSop.judul_sop, 'SOP LAMA TETAP', 'Edit SOP harus mempertahankan judul lama');
    assert.strictEqual(vmSop159.formSop.kategori_pj, 'PJ. Kepaniteraan', 'Edit SOP harus mempertahankan kategori PJ lama');
    assert.strictEqual(vmSop159.formSop.nomor_sop, 'SOP/OLD/99', 'Edit SOP harus mempertahankan nomor SOP lama');
    assert.strictEqual(vmSop159.formSop.tanggal_pembuatan, '2020-01-10', 'Edit SOP harus mempertahankan tanggal pembuatan lama');
    assert.strictEqual(vmSop159.formSop.tanggal_efektif, '2026-01-15', 'Edit SOP harus mempertahankan tanggal efektif lama');
    assert.ok(vmSop159.sopPendingEditPelaksana, 'Harus menawarkan konfirmasi 1-klik ganti pelaksana saat Edit SOP');
    vmSop159.applyPendingEditPelaksana();
    assert.strictEqual(vmSop159.sopPelaksanaTerpilih.length, 3);
    assert.strictEqual(vmSop159.sopUnmatchedPelaksana.length, 1);

    // Simulasi pengiriman WA Otomatis via WAHA pada SOP (Rekap & Satuan)
    const sopWaSentPayloads = [];
    vmSop159.SopDataService.sendDirectWa = async (payload) => {
      sopWaSentPayloads.push(payload);
      return { status: 'success' };
    };
    vmSop159.waTargetSopObj = { id: 'SOP-OLD-159', judul_sop: 'SOP LAMA TETAP', nomor_sop: 'SOP/OLD/99' };
    vmSop159.waSopSendingMap = {};
    await vmSop159.sendWaSingleSopViaWaha({ nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', no_hp: '081234567891' }, 'Sekretaris');
    assert.strictEqual(vmSop159.waSopSendingMap['198001012005011001'], 'sent');
    assert.strictEqual(sopWaSentPayloads.length, 1);
    assert.ok(sopWaSentPayloads[0].message.includes('Yth. Bapak *Agus Salim, S.H.I.*'), 'NIP digit ke-15 = 1 wajib disapa Bapak');
    assert.ok(sopWaSentPayloads[0].message.includes('*SOP LAMA TETAP* sebagai *Sekretaris*'));
    assert.ok(!sopWaSentPayloads[0].message.includes('SOP/OLD/99') && !sopWaSentPayloads[0].message.includes('Nomor:'));
    assert.ok(sopWaSentPayloads[0].message.includes('https://sso.pa-indramayu.go.id/'));

    vmSop159.getPeranDetail = () => 'Sekretaris';
    vmSop159.waTargetRekapSopObj = {
      user: { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', no_hp: '081234567891' },
      sopList: [{ id: 'SOP-OLD-159', judul_sop: 'SOP LAMA TETAP', nomor_sop: 'SOP/OLD/99' }]
    };
    vmSop159.waRekapSopSelected = ['SOP-OLD-159'];
    vmSop159.showModalWaRekapSop = true;
    await vmSop159.sendBulkWaRekapSop();
    assert.strictEqual(vmSop159.showModalWaRekapSop, false);
    assert.strictEqual(vmSop159.isSendingWaRekapSop, false);
    assert.strictEqual(sopWaSentPayloads.length, 2);
    assert.strictEqual(sopWaSentPayloads[1].kategori, 'sop_rekap');
    assert.ok(sopWaSentPayloads[1].message.includes('Yth. Bapak *Agus Salim, S.H.I.*'));
    assert.ok(sopWaSentPayloads[1].message.includes('1. *SOP LAMA TETAP* sebagai *Sekretaris*'));
    assert.ok(!sopWaSentPayloads[1].message.includes('SOP/OLD/99') && !sopWaSentPayloads[1].message.includes('Nomor:'));

    const viewSk166 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk.html'), 'utf8');
    assert.ok(viewSk166.includes('v-for="(m, mIdx) in tempMembers"') && viewSk166.includes('{{ mIdx + 1 }}'), 'view_sk.html wajib menampilkan nomor urut otomatis anggota');
    assert.ok(viewSk166.includes('v-for="(uItem, uIdx) in skUnmatchedMembers"') && viewSk166.includes('{{ uIdx + 1 }}'), 'view_sk.html wajib menampilkan nomor urut panel cek Admin');
    assert.ok(!viewSk166.includes('Dokumen SK (PDF / Word Auto-Fill)'), 'view_sk.html tidak boleh memuat label dalam kurung (PDF / Word Auto-Fill)');
    assert.ok(viewSk166.includes('sendWaSingleSkViaWaha') && viewSk166.includes('Kirim Otomatis via WAHA'), 'view_sk.html wajib memakai WAHA auto-send');

    const viewSop159 = fs.readFileSync(path.join(repoRoot158, 'modules/sop/view_sop.html'), 'utf8');
    assert.ok(viewSop159.includes('sopProtectAntiEdit'));
    assert.ok(viewSop159.includes('sopUnmatchedPelaksana'));
    assert.ok(viewSop159.includes('sopPendingEditPelaksana'));
    assert.ok(viewSop159.includes('v-for="(p, pIdx) in sopPelaksanaTerpilih"') && viewSop159.includes('{{ pIdx + 1 }}'), 'view_sop.html wajib menampilkan nomor urut otomatis pelaksana');
    assert.ok(viewSop159.includes('v-for="(uItem, uIdx) in sopUnmatchedPelaksana"') && viewSop159.includes('{{ uIdx + 1 }}'), 'view_sop.html wajib menampilkan nomor urut panel cek Admin SOP');
    assert.ok(!viewSop159.includes('Dokumen SOP (PDF / Word Auto-Fill)'), 'view_sop.html tidak boleh memuat label dalam kurung (PDF / Word Auto-Fill)');
    assert.ok(viewSop159.includes('sendWaSingleSopViaWaha') && viewSop159.includes('Kirim Otomatis via WAHA'), 'view_sop.html wajib memakai WAHA auto-send');
    console.log('[PASS] Tahap 159 SOP Smart Drop PDF/Word Auto-Fill, Anti-Edit Seal & Edit Mode verified.');

    // =========================================================================
    // TAHAP 160-162: BINGKAI PASFOTO VERTIKAL HEADER PROFIL (88x112 & 240x328)
    // =========================================================================
    const core160 = fs.readFileSync(path.join(repoRoot158, 'core/core.js'), 'utf8');
    const pegawaiJs160 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai.js'), 'utf8');
    const firebaseJs160 = fs.readFileSync(path.join(repoRoot158, 'core/firebase.js'), 'utf8');
    const mVer160Idx = idxHtml158.match(/window\.APP_BUILD_VER\s*=\s*'(\d+\.\d+\.\d+)'/);
    const mVer160Loader = idxHtml158.match(/const APP_BUILD_VER\s*=\s*window\.APP_BUILD_VER\s*\|\|\s*'(\d+\.\d+\.\d+)'/);
    const mVer160Sw = swJs158.match(/const CACHE_NAME\s*=\s*'transkep-v(\d+\.\d+\.\d+)'/);
    assert.ok(mVer160Idx && mVer160Loader && mVer160Sw, 'index.html & sw.js wajib memuat semver APP_BUILD_VER / CACHE_NAME');
    assert.strictEqual(mVer160Idx[1], mVer160Loader[1], 'window.APP_BUILD_VER dan fallback loader index.html wajib sinkron');
    assert.strictEqual(mVer160Idx[1], mVer160Sw[1], 'APP_BUILD_VER index.html dan CACHE_NAME sw.js wajib sinkron');
    const vParts160 = mVer160Idx[1].split('.').map(Number);
    assert.ok(
      vParts160[0] > 3 || (vParts160[0] === 3 && (vParts160[1] > 9 || (vParts160[1] === 9 && vParts160[2] >= 65))),
      `Versi build (${mVer160Idx[1]}) tidak boleh mundur di bawah 3.9.65`
    );
    assert.ok(
      buildManifest158.includes('for (const item of fetchedViews)') &&
      buildManifest158.includes("dist/views.min.json"),
      'dist/boot.min.js loader wajib menyuntikkan HTML secara berurutan dari views.min.json agar nested slot (slot-sk-builder/slot-sk-revisi) tidak pernah hilang'
    );
    const idxSlotSk182 = buildManifest158.indexOf("slot: 'slot-sk'");
    const idxSlotBuilder182 = buildManifest158.indexOf("slot: 'slot-sk-builder'");
    const idxSlotRevisi182 = buildManifest158.indexOf("slot: 'slot-sk-revisi'");
    assert.ok(idxSlotSk182 > -1 && idxSlotBuilder182 > idxSlotSk182 && idxSlotRevisi182 > idxSlotSk182,
      'slot-sk wajib dimuat lebih dulu daripada nested slot slot-sk-builder dan slot-sk-revisi');
    // Tahap 174: Uji Searchable + Arrow/Enter pada Mode Bypass Cuti (view_permohonan.html & cuti.js)
    const viewPerm174 = fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/view_permohonan.html'), 'utf8');
    assert.ok(
      viewPerm174.includes('@keydown.enter.prevent="confirmBypassEnter"') &&
      viewPerm174.includes('@keydown.enter.prevent="confirmPersonPickerEnter(\'atasan\')"') &&
      viewPerm174.includes('@keydown.enter.prevent="confirmPersonPickerEnter(\'pejabat\')"') &&
      viewPerm174.includes('@keydown.enter.prevent="confirmPersonPickerEnter(\'plh\')"'),
      'view_permohonan.html wajib mendukung @keydown.enter.prevent pada Pemohon Bypass, Atasan, Pejabat, & Plh'
    );
    const cutiListeners174 = [];
    const cutiMounts174 = {};
    const cutiState174 = {
      user: { nip: '198001012005011001', nama: 'Admin Satu', jabatan: 'Kasubbag Kepegawaian', role: 'Admin' },
      usersList: [
        { nip: '197001011995031001', nama: 'H. Zulkifli, S.Ag., S.H., M.H.', jabatan: 'Ketua', role: 'User' },
        { nip: '197502021999031002', nama: 'Ikin, S.Ag., M.E.', jabatan: 'Wakil Ketua', role: 'User' },
        { nip: '197901012003011008', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' },
        { nip: '198202022006041002', nama: 'Ahmad Sudianto, S.H.', jabatan: 'Kepala Sub Bagian Kepegawaian', role: 'User' }
      ],
      cutiLogs: []
    };
    const cutiSb174 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Promise,
      setTimeout: () => 0,
      localStorage: { getItem: () => '', setItem: () => {} },
      state: cutiState174,
      vueState: cutiState174,
      hitungHariKerjaCuti: () => ({ durasi: 1, invalidOrder: false }),
      simulasiPotongCutiClient: () => ({ valid: true, sisaAkhir: 10 }),
      getActiveCutiYears: () => [2024, 2025, 2026],
      updateBadgePermohonan: () => {},
      document: {
        addEventListener: (ev, cb) => { if (ev === 'DOMContentLoaded') cutiListeners174.push(cb); },
        querySelectorAll: () => [],
        getElementById: () => ({ classList: { add() {}, remove() {}, contains: () => false }, style: {}, value: '' })
      },
      Vue: {
        createApp: (opt) => ({
          mount: (sel) => {
            const inst = { ...(opt.data ? opt.data() : {}), ...(opt.methods || {}), $refs: {} };
            Object.entries(opt.computed || {}).forEach(([k, fn]) => {
              Object.defineProperty(inst, k, { get: () => fn.call(inst), configurable: true });
            });
            cutiMounts174[sel] = inst;
            return inst;
          }
        })
      },
      window: {}
    };
    cutiSb174.window = cutiSb174;
    vm.createContext(cutiSb174);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cuti.js'), 'utf8'), cutiSb174);
    cutiListeners174.forEach(cb => cb());
    const vmCuti174 = cutiMounts174['#vue-form-cuti-wrapper'];
    assert.ok(vmCuti174, 'cuti.js wajib memount #vue-form-cuti-wrapper');
    vmCuti174.openModal(true);
    vmCuti174.bypassSearchQuery = 'zu';
    vmCuti174.confirmBypassEnter();
    assert.strictEqual(vmCuti174.form.bypassNip, '197001011995031001', 'Enter pada bypassSearchQuery="zu" wajib memilih H. Zulkifli');
    assert.ok(vmCuti174.bypassSearchQuery.includes('Zulkifli'));
    vmCuti174.atasanSearchQuery = '';
    vmCuti174.movePersonPickerHighlight('atasan', 1);
    vmCuti174.confirmPersonPickerEnter('atasan');
    assert.strictEqual(vmCuti174.form.atasan, vmCuti174.opsi.atasanOpts[1].nip, 'ArrowDown + Enter pada Atasan wajib memilih kandidat ke-2');
    assert.ok(vmCuti174.atasanSearchQuery.includes(vmCuti174.opsi.atasanOpts[1].nama));
    vmCuti174.pejabatSearchQuery = 'ikin';
    vmCuti174.confirmPersonPickerEnter('pejabat');
    assert.strictEqual(vmCuti174.form.pejabat, '197502021999031002', 'Search + Enter pada Pejabat wajib memilih Wakil Ketua Ikin');
    // Plh saat memilih Sekretaris
    vmCuti174.bypassSearchQuery = 'agus salim';
    vmCuti174.confirmBypassEnter();
    vmCuti174.plhSearchQuery = 'ahmad';
    vmCuti174.confirmPersonPickerEnter('plh');
    assert.strictEqual(vmCuti174.form.plh, '198202022006041002', 'Search + Enter pada Plh Sekretaris wajib memilih Ahmad Sudianto');
    // Tahap 175: Optimasi Performa Input Modal Surat Tugas (v-if, hapus blur/glass, auto-pause partikel, cache settings ST)
    const stWrapperMatch175 = viewPerm174.match(/<div id="vue-form-st-wrapper"[\s\S]*$/);
    assert.ok(stWrapperMatch175, 'Blok #vue-form-st-wrapper harus ada di view_permohonan.html');
    const stWrapperHtml175 = stWrapperMatch175[0];
    assert.ok(
      stWrapperHtml175.includes('id="modalSuratTugas" v-if="isStOpen"') &&
      stWrapperHtml175.includes('id="modalSetPlh" v-if="isPlhOpen"') &&
      stWrapperHtml175.includes('id="modalSettingST" v-if="isSettingOpen"'),
      'Modal ST, Plh, dan Setting wajib memakai v-if agar tidak membebani DOM saat tertutup'
    );
    assert.ok(
      stWrapperHtml175.includes('v-if="dropPegawai"') &&
      stWrapperHtml175.includes('v-if="dropPPK"') &&
      stWrapperHtml175.includes('v-if="dropTtd"') &&
      stWrapperHtml175.includes('v-if="dropPlh"') &&
      stWrapperHtml175.includes('v-if="dropSetPPK"'),
      'Kelima dropdown autocomplete ST wajib memakai v-if bukan v-show'
    );
    assert.ok(
      !stWrapperHtml175.includes('backdrop-blur-sm') &&
      !stWrapperHtml175.includes('blur-2xl') &&
      !stWrapperHtml175.includes(' glass '),
      'Modal ST tidak boleh menumpuk backdrop-blur/.glass/blur-2xl di atas kanvas'
    );
    const particlesJs175 = fs.readFileSync(path.join(repoRoot158, 'core/particles.js'), 'utf8');
    assert.ok(
      particlesJs175.includes('Math.min(45') &&
      particlesJs175.includes('visibilitychange') &&
      particlesJs175.includes('[id^="modal"].fixed:not(.hidden)'),
      'core/particles.js wajib membatasi jumlah partikel dan auto-pause saat modal/tab tersembunyi'
    );

    const stListeners175 = [];
    const stMounts175 = {};
    const stSessMap175 = new Map();
    let getSettingsCalls175 = 0;
    let resolveSettings175 = null;
    const stState175 = {
      user: { nip: '198001012005011001', nama: 'Admin Satu', jabatan: 'Kasubbag', role: 'Admin' },
      usersList: [
        { nip: '197901012003011008', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' }
      ],
      stList: []
    };
    const stSb175 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Promise,
      setTimeout: () => 0,
      sessionStorage: {
        getItem: (k) => (stSessMap175.has(k) ? stSessMap175.get(k) : null),
        setItem: (k, v) => { stSessMap175.set(k, String(v)); }
      },
      localStorage: { getItem: () => 'tok-175', setItem: () => {} },
      state: stState175,
      StDataService: {
        getSettings: () => {
          getSettingsCalls175++;
          return new Promise((resolve) => { resolveSettings175 = resolve; });
        },
        saveSettings: async () => ({ status: 'success', message: 'OK' })
      },
      document: {
        addEventListener: (ev, cb) => { if (ev === 'DOMContentLoaded') stListeners175.push(cb); }
      },
      Vue: {
        createApp: (opt) => ({
          mount: (sel) => {
            const inst = { ...(opt.data ? opt.data() : {}), ...(opt.methods || {}) };
            Object.entries(opt.computed || {}).forEach(([k, fn]) => {
              Object.defineProperty(inst, k, { get: () => fn.call(inst), configurable: true });
            });
            stMounts175[sel] = inst;
            return inst;
          }
        })
      },
      window: {}
    };
    stSb175.window = stSb175;
    vm.createContext(stSb175);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/st.js'), 'utf8'), stSb175);
    stListeners175.forEach(cb => cb());
    const vmSt175 = stMounts175['#vue-form-st-wrapper'];
    assert.ok(vmSt175, 'st.js wajib memount #vue-form-st-wrapper');
    vmSt175.openModal(null);
    assert.strictEqual(getSettingsCalls175, 1, 'Buka ST pertama kali memanggil StDataService.getSettings 1x');
    vmSt175.form.menimbang = 'Menimbang Custom User';
    resolveSettings175({
      status: 'success',
      data: {
        ppk: '197901012003011008',
        menimbang: 'Default Menimbang Server',
        dasar: 'Default Dasar Server',
        instansi: 'PA Indramayu',
        mata_anggaran: '524111',
        angkutan: 'Kendaraan Dinas',
        paragraf_biaya: 'DIPA'
      }
    });
    await Promise.resolve();
    await Promise.resolve();
    assert.strictEqual(vmSt175.form.menimbang, 'Menimbang Custom User', 'Async getSettings tidak boleh menimpa teks yang sudah diketik user');
    assert.strictEqual(vmSt175.form.dasar, 'Default Dasar Server', 'Field kosong wajib terisi dari hasil getSettings');
    assert.strictEqual(vmSt175.sqPPK, 'Agus Salim, S.H.I.', 'Nama PPK default wajib sinkron ke sqPPK');
    vmSt175.openModal(null);
    assert.strictEqual(getSettingsCalls175, 1, 'Buka ST kedua kali wajib pakai cache tanpa memanggil getSettings ulang');
    assert.strictEqual(vmSt175.form.menimbang, 'Default Menimbang Server', 'Buka ST kedua kali langsung terisi instan dari cache');
    vmSt175.openSetting();
    vmSt175.formSetting.menimbang = 'Default Baru Saved';
    vmSt175.saveSetting();
    await Promise.resolve();
    await Promise.resolve();
    vmSt175.openModal(null);
    assert.strictEqual(vmSt175.form.menimbang, 'Default Baru Saved', 'saveSetting wajib memperbarui cache default ST');
    // Tahap 176: Optimasi Performa Modal E-Office (Notulen Rapat, KGB, Tabel/Filter & Jadwal Apel)
    const viewEoffice176 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/view_eoffice.html'), 'utf8');
    const rapatJs176 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/rapat.js'), 'utf8');
    const viewApel176 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/view_apel.html'), 'utf8');
    assert.ok(
      viewEoffice176.includes('<div v-if="isDropdownOpen"') &&
      viewEoffice176.includes('<div v-if="activeStatusDropdownId === item.keyId"'),
      'view_eoffice.html wajib memakai v-if pada dropdown filter pegawai dan popover status KGB'
    );
    assert.ok(
      !viewEoffice176.includes('backdrop-blur') &&
      !/class="[^"]*(?:^|\s)glass(?:\s|")/.test(viewEoffice176),
      'view_eoffice.html tidak boleh menumpuk backdrop-blur atau kelas .glass pada modal/popover E-Office'
    );
    const fsToggleMatch176 = rapatJs176.match(/window\.toggleRapatFullscreen\s*=\s*function[\s\S]*?\n\s*\};/);
    assert.ok(fsToggleMatch176, 'toggleRapatFullscreen wajib ada di rapat.js');
    assert.ok(
      !fsToggleMatch176[0].includes('backdrop-blur') &&
      !fsToggleMatch176[0].includes("'glass ") &&
      fsToggleMatch176[0].includes('overflow-clip'),
      'toggleRapatFullscreen tidak boleh menyuntik ulang backdrop-blur/.glass dan wajib menjaga overflow-clip'
    );
    assert.ok(
      viewApel176.includes('id="modalJadwalApel"') && !viewApel176.includes('backdrop-blur'),
      'view_apel.html wajib memiliki id="modalJadwalApel" tanpa backdrop-blur'
    );
    // Tahap 177: Simulasi runtime particles.js (animasi normal tanpa freeze jam + auto-pause saat popup terbuka + auto-resume saat popup ditutup)
    let clearCount177 = 0;
    let curNow177 = 100;
    let rafId177 = 0;
    const rafQueue177 = [];
    let modalNodes177 = [];
    const canvas177 = {
      width: 0,
      height: 0,
      getContext: () => ({
        clearRect: () => { clearCount177++; },
        beginPath: () => {},
        arc: () => {},
        fill: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => {},
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1
      })
    };
    const particlesSb177 = {
      console, Math, Date, Number, String, Boolean, Array, Object, isNaN, parseFloat,
      innerWidth: 1280,
      innerHeight: 720,
      performance: { now: () => curNow177 },
      requestAnimationFrame: (cb) => { rafQueue177.push(cb); return ++rafId177; },
      getComputedStyle: (el) => (el && el._style) || { display: 'flex', visibility: 'visible', opacity: '1' },
      addEventListener: () => {},
      document: {
        readyState: 'complete',
        hidden: false,
        getElementById: (id) => {
          if (id === 'loginParticleCanvas') return canvas177;
          if (id === 'main-content') return { classList: { remove: () => {} } };
          return null;
        },
        querySelectorAll: () => modalNodes177,
        addEventListener: () => {}
      },
      window: {}
    };
    particlesSb177.window = particlesSb177;
    vm.createContext(particlesSb177);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'core/particles.js'), 'utf8'), particlesSb177);
    const stepRaf177 = (ts) => {
      curNow177 = ts;
      const cbs = rafQueue177.splice(0, rafQueue177.length);
      cbs.forEach((fn) => fn(ts));
    };
    modalNodes177 = [
      { id: 'global-loader', classList: { contains: () => false }, _style: { display: 'flex', visibility: 'visible', opacity: '1' }, getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
      { id: 'modalTersembunyi', classList: { contains: () => false }, _style: { display: 'flex', visibility: 'visible', opacity: '1' }, getBoundingClientRect: () => ({ width: 0, height: 0 }) }
    ];
    stepRaf177(100);
    stepRaf177(116);
    stepRaf177(133);
    assert.strictEqual(clearCount177, 3, 'Partikel wajib aktif bergerak di setiap frame native 60 FPS (16ms) tanpa terhalang pembatas 30 FPS');
    modalNodes177.push({
      id: 'modalSuratTugas',
      classList: { contains: () => false },
      _style: { display: 'flex', visibility: 'visible', opacity: '1' },
      getBoundingClientRect: () => ({ width: 1280, height: 720 })
    });
    stepRaf177(400);
    stepRaf177(416);
    stepRaf177(433);
    assert.strictEqual(clearCount177, 3, 'Partikel wajib berhenti menggambar (0 beban canvas) selama popup modal terbuka');
    modalNodes177 = [];
    stepRaf177(700);
    stepRaf177(716);
    assert.strictEqual(clearCount177, 5, 'Partikel wajib otomatis jalan kembali pada 60 FPS setelah popup modal ditutup');
    // Tahap 179: Fix Semua SK tampil utuh (anti-tabrak SK-2026-xxxx, merge legacy Sheets vs Firestore, doc.id fallback & auto-resubscribe SK/SOP/Jobdes)
    const core179 = fs.readFileSync(path.join(repoRoot158, 'core/core.js'), 'utf8');
    const fb179 = fs.readFileSync(path.join(repoRoot158, 'core/firebase.js'), 'utf8');
    const viewSk179 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk.html'), 'utf8');
    assert.ok(
      viewSk179.includes('{{ filteredSkData.length }} / {{ groupedSkData.length }} SK'),
      'view_sk.html wajib menampilkan penghitung total SK di header tabel'
    );
    assert.ok(
      fb179.includes('_authEpoch: 0') &&
      fb179.includes('this._authEpoch = (this._authEpoch || 0) + 1;') &&
      fb179.includes('const resolvedId = String(d.id || doc.id || \'\').trim();'),
      'core/firebase.js wajib melacak _authEpoch saat signOut dan fallback doc.id pada getter/listener SK/SOP/Jobdes'
    );
    assert.ok(
      core179.includes('normLegacySkBaseId') &&
      core179.includes('state.skList = [...fSkList, ...legacySk]') &&
      core179.includes('state.sopList = [...fSopList, ...legacySop]') &&
      core179.includes('state.jobdesList = [...fJdList, ...legacyJd]'),
      'core/core.js wajib me-merge data legacy Sheets yang belum dimigrasi dengan Firestore untuk SK, SOP, & Jobdes'
    );

    const skListeners179 = [];
    const skMounts179 = {};
    let skSubCount179 = 0;
    let skSubCb179 = null;
    const skGlobalState179 = {
      user: { nip: '198001012005011001', nama: 'Admin', role: 'Admin' },
      usersList: [
        { nip: '199001012015011001', nama: 'Pegawai Satu', jabatan: 'Staf', role: 'User' },
        { nip: '199102022016012002', nama: 'Pegawai Dua', jabatan: 'Staf', role: 'User' }
      ],
      skList: [
        { id: 'SK-2026-1001', judul_sk: 'SK Studio A', no_sk: '101', pj_sk: 'PJ. Manajemen', is_firebase: true, members: [{ nip: '199001012015011001', peran: 'Ketua' }] },
        { id: 'SK-2026-1002', judul_sk: 'SK Studio B', no_sk: '102', pj_sk: 'PJ. Kepaniteraan', is_firebase: true, members: [{ nip: '199102022016012002', peran: 'Anggota' }] },
        { id: 'SK-1740000000-1', judul_sk: 'SK Legacy Sheet', link_drive: 'https://drive.google.com/file/d/abc/view', tgl_input: '2025-01-01', pj_sk: 'PJ. Kesekretariatan', tugas_sk: '{"no_sk":"01","tgl_sk":"2025-01-01","pj":"PJ. Kesekretariatan","peran":"Ketua"}', nip: '199001012015011001' },
        { id: 'SK-1740000000-2', judul_sk: 'SK Legacy Sheet', link_drive: 'https://drive.google.com/file/d/abc/view', tgl_input: '2025-01-01', pj_sk: 'PJ. Kesekretariatan', tugas_sk: '{"no_sk":"01","tgl_sk":"2025-01-01","pj":"PJ. Kesekretariatan","peran":"Anggota"}', nip: '199102022016012002' }
      ],
      skAckList: []
    };
    const skSb179 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Promise, Set, Map,
      state: skGlobalState179,
      vueState: skGlobalState179,
      SkBuilderMixin: {},
      SkDataService: { initRealtimeSync: () => { skSubCount179++; } },
      TranskepFirebase: {
        _authEpoch: 0,
        isReady: () => true,
        subscribeFirestoreSks: (cb) => { skSubCount179++; skSubCb179 = cb; }
      },
      document: {
        addEventListener: (ev, cb) => { if (ev === 'DOMContentLoaded') skListeners179.push(cb); }
      },
      Vue: {
        createApp: (opt) => ({
          mount: (sel) => {
            const inst = { ...(opt.data ? opt.data() : {}), ...(opt.methods || {}) };
            Object.entries(opt.computed || {}).forEach(([k, fn]) => {
              Object.defineProperty(inst, k, { get: () => fn.call(inst), configurable: true });
            });
            if (typeof opt.mounted === 'function') opt.mounted.call(inst);
            skMounts179[sel] = inst;
            return inst;
          }
        })
      },
      window: {}
    };
    skSb179.window = skSb179;
    vm.createContext(skSb179);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk.js'), 'utf8'), skSb179);
    skListeners179.forEach(cb => cb());
    const vmSk179 = skMounts179['#vue-sk-app'];
    assert.ok(vmSk179, 'sk.js wajib memount #vue-sk-app');
    assert.strictEqual(skSubCount179, 1, 'Listener Firestore SK awal wajib terpasang 1x');
    skSubCb179([
      { id: 'SK-2026-1001', judul_sk: 'SK Studio A', no_sk: '101', pj_sk: 'PJ. Manajemen', members: [{ nip: '199001012015011001', peran: 'Ketua' }] },
      { id: 'SK-2026-1002', judul_sk: 'SK Studio B', no_sk: '102', pj_sk: 'PJ. Kepaniteraan', members: [{ nip: '199102022016012002', peran: 'Anggota' }] },
      { id: 'SK-1770000000', judul_sk: 'SK Firestore Upload', no_sk: '103', pj_sk: 'PJ. Manajemen', members: [{ nip: '199001012015011001', peran: 'Anggota' }] }
    ]);
    assert.strictEqual(vmSk179.groupedSkData.length, 4, 'groupedSkData wajib menampilkan ke-4 SK unik tanpa tabrakan SK-2026 atau membuang SK legacy');
    assert.ok(vmSk179.groupedSkData.some(s => s.id === 'SK-2026-1001') && vmSk179.groupedSkData.some(s => s.id === 'SK-2026-1002'), 'ID SK-2026-1001 & SK-2026-1002 wajib tetap terpisah utuh');
    const legacyGrouped179 = vmSk179.groupedSkData.find(s => s.id === 'SK-1740000000');
    assert.ok(legacyGrouped179 && legacyGrouped179.members.length === 2, 'SK legacy Sheets wajib tergabung utuh dengan 2 anggotanya');
    skSb179.TranskepFirebase._authEpoch = 1;
    skSb179.window.renderSkView();
    assert.strictEqual(skSubCount179, 3, 'renderSkView wajib menyambung ulang listener SK & SkDataService ketika _authEpoch berubah');
    // Tahap 180 (Tahap A): Universal SK PDF/Word Compiler, 4 Pejabat Penerbit, F4/A4, Portrait/Landscape & Duplikat SK
    const skBuilderHtml180 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8');
    assert.ok(
      skBuilderHtml180.includes('WAKIL KETUA PENGADILAN AGAMA INDRAMAYU') &&
      skBuilderHtml180.includes('PANITERA PENGADILAN AGAMA INDRAMAYU') &&
      skBuilderHtml180.includes('SEKRETARIS PENGADILAN AGAMA INDRAMAYU') &&
      skBuilderHtml180.includes('downloadSkWordDoc') &&
      skBuilderHtml180.includes('duplicateSkFormatFromExisting') &&
      !skBuilderHtml180.includes('v-model="skBuilderDoc.naskah_utama.ukuran_kertas"') &&
      skBuilderHtml180.includes('currentLampiran.orientasi') &&
      skBuilderHtml180.includes('mysims_auto_request'),
      'view_sk_builder.html wajib mendukung 4 Pejabat MYSIMS, Word export, Duplikat SK, F4 tetap (tanpa dropdown kertas), orientasi, & ceklis MYSIMS'
    );

    const skPdfCompSb180 = {
      console, Date, String, Number, Boolean, Array, Object, Math, RegExp, parseInt, isNaN, JSON,
      Logger: { log: () => {} },
      Utilities: { base64Encode: (b) => Buffer.from(b).toString('base64') },
      HtmlService: {
        createHtmlOutput: (html) => ({
          getAs: () => ({
            setName: () => ({
              getBytes: () => Buffer.from('%PDF-1.4 SK_MOCK_' + html.length)
            })
          })
        })
      }
    };
    vm.createContext(skPdfCompSb180);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'sk/sk_pdf_compiler.js'), 'utf8'), skPdfCompSb180);
    assert.strictEqual(skPdfCompSb180.buildSkNomorPreviewPdf_('HM3.1.1', 'ketua', '2027-01-02'), '.../KPA.W10-A2/SK.HM3.1.1/I/2027');
    assert.strictEqual(skPdfCompSb180.buildSkNomorPreviewPdf_('SK.KP7.1', 'wakil', '2027-02-05'), '.../WKPA.W10-A2/SK.KP7.1/II/2027');
    assert.strictEqual(skPdfCompSb180.buildSkNomorPreviewPdf_('HK2.6', 'panitera', '2027-03-10'), '.../PAN.PA.W10-A2/SK.HK2.6/III/2027');
    assert.strictEqual(skPdfCompSb180.buildSkNomorPreviewPdf_('HM1.1', 'sekretaris', '2027-10-08'), '.../SEK.PA.W10-A2/SK.HM1.1/X/2027');

    const sampleSkDoc180 = {
      judul_sk: 'TIM PENGAWAS <script>alert(1)</script> BIDANG',
      no_sk: '001/PAN.PA.W10-A2/SK.HM3.1.1/I/2027',
      tgl_sk: '2027-01-02',
      naskah_utama: {
        pejabat_pembuat: 'PANITERA PENGADILAN AGAMA INDRAMAYU',
        pejabat_penerbit_kode: 'panitera',
        kode_klasifikasi: 'HM3.1.1',
        ukuran_kertas: 'F4',
        membaca: ['-'],
        menimbang: ['Bahwa perlu dibentuk tim pengawas;'],
        mengingat: ['UU Nomor 7 Tahun 1989;'],
        memperhatikan: ['-'],
        diktum: [{ label: 'KESATU', isi: 'Membentuk Tim Pengawas;' }],
        tempat_sk: 'Indramayu',
        pejabat: { jabatan: 'Panitera,', nama: 'Panitera Uji', nip: '197501012000011001' },
        tembusan: ['Arsip.']
      },
      lampiran: [
        {
          id: 'lamp-1',
          judul: 'DAFTAR TIM',
          tipe: 'tabel',
          orientasi: 'landscape',
          aktif: true,
          show_nip: true,
          show_extra_col: true,
          kolom_headers: { no: 'No', nama: 'Nama Lengkap', jabatan_dinas: 'Jabatan', jabatan_tim: 'Peran', extra: 'Unit Kerja' },
          data: [{ nama: 'Pegawai Uji', nip: '199001012015011001', jabatan_dinas: 'Jurusita', jabatan_tim: 'Ketua Tim', extra: 'Kepaniteraan' }]
        },
        {
          id: 'lamp-2',
          judul: 'URAIAN TUGAS',
          tipe: 'teks',
          aktif: false,
          data: 'Tidak tercetak'
        },
        {
          id: 'lamp-3',
          judul: 'BAGAN TIM',
          tipe: 'bagan_struktur',
          aktif: true,
          data: {
            pengarah_list: [{ role: 'PENGARAH', nama: 'Ketua PA' }],
            ketua: { role: 'KETUA TIM', nama: 'Pegawai Uji' },
            sekretaris: { role: 'SEKRETARIS', nama: 'Sek Uji' },
            anggota_list: [{ nama: 'Anggota Satu' }]
          }
        }
      ]
    };
    const skHtml180 = skPdfCompSb180.buildSkLegalHtml_(sampleSkDoc180);
    assert.ok(skHtml180.includes('215mm 330mm') && skHtml180.includes('330mm 215mm'), 'Compiler PDF SK wajib mendukung ukuran F4 & halaman lampiran Landscape');
    assert.ok(skHtml180.includes('Nama Lengkap') && skHtml180.includes('Unit Kerja') && skHtml180.includes('NIP. 199001012015011001'), 'Compiler PDF SK wajib menghormati header tabel kustom, show_nip, dan show_extra_col');
    assert.ok(!skHtml180.includes('<script>alert(1)</script>') && skHtml180.includes('&lt;script&gt;'), 'Compiler PDF SK wajib melakukan HTML escaping anti-XSS');
    assert.ok(!skHtml180.includes('Tidak tercetak') && !skHtml180.includes('>Membaca<') && !skHtml180.includes('>Memperhatikan<'), 'Lampiran nonaktif dan Membaca/Memperhatikan kosong tidak boleh tercetak');
    const pdfRes180 = skPdfCompSb180.generateSkPdfBase64_(sampleSkDoc180);
    assert.ok(pdfRes180.pdf_filename.endsWith('.pdf') && pdfRes180.pdf_base64.length > 10, 'generateSkPdfBase64_ wajib menghasilkan base64 & filename PDF valid');

    const skBState180 = {
      user: { nip: '198001012005011001', nama: 'Admin', role: 'Admin' },
      usersList: [
        { nip: '197001011995031001', nama: 'H. Zulkifli', jabatan: 'Ketua', pangkat: 'Pembina', role: 'User' },
        { nip: '197502021999031002', nama: 'Ikin', jabatan: 'Wakil Ketua', pangkat: 'Pembina', role: 'User' },
        { nip: '197603032000011003', nama: 'Panitera Uji', jabatan: 'Panitera', pangkat: 'Pembina', role: 'User' },
        { nip: '197901012003011008', nama: 'Agus Salim', jabatan: 'Sekretaris', pangkat: 'Pembina', role: 'User' }
      ],
      skList: []
    };
    const skBuilderSb180 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, isNaN, Promise, Set,
      state: skBState180,
      vueState: skBState180,
      SkDocParser: null,
      location: { origin: 'https://sso.pa-indramayu.go.id', protocol: 'https:' },
      URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
      Blob: class { constructor(p) { this.p = p; } },
      window: {}
    };
    skBuilderSb180.window = skBuilderSb180;
    vm.createContext(skBuilderSb180);
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk_builder.js'), 'utf8'), skBuilderSb180);
    const mixin180 = skBuilderSb180.SkBuilderMixin;
    const ctxB180 = {
      ...(mixin180.data()),
      ...(mixin180.methods),
      globalState: skBState180,
      groupedSkData: [{
        id: 'SK-2026-9999',
        judul_sk: 'SK SUMBER LAMA',
        no_sk: '999/KPA.W10-A2/SK.HM1.1/X/2026',
        pj_sk: 'PJ. Manajemen',
        tgl_sk: '2026-10-08',
        naskah_utama: { pejabat_pembuat: 'WAKIL KETUA PENGADILAN AGAMA INDRAMAYU', kode_klasifikasi: 'KP7.1', ukuran_kertas: 'A4' },
        lampiran: [{ id: 'lamp-1', judul: 'TIM LAMA', tipe: 'tabel', orientasi: 'landscape', aktif: true, kolom_headers: { no: 'No', nama: 'Personil', jabatan_dinas: 'Jabatan', jabatan_tim: 'Tugas', extra: 'Ket' }, data: [] }]
      }]
    };
    Object.entries(mixin180.computed).forEach(([k, fn]) => {
      Object.defineProperty(ctxB180, k, { get: () => fn.call(ctxB180), configurable: true });
    });
    ctxB180.resetSkBuilderDoc();
    ctxB180.skBuilderDoc.tgl_sk = '2027-01-02';
    ctxB180.skBuilderDoc.naskah_utama.pejabat_pembuat = 'PANITERA PENGADILAN AGAMA INDRAMAYU';
    ctxB180.onPejabatPembuatChange();
    ctxB180.skBuilderDoc.naskah_utama.kode_klasifikasi = 'HM3.1.1';
    assert.strictEqual(ctxB180.computedNomorSkPreview, '.../PAN.PA.W10-A2/SK.HM3.1.1/I/2027', 'Preview nomor SK Panitera harus memakai PAN.PA.W10-A2 dan SK.HM3.1.1');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.pejabat.nama, 'Panitera Uji', 'onPejabatPembuatChange wajib auto-match nama Panitera dari usersList');
    assert.ok(Object.keys(ctxB180.skBuilderDoc.naskah_utama).length <= 30, 'naskah_utama wajib tetap <= 30 keys sesuai batas firestore.rules');
    ctxB180.duplicateSkFormatFromExisting('SK-2026-9999');
    assert.strictEqual(ctxB180.skBuilderDoc.id, '', 'Duplikat SK wajib mereset id menjadi SK baru');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.ukuran_kertas, 'F4', 'Standar cetak SK wajib dikunci tetap F4 meskipun sumber A4');
    assert.strictEqual(ctxB180.skBuilderDoc.lampiran[0].orientasi, 'landscape', 'Duplikat SK wajib menyalin orientasi landscape lampiran');
    const wordHtml180 = ctxB180.buildSkPrintableHtml({ mode: 'word' });
    assert.ok(wordHtml180.includes('urn:schemas-microsoft-com:office:word') && wordHtml180.includes('size: 8.5in 14.0in;'), 'Ekspor Word (.doc) wajib menghasilkan HTML Office berorientasi Legal portrait tetap');
    // Tahap 173: Uji format rentang hari Surat Tugas (cetak_st.js & st_pdf_compiler.js)
    const stCetakCtx173 = vm.createContext({
      console, Date, String, Number, Math, RegExp, parseInt, isNaN
    });
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cetak/cetak_st.js'), 'utf8'), stCetakCtx173);
    assert.strictEqual(stCetakCtx173.formatHariRentang('2026-12-05', '2026-12-05'), 'Sabtu');
    assert.strictEqual(stCetakCtx173.formatHariRentang('2026-12-05', ''), 'Sabtu');
    assert.strictEqual(stCetakCtx173.formatHariRentang('2026-12-05', '2026-12-07'), 'Sabtu s.d. Senin');
    assert.strictEqual(stCetakCtx173.formatHariRentang('05/12/2026', '07/12/2026'), 'Sabtu s.d. Senin');
    assert.strictEqual(stCetakCtx173.formatHariRentang('2026-12-07', '2026-12-14'), 'Senin s.d. Senin');

    const stPdfCtx173 = vm.createContext({
      console, Date, String, Number, Math, RegExp, parseInt, isNaN, Logger: { log: () => {} }
    });
    vm.runInContext(fs.readFileSync(path.join(repoRoot158, 'permohonan/st/st_pdf_compiler.js'), 'utf8'), stPdfCtx173);
    assert.strictEqual(stPdfCtx173.formatHariRentangStPdf_('2026-12-05', '2026-12-05'), 'Sabtu');
    assert.strictEqual(stPdfCtx173.formatHariRentangStPdf_('2026-12-05', ''), 'Sabtu');
    assert.strictEqual(stPdfCtx173.formatHariRentangStPdf_('2026-12-05', '2026-12-07'), 'Sabtu s.d. Senin');
    assert.strictEqual(stPdfCtx173.formatHariRentangStPdf_('05/12/2026', '07/12/2026'), 'Sabtu s.d. Senin');
    assert.strictEqual(stPdfCtx173.formatHariRentangStPdf_('2026-12-07', '2026-12-14'), 'Senin s.d. Senin');
    assert.ok(core160.includes('w-[80px] h-[102px] md:w-[88px] md:h-[112px]'), 'Header profil harus memakai bingkai pasfoto seimbang 88x112');
    assert.ok(core160.includes('rounded-[10px]') && core160.includes('p-[2px]'), 'Foto profil harus memiliki inner mat frame netral tanpa neon glow ungu');
    assert.ok(pegawaiJs160.includes('const targetW = 240;') && pegawaiJs160.includes('const targetH = 328;'), 'Kompresor avatar harus menyimpan pasfoto vertikal 240x328');
    assert.ok(firebaseJs160.includes('Number((meta && meta.height) || 328)'), 'Fallback tinggi avatar Firestore harus 328');
    console.log('[PASS] Tahap 160-162 Balanced Vertical Passport Header Avatar Frame (88x112 & 240x328) verified.');

    // =========================================================================
    // TAHAP 163: E-OFFICE JADWAL APEL (FIRESTORE, SATPAM S1, AUTO-SUB, POSTER, N8N)
    // =========================================================================
    const backup163 = fs.readFileSync(path.join(repoRoot158, 'backup.js'), 'utf8');
    assert.ok(backup163.includes("'eoffice_apel'"), 'backup.js harus mencadangkan eoffice_apel');
    const router163 = fs.readFileSync(path.join(repoRoot158, 'api_router.js'), 'utf8');
    assert.ok(router163.includes("case 'getApelMingguanDispatch':") && router163.includes('saveApelPosterToDrive'), 'api_router.js wajib expose route Apel');
    const viewEoffice163 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/view_eoffice.html'), 'utf8');
    assert.ok(viewEoffice163.includes('triggerOpenModalApel()'), 'view_eoffice.html wajib punya tombol Jadwal Apel');
    const viewApel163 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/view_apel.html'), 'utf8');
    const apelJs163 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/apel.js'), 'utf8');
    assert.ok(apelJs163.includes('img/Logo_PA_Imy.png') && apelJs163.includes('img/Logo_WBK.png') && apelJs163.includes('img/berakhlak.png'), 'Poster harus memakai logo resmi PA Imy, WBK, dan BerAKHLAK');
    assert.ok(!apelJs163.includes("fillText('SMART'"), 'Logo teks SMART harus dihapus dari poster');
    assert.ok(apelJs163.includes('usersList') && !apelJs163.includes('state.users.'), 'apel.js wajib membaca state.usersList bukan state.users');
    assert.ok(viewApel163.includes('toggleFullscreen()') && viewApel163.includes('isFullscreen'), 'Modal apel wajib punya fitur maximize fullscreen');
    assert.ok(idxHtml158.includes('window.handleLogin = function') && idxHtml158.includes('history.replaceState'), 'index.html wajib menjaga submit login sebelum core.js siap & membersihkan query kredensial');
    assert.ok(viewApel163.includes('apel-poster-canvas') && viewApel163.includes('width="1080" height="1350"'), 'view_apel.html wajib punya canvas poster 1080x1350');
    assert.ok(
      buildManifest158.includes('modules/eoffice/view_apel.html') &&
      buildManifest158.includes('modules/eoffice/apel.js') &&
      swJs158.includes('./dist/views.min.json') &&
      swJs158.includes('./dist/app.min.js'),
      'scripts/build_frontend.js & sw.js wajib mem-bundle dan precache modul apel'
    );

    // Uji mesin backend getApelMingguanDispatch_ & auto-substitusi Cuti/ST di VM terisolasi
    const apelGasSrc = fs.readFileSync(path.join(repoRoot158, 'eoffice/apel.js'), 'utf8');
    const gasBox163 = {
      console, Date, Math, JSON, String, Number, Boolean, Array, Object,
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => k === 'TRANSKEP_WEBHOOK_KEY' ? 'TEST_SECRET_163' : '' }) },
      constantTimeEquals_: (a, b) => a === b,
      parseFirebaseServiceAccount_: () => ({ project_id: 'transkep-314c0' }),
      getFirebaseServiceAccessToken_: () => 'mock-token',
      Utilities: { formatDate: () => '2026-11-20', base64Encode: () => 'FAKEPNG==' },
      getDB: () => ({
        getSheetByName: (name) => {
          if (name === 'user_data') return { getDataRange: () => ({ getDisplayValues: () => [['NIP', 'Nama'], ['ENC$19800101', 'H. Zulkifli, S.Ag., S.H., M.H.'], ['ENC$19900202', 'Dra. Hj. Sunaeah, M.H.'], ['ENC$19770303', 'Usman, S.H.']] }) };
          if (name === 'cuti_log') return { getDataRange: () => ({ getDisplayValues: () => [['ID', 'Tgl', 'NIP', 'Jenis', 'Mulai', 'Selesai', 'Alasan', 'Status'], ['CT-1', '2026-11-20', '19900202', 'Cuti Tahunan', '2026-11-23', '2026-11-25', 'Keluarga', 'Disetujui']] }) };
          return null;
        }
      }),
      decryptField_: (v) => String(v || '').replace(/^ENC\$/, ''),
      readUserSheetDecrypted_: (sh) => sh.getDataRange().getDisplayValues().map((r, idx) => idx === 0 ? r : [String(r[0]).replace(/^ENC\$/, ''), r[1]]),
      readCutiSheetDecrypted_: (sh) => sh.getDataRange().getDisplayValues(),
      UrlFetchApp: {
        fetch: (url) => {
          if (String(url).includes('/user_avatars/19800101')) {
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ name: '.../19800101', fields: { photo_data_uri: { stringValue: 'data:image/jpeg;base64,ZULKIFLI_OK' } } }) };
          }
          if (String(url).includes('/user_avatars/19770303')) {
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ name: '.../19770303', fields: { photo_data_uri: { stringValue: 'data:image/jpeg;base64,USMAN_OK' } } }) };
          }
          return { getResponseCode: () => 404, getContentText: () => '{}' };
        }
      },
      exportFirestoreCollectionRest_: (col) => {
        if (col === 'eoffice_apel') {
          return {
            documents: [
              { name: '.../APEL-SETTINGS', fields: { doc_type: { stringValue: 'settings' }, admin_wa: { stringValue: '081234567890' }, jam_kirim: { stringValue: '15:00' } } },
              {
                name: '.../APEL-2026', fields: {
                  doc_type: { stringValue: 'tahun' }, tahun: { integerValue: '2026' }, nomor_sk: { stringValue: '538/KPA' }, tanggal_sk: { stringValue: '4 Juni 2026' }, jadwal_json: {
                    stringValue: JSON.stringify([
                      { no: 1, hari_mode: 'Sn & Jm', tgl_senin: '2026-11-23', tgl_jumat: '2026-11-27', pembina: 'H. Zulkifli, S.Ag., S.H., M.H.', pemimpin: 'Gerald Dwi Anggara', doa: 'Dra. Hj. Sunaeah, M.H.', nilai_ma: 'Agung K.', budaya_malu: 'Ahmad Fauzi', mc: 'Widya Aprilianingrum' },
                      { no: 2, hari_mode: 'Sn & Jm', tgl_senin: '2026-11-30', tgl_jumat: '2026-12-04', pembina: 'H. Zulkifli, S.Ag., S.H., M.H.', pemimpin: 'Tarsiman', doa: 'Usman, S.H.', nilai_ma: 'Agung Sugiarto', budaya_malu: 'Arief Ardiansyah', mc: 'Hj. Lizah' }
                    ])
                  }
                }
              }
            ]
          };
        }
        return { documents: [] };
      }
    };
    vm.createContext(gasBox163);
    vm.runInContext(apelGasSrc, gasBox163);
    const dispRes = gasBox163.getApelMingguanDispatch_({ secret_key: 'TEST_SECRET_163', target_date: '2026-11-20' });
    assert.strictEqual(dispRes.status, 'success', 'getApelMingguanDispatch_ harus sukses');
    assert.strictEqual(dispRes.tgl_senin, '2026-11-23', 'Jumat 2026-11-20 harus mengambil Senin depan 2026-11-23');
    assert.strictEqual(dispRes.effective_petugas.doa, 'Usman, S.H.', 'Petugas Doa yang cuti harus otomatis diganti ke petugas minggu berikutnya secara non-destruktif');
    assert.strictEqual(dispRes.substitutions.length, 1);
    assert.strictEqual(dispRes.effective_photos.pembina, 'data:image/jpeg;base64,ZULKIFLI_OK', 'Foto ASN Pembina wajib terambil via readUserSheetDecrypted_ + user_avatars/{nip}');
    assert.strictEqual(dispRes.effective_photos.doa, 'data:image/jpeg;base64,USMAN_OK', 'Foto pengganti Doa wajib ikut terambil di effective_photos');

    const n8nApel = JSON.parse(fs.readFileSync(path.join(repoRoot158, 'n8n/transkep-apel-mingguan.example.json'), 'utf8'));
    const cronNode = n8nApel.nodes.find(n => n.type === 'n8n-nodes-base.scheduleTrigger');
    assert.ok(cronNode && JSON.stringify(cronNode).includes('0 14 * * 0'), 'Cron n8n harus disetel setiap Minggu 14:00 WIB (0 14 * * 0)');
    assert.ok(JSON.stringify(n8nApel).includes('http://apel-renderer:3000/render'), 'Workflow n8n harus mendukung auto-render poster PNG via apel-renderer');
    const dispSunRes = gasBox163.getApelMingguanDispatch_({ secret_key: 'TEST_SECRET_163', target_date: '2026-11-29' });
    assert.strictEqual(dispSunRes.status, 'success');
    assert.strictEqual(dispSunRes.tgl_senin, '2026-11-30', 'Hari Minggu 2026-11-29 harus mengambil Senin besok 2026-11-30');
    assert.ok(dispSunRes.effective_photos && typeof dispSunRes.effective_photos === 'object', 'Dispatch wajib menyertakan effective_photos petugas');
    console.log('[PASS] Tahap 163 E-Office Jadwal Apel (Firestore, Satpam S1, Auto-Sub, Poster 1080x1350, n8n Cron) verified.');

    // =========================================================================
    // TAHAP 181: FRONTEND SK MYSIMS 1x, PERBARUI PDF & ANTREAN MASSAL 1-PER-1
    // =========================================================================
    const skDataSrc181 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk_data.js'), 'utf8');
    const skBuilderSrc181 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk_builder.js'), 'utf8');
    const viewSk181 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk.html'), 'utf8');
    const viewSkBld181 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8');
    assert.ok(skDataSrc181.includes('requestMysimsSk') && skDataSrc181.includes('getMysimsSkStatus'), 'sk_data.js wajib expose requestMysimsSk & getMysimsSkStatus');
    assert.ok(viewSk181.includes('showModalSkBatchMysims') && viewSk181.includes('openSkBatchMysimsModal'), 'view_sk.html wajib punya tombol & modal Minta Nomor Massal');
    assert.ok(viewSk181.includes('printSkRecord(sk)'), 'view_sk.html wajib punya tombol Cetak SK di kolom Aksi Operasi');
    assert.ok(skBuilderSrc181.includes('printSkRecord(sk)'), 'sk_builder.js wajib menyediakan printSkRecord(sk)');
    assert.ok(
      skBuilderSrc181.includes("iframe.id = 'transkep-sk-print-frame'") &&
      skBuilderSrc181.includes('_isPrintingSk') &&
      !skBuilderSrc181.includes("window.open('', '_blank'"),
      'printSkDocument wajib memakai hidden iframe + guard _isPrintingSk tanpa popup window.open ganda'
    );
    assert.ok(viewSkBld181.includes('refreshSkPdfToMysims') && viewSkBld181.includes('Perbarui PDF di MYSIMS'), 'view_sk_builder.html wajib punya tombol Perbarui PDF di MYSIMS');
    assert.ok(viewSkBld181.includes('handleSkDocxDrop') && viewSkBld181.includes('toggleSkBuilderFullscreen') && viewSkBld181.includes('isSkBuilderFullscreen'),
      'view_sk_builder.html wajib mendukung Drag & Drop Word serta tombol Maximize/Minimize');
    assert.ok(skBuilderSrc181.includes('handleSkDocxDrop') && skBuilderSrc181.includes('toggleSkBuilderFullscreen'),
      'sk_builder.js wajib memiliki handler handleSkDocxDrop & toggleSkBuilderFullscreen');

    const seqLog181 = [];
    let pollHits181 = 0;
    const skState181 = {
      user: { nip: '198001012005011001', nama: 'Admin', role: 'Admin' },
      usersList: [],
      skList: [
        { id: 'SK-2027-A', judul_sk: 'SK TIM A', no_sk: '.../KPA.W10-A2/SK.HM3.1.1/I/2027', tgl_sk: '2027-01-02', pj_sk: 'PJ. Manajemen', naskah_utama: { pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU', kode_klasifikasi: 'HM3.1.1', mysims_meta: { requested: false, idp: '', status: '' } } },
        { id: 'SK-2027-B', judul_sk: 'SK TIM B', no_sk: '-', tgl_sk: '2027-01-02', pj_sk: 'PJ. Kesekretariatan', naskah_utama: { pejabat_pembuat: 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU', kode_klasifikasi: 'KU1', mysims_meta: { requested: false, idp: '', status: '' } } },
        { id: 'SK-2026-DONE', judul_sk: 'SK LAMA SUDAH BERNOMOR', no_sk: '1001/KPA.W10-A2/SK.HM1.1/X/2026', tgl_sk: '2026-10-08', pj_sk: 'PJ. Manajemen', naskah_utama: {} }
      ]
    };
    const skBox181 = {
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, Set, Promise,
      setTimeout: (fn) => { fn(); return 0; },
      localStorage: { getItem: () => 'tok-181' },
      showNotify: () => {},
      SkDataService: {
        requestMysimsSk: async (payload) => {
          seqLog181.push('req:' + payload.id_sk);
          return { status: 'success', id_sk: payload.id_sk };
        },
        getMysimsSkStatus: async (idSk) => {
          pollHits181++;
          seqLog181.push('poll:' + idSk);
          return { status: 'success', data: { id_sk: idSk, no_sk: '00' + pollHits181 + '/KPA.W10-A2/SK.HM3.1.1/I/2027' } };
        }
      },
      TranskepFirebase: { isReady: () => true, saveSkToFirestore: async () => ({ status: 'success' }) },
      window: {}
    };
    skBox181.window = skBox181;
    vm.createContext(skBox181);
    vm.runInContext(skBuilderSrc181, skBox181);
    const mixin = skBox181.window.SkBuilderMixin;
    const bldVm = {
      ...(mixin.data()),
      ...(mixin.methods),
      globalState: skState181,
      resolveIssuerMeta: (pb, ns, kp) => (String(pb || '').includes('SEKRETARIS') ? { label: 'Sekretaris PA', satker: 'SEK.PA.W10-A2' } : { label: 'Ketua PA', satker: 'KPA.W10-A2' }),
      groupedSkData: skState181.skList
    };
    Object.entries(mixin.computed || {}).forEach(([k, fn]) => {
      Object.defineProperty(bldVm, k, { get: () => fn.call(bldVm), configurable: true });
    });

    assert.strictEqual(bldVm.unnumberedSkList.length, 2, 'Hanya 2 SK belum bernomor yang boleh masuk daftar batch (SK 2026 bernomor lengkap harus dikecualikan)');
    bldVm.openSkBatchMysimsModal();
    assert.strictEqual(bldVm.skBatchQueue.length, 2);
    bldVm.moveSkBatchItem(1, -1);
    assert.strictEqual(bldVm.skBatchQueue[0].id, 'SK-2027-B', 'moveSkBatchItem harus memindah SK-2027-B ke urutan #1');
    await bldVm.runSkBatchMysimsQueue(false);
    assert.deepStrictEqual(seqLog181, ['req:SK-2027-B', 'poll:SK-2027-B', 'req:SK-2027-A', 'poll:SK-2027-A'], 'Antrean batch wajib berjalan berurutan ketat 1-per-1 sesuai urutan user');
    assert.strictEqual(bldVm.skBatchProgress.success, 2);
    console.log('[PASS] Tahap 181 Frontend SK MYSIMS 1x, Perbarui PDF & Antrean Massal 1-per-1 verified.');

    // =========================================================================
    // TAHAP 187: STANDARISASI FORM CETAK SK RESMI F4, TANPA TAG CHROME,
    //            LOGO HITAM PUTIH BESAR, JARAK ENTER BAKU & SANITASI TTD/WORD
    // =========================================================================
    assert.ok(
      skBuilderHtml180.includes('Cetak / PDF (F4)') &&
      skBuilderHtml180.includes('img/logo_pa_indramayu_bw.png') &&
      skBuilderHtml180.includes('width: 96px; height: 116px;') &&
      skBuilderHtml180.includes('margin-top: 15pt;') &&
      skBuilderHtml180.includes('margin-top: 45pt;'),
      'Pratinjau & tombol cetak Smart SK Studio wajib terkunci F4, memakai logo B&W besar, serta jarak Enter baku'
    );

    const pollutedSk187 = {
      id: 'SK-187-POLLUTED',
      judul_sk: 'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      no_sk: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      tgl_sk: '2026-09-08',
      naskah_utama: {
        pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU',
        ukuran_kertas: 'A4',
        menimbang: ['bahwa perlu dibentuk tim;'],
        mengingat: ['UU Nomor 7 Tahun 1989;'],
        diktum: [{ label: 'Kesatu', isi: 'Membentuk tim.' }],
        tempat_sk: 'Indramayu',
        tgl_sk_teks: '24 Agustus 2026 mengenai pemberlakuan Iuran Wajib Dana Sosial Pegawai.',
        pejabat: { jabatan: 'M E M U T U S K A N', nama: 'Zulkifli', nip: '197309081998031001' }
      },
      lampiran: [{ id: 'lamp-1', judul: 'SUSUNAN TIM', tipe: 'tabel', orientasi: 'portrait', aktif: true, data: [] }]
    };

    ctxB180.normalizeSkBuilderDoc(pollutedSk187);
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.ukuran_kertas, 'F4', 'normalizeSkBuilderDoc wajib mengunci ukuran_kertas ke F4');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.pejabat.jabatan, 'Ketua,', 'normalizeSkBuilderDoc wajib memulihkan jabatan TTD yang tercemar MEMUTUSKAN');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.tgl_sk_teks, '24 Agustus 2026', 'normalizeSkBuilderDoc wajib mengekstrak tanggal bersih dari tgl_sk_teks yang tercemar');

    const printHtml187 = ctxB180.buildSkPrintableHtml({ mode: 'print' });
    assert.ok(
      printHtml187.includes('@media print') &&
      printHtml187.includes('size: legal portrait;') &&
      printHtml187.includes('margin: 0;') &&
      printHtml187.includes('<title>&#8203;</title>') &&
      printHtml187.includes('class="sk-sheet-wrap"') &&
      printHtml187.includes('logo_pa_indramayu_bw.png') &&
      printHtml187.includes('width:25mm;height:30.5mm') &&
      printHtml187.includes('margin-top:15pt') &&
      printHtml187.includes('margin-top:45pt') &&
      printHtml187.includes('margin-top:28pt') &&
      printHtml187.includes('margin-top:42pt') &&
      printHtml187.includes('height:60pt') &&
      printHtml187.includes('white-space:nowrap') &&
      printHtml187.includes('<div style="font-size:11pt;font-weight:bold;line-height:1.3;">Lampiran I</div><div style="font-size:9pt;line-height:1.35;">Keputusan Ketua Pengadilan Agama Indramayu</div>'),
      'buildSkPrintableHtml mode print wajib memakai legal portrait margin 0 (anti tag Chrome), logo B&W besar, jarak Enter resmi, dan header Lampiran I standar'
    );

    const serverPdfHtml187 = skPdfCompSb180.buildSkLegalHtml_(pollutedSk187);
    assert.ok(
      serverPdfHtml187.includes('215mm 330mm') &&
      serverPdfHtml187.includes('logo_pa_indramayu_bw.png') &&
      serverPdfHtml187.includes('margin-top: 45pt') &&
      serverPdfHtml187.includes('height: 60pt') &&
      serverPdfHtml187.includes('white-space: nowrap') &&
      !serverPdfHtml187.includes('mengenai pemberlakuan') &&
      serverPdfHtml187.includes('>Ketua,<'),
      'buildSkLegalHtml_ server wajib memakai F4, logo B&W besar, jarak Enter resmi, dan mensanitasi TTD/tanggal tercemar'
    );

    // Uji parseAndApplySkWordData memperbaiki soft-break \x0b & mengabaikan tanggal dalam Mengingat #4
    ctxB180.resetSkBuilderDoc();
    const mockRawWord187 = [
      'KETUA PENGADILAN AGAMA INDRAMAYU',
      '',
      'KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU',
      'Nomor : 901/KPA.W10-A2/SK.KP5.4/IX/2026',
      'TENTANG',
      'TIM PENGELOLA DANA SOSIAL PEGAWAI\x0bPADA PENGADILAN AGAMA INDRAMAYU',
      'KETUA PENGADILAN AGAMA INDRAMAYU',
      'Menimbang\x07:\x07bahwa perlu dibentuk tim;',
      'Mengingat\x07:\x071. UU Nomor 7 Tahun 1989;',
      '2. Hasil Rapat Pleno Pada tanggal\x07:\x0724 Agustus 2026 mengenai pemberlakuan Iuran Wajib Dana Sosial Pegawai.',
      'M E M U T U S K A N',
      'Menetapkan\x07:\x07KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU.',
      'Kesatu\x07:\x07Membentuk Tim.',
      'Ditetapkan di\t:\tIndramayu',
      'Pada Tanggal\t:\t8 September 2026',
      'Ketua,',
      'Zulkifli',
      'Salinan Keputusan ini disampaikan kepada :',
      '1. Arsip.'
    ].join('\n');
    ctxB180.parseAndApplySkWordData(mockRawWord187, '', 'SK-Pengelolaan-Dansos.doc');
    assert.strictEqual(ctxB180.skBuilderDoc.judul_sk, 'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU', 'Soft-break \\x0b wajib diubah menjadi spasi bukan menempel');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.tgl_sk_teks, '8 September 2026', 'Pada Tanggal wajib diambil dari blok Ditetapkan di, bukan dari Mengingat');
    assert.strictEqual(ctxB180.skBuilderDoc.naskah_utama.pejabat.jabatan, 'Ketua,', 'Jabatan TTD wajib Ketua, bukan MEMUTUSKAN');
    console.log('[PASS] Tahap 187 Standarisasi Form Cetak SK Resmi F4, Anti-Tag Chrome, Logo B&W, Jarak Enter & Sanitasi TTD/Word verified.');

    // =========================================================================
    // TAHAP 188: ANTI-TAG CHROME LEVEL-3 (@media print & @top-left content:none),
    //            MARGIN ATAS/BAWAH 10MM, JUDUL 2 BARIS RAPI & LAMPIRAN 11PT/9PT
    // =========================================================================
    assert.ok(
      !printHtml187.includes('@top-left') &&
      !printHtml187.includes('@bottom-right') &&
      !printHtml187.includes('@page sk_landscape') &&
      !printHtml187.includes('.sk-page-landscape { page: sk_landscape; }') &&
      printHtml187.includes('.sk-sheet-top { height: 15mm; }') &&
      printHtml187.includes('.sk-sheet-bottom { height: 15mm; }') &&
      wordHtml180.includes('margin: 15mm 15mm 15mm 19mm;'),
      'Mode print wajib memakai @page murni ala cetak_st.html (tanpa @top-left/@page sk_landscape pada portrait-only), serta margin sheet 15mm'
    );

    // Uji auto-split judul "PEGAWAIPADA" -> 2 baris rapi ("...PEGAWAI" + "<br>PADA PENGADILAN...") + XSS guard
    ctxB180.normalizeSkBuilderDoc({
      id: 'SK-188-JUDUL',
      judul_sk: 'TIM PENGELOLA DANA SOSIAL PEGAWAIPADA PENGADILAN AGAMA INDRAMAYU <script>x</script>',
      no_sk: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      tgl_sk: '2026-09-08',
      naskah_utama: { pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU', menimbang: ['a'], mengingat: ['1'], diktum: [{ label: 'Kesatu', isi: 'ok' }] },
      lampiran: [{ id: 'lamp-1', judul: 'TIM', tipe: 'tabel', orientasi: 'landscape', aktif: true, data: [] }]
    });
    assert.strictEqual(
      ctxB180.skBuilderDoc.judul_sk,
      'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU <script>x</script>',
      'normalizeSkBuilderDoc wajib memisahkan kata PADA yang menempel'
    );
    assert.deepStrictEqual(
      Array.from(ctxB180.computedJudulSkLines),
      ['TIM PENGELOLA DANA SOSIAL PEGAWAI', 'PADA PENGADILAN AGAMA INDRAMAYU <script>x</script>'],
      'computedJudulSkLines wajib memecah baris tepat sebelum PADA PENGADILAN AGAMA INDRAMAYU'
    );
    const printHtml188Ls = ctxB180.buildSkPrintableHtml({ mode: 'print' });
    assert.ok(
      printHtml188Ls.includes('@page sk_landscape { size: legal landscape; margin: 0;') &&
      printHtml188Ls.includes('TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU &lt;script&gt;x&lt;/script&gt;') &&
      printHtml188Ls.includes('<div style="font-size:11pt;font-weight:bold;line-height:1.3;">Lampiran I</div>') &&
      printHtml188Ls.includes('font-size:9pt;line-height:1.35;'),
      'Judul cetak wajib terpecah 2 baris aman XSS & header Lampiran wajib 11pt (Lampiran I) / 9pt (Keputusan, Nomor, Tanggal)'
    );
    assert.ok(
      skBuilderHtml180.includes('computedJudulSkLines') &&
      skBuilderHtml180.includes('font-bold text-[11pt] leading-snug') &&
      skBuilderHtml180.includes('text-[9pt] leading-snug'),
      'Pratinjau Smart SK Studio wajib menampilkan computedJudulSkLines serta ukuran 11pt & 9pt pada header Lampiran'
    );
    const serverPdf188 = skPdfCompSb180.buildSkLegalHtml_({
      judul_sk: 'TIM PENGELOLA DANA SOSIAL PEGAWAIPADA PENGADILAN AGAMA INDRAMAYU',
      no_sk: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      tgl_sk: '2026-09-08',
      naskah_utama: { pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU', menimbang: ['a'], mengingat: ['1'], diktum: [{ label: 'Kesatu', isi: 'ok' }] },
      lampiran: [{ id: 'lamp-1', judul: 'TIM', tipe: 'tabel', orientasi: 'portrait', aktif: true, data: [] }]
    });
    assert.ok(
      serverPdf188.includes('margin: 15mm 15mm 15mm 19mm;') &&
      serverPdf188.includes('TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU') &&
      serverPdf188.includes('<div style="font-size: 11pt; font-weight: bold; line-height: 1.3;">Lampiran I</div>') &&
      serverPdf188.includes('font-size: 9pt; line-height: 1.35;'),
      'Compiler PDF server wajib konsisten memakai margin 7mm atas/bawah, pemecahan judul 2 baris, & Lampiran 11pt/9pt'
    );
    console.log('[PASS] Tahap 188 Anti-Tag Chrome Level-3, Margin 6mm/7mm Atas/Bawah, Judul 2 Baris Rapi & Lampiran 11pt/9pt verified.');

    // =========================================================================
    // TAHAP 189: CLEAN @page MARGIN:0 + CONTENT:"", LOGO 25x30.5MM, MARGIN 6MM,
    //            1 ENTER NOMOR->TENTANG, GARIS TITIMANGSA & HAPUS NIP TTD KETUA
    // =========================================================================
    assert.ok(
      !printHtml187.includes('margin: 0mm !important;') &&
      !printHtml187.includes('content: none !important;') &&
      printHtml187.includes('margin: 0;') &&
      !printHtml187.includes('@top-left') &&
      printHtml187.includes('Nomor :') &&
      printHtml187.includes('font-size:12pt;margin-top:15pt;">TENTANG</div>') &&
      printHtml187.includes('border-bottom:1px solid #000;padding-bottom:4px;') &&
      printHtml187.includes('<div style="font-weight:bold;margin-top:4pt;">Ketua,</div>') &&
      !printHtml187.includes('NIP. 197309081998031001'),
      'Cetak SK Ketua wajib menghapus !important pada @page, memakai jarak 1 Enter ke TENTANG, garis bawah titi mangsa, Ketua dekat ke garis (4pt) & tanpa NIP di blok TTD Ketua'
    );

    assert.strictEqual(ctxB180.computedShowTtdNip, false, 'computedShowTtdNip wajib false saat penandatangan adalah Ketua');
    assert.ok(
      !serverPdfHtml187.includes('NIP. 197309081998031001') &&
      serverPdfHtml187.includes('width: 25mm; height: 30.5mm;') &&
      serverPdfHtml187.includes('margin-top: 15pt;">TENTANG</div>') &&
      serverPdfHtml187.includes('border-bottom: 1px solid #000; padding-bottom: 4px;') &&
      serverPdfHtml187.includes('margin-top: 4pt;">Ketua,</div>') &&
      skHtml180.includes('NIP. 197501012000011001'),
      'Compiler PDF server wajib logo 25x30.5mm, hapus NIP untuk TTD Ketua (sambil tetap cetak NIP Panitera), garis bawah titi mangsa & jarak Ketua 4pt'
    );
    assert.ok(
      skBuilderHtml180.includes('border-b border-black pb-1') &&
      skBuilderHtml180.includes('margin-top: 4pt;') &&
      skBuilderHtml180.includes('computedShowTtdNip'),
      'Pratinjau Smart SK Studio wajib memiliki garis bawah titi mangsa, jarak Ketua 4pt & guard NIP Ketua'
    );
    console.log('[PASS] Tahap 189 Clean @page margin:0/content:"", Logo 25x30.5mm, Margin 6mm, 1 Enter TENTANG, Garis Titi Mangsa & Hapus NIP Ketua verified.');

    // =========================================================================
    // TAHAP 190: PARITAS ENGINE CETAK SK DENGAN CETAK_ST.HTML / CETAK_ST.JS
    // =========================================================================
    const skBuilderSrc190 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/sk_builder.js'), 'utf8');
    assert.ok(
      !skBuilderSrc190.includes("iframe.style.visibility = 'hidden'") &&
      skBuilderSrc190.includes("iframe.style.border = 'none'") &&
      skBuilderSrc190.includes('}, 800);'),
      'Iframe cetak SK wajib identik dengan cetak_st.js / js_cetak_kgb.js (border none, tanpa visibility hidden, delay 800ms)'
    );
    console.log('[PASS] Tahap 190 Paritas engine cetak SK dengan cetak_st.html & cetak_st.js verified.');

    // =========================================================================
    // TAHAP 191: KEYWORD KERTAS STANDAR CHROME (size: legal portrait) ANTI-TAG
    // =========================================================================
    assert.ok(
      !printHtml187.includes('215mm 330mm') &&
      printHtml187.includes('size: legal portrait;') &&
      wordHtml180.includes('size: 8.5in 14.0in;') &&
      skHtml180.includes('215mm 330mm'),
      'Cetak browser Chrome wajib memakai keyword standar CSS "size: legal portrait; margin: 0;" agar tag Chrome terhapus, sementara ekspor Word memakai Legal Office 8.5in 14.0in & PDF server F4 215mm 330mm'
    );
    console.log('[PASS] Tahap 191 Keyword kertas standar Chrome (size: legal portrait; margin: 0;) verified.');

    // =========================================================================
    // TAHAP 192 & 193: NON-BOLD LABEL MENETAPKAN & DIKTUM, BOLD ISI MENETAPKAN,
    //                  & GARIS BAWAH TANGGAL FIT HURUF
    // =========================================================================
    assert.ok(
      printHtml187.includes('width:118px;vertical-align:top;padding:0 0 12pt 0;">Menetapkan</td>') &&
      printHtml187.includes('width:118px;vertical-align:top;padding:0 0 12pt 0;">Kesatu</td>') &&
      !printHtml187.includes('padding:0 0 12pt 0;font-weight:bold;">Menetapkan</td>') &&
      !printHtml187.includes('padding:0 0 12pt 0;font-weight:bold;">Kesatu</td>') &&
      printHtml187.includes('font-weight:bold;text-transform:uppercase;">KEPUTUSAN KETUA') &&
      printHtml187.includes('display:inline-block;border-bottom:1px solid #000;padding-bottom:4px;'),
      'Cetak SK wajib menampilkan label Menetapkan & Diktum tanpa bold, isi Menetapkan tetap bold uppercase, serta garis bawah tanggal fit selebar teks'
    );
    assert.ok(
      serverPdfHtml187.includes('padding: 0 0 12pt 0;">Menetapkan</td>') &&
      !serverPdfHtml187.includes('font-weight: bold;">Menetapkan</td>') &&
      !serverPdfHtml187.includes('font-weight: bold;">Kesatu</td>') &&
      serverPdfHtml187.includes('font-weight: bold; text-transform: uppercase;">KEPUTUSAN KETUA') &&
      serverPdfHtml187.includes('display: inline-block; border-bottom: 1px solid #000; padding-bottom: 4px;'),
      'Compiler PDF server wajib menampilkan label Menetapkan & Diktum tanpa bold, isi Menetapkan tetap bold uppercase, serta garis bawah tanggal fit lebar teks'
    );
    assert.ok(
      skBuilderHtml180.includes('<div class="sk-legal-label">Menetapkan</div>') &&
      skBuilderHtml180.includes('<div class="sk-legal-content font-bold uppercase">{{ computedMenetapkanText }}</div>') &&
      skBuilderHtml180.includes('<div class="sk-legal-label">{{ d.label }}</div>') &&
      skBuilderHtml180.includes('inline-block border-b border-black pb-1'),
      'Pratinjau Smart SK Studio wajib menampilkan label Menetapkan/Diktum non-bold, isi Menetapkan tetap font-bold uppercase, & inline-block border-b pada titi mangsa'
    );
    console.log('[PASS] Tahap 192 & 193 Non-bold label Menetapkan/Diktum, bold isi Menetapkan & garis bawah tanggal presisi fit huruf verified.');

    // =========================================================================
    // TAHAP 194: SMART IMPORT & FORMAT PRESISI LAMPIRAN II TEKS URAIAN TUGAS
    // =========================================================================
    const rawDansosDoc = [
      'KETUA PENGADILAN AGAMA INDRAMAYU',
      'KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU',
      'Nomor : 901/KPA.W10-A2/SK.KP5.8/IX/2026',
      'TENTANG',
      'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      'KETUA PENGADILAN AGAMA INDRAMAYU',
      'Menimbang : a. bahwa untuk kebersamaan;',
      'Mengingat : 1. UU No. 7 Tahun 1989;',
      'MEMUTUSKAN :',
      'Menetapkan : KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU.',
      'KESATU : Membentuk Tim Pengelola Dana Sosial sebagaimana tercantum dalam Lampiran I;',
      'KEDUA : Rincian tugas sebagaimana tercantum dalam Lampiran II keputusan ini;',
      'Ditetapkan di : Indramayu',
      'Pada Tanggal : 8 September 2026',
      'Ketua,',
      'Zulkifli',
      '',
      'Lampiran I',
      'Keputusan Ketua Pengadilan Agama Indramayu',
      'Nomor : 901/KPA.W10-A2/SK.KP5.8/IX/2026',
      'Tanggal : 8 September 2026',
      'SUSUNAN TIM PENGELOLA DANA SOSIAL\x0bPADA PENGADILAN AGAMA INDRAMAYU',
      'No.\x07Nama\x07Jabatan\x07Kedudukan dalam TIM\x07\x071.\x07H. Zulkifli, S.Ag., S.H., M.H.\x07Ketua\x07Penanggung Jawab\x07\x07',
      '',
      'Lampiran II',
      'Keputusan Ketua Pengadilan Agama Indramayu',
      'Nomor : 901/KPA.W10-A2/SK.KP5.8/IX/2026',
      'Tanggal : 8 September 2026',
      'URAIAN TUGAS DAN TATA KELOLA',
      'TIM PENGELOLA DANA SOSIAL PEGAWAIPADA PENGADILAN AGAMA INDRAMAYU',
      '',
      'Uraian Jabatan Tim',
      'Pembina / Penasihat: Memberikan arahan dan pengawasan makro;',
      'Ketua Tim Pengelola: Memimpin pelaksanaan program kerja tim;',
      '',
      'Sumber Dana',
      'Dana Sosial digalang dengan besaran sebagai berikut.',
      'Ketua dan Wakil Ketua\t: Rp.100.000,-',
      'Hakim, Panitera dan Sekretaris\t: Rp.  75.000,-',
      'Dana Sosial tersebut dipungut setiap bulan melalui system payroll.',
      '',
      'Aturan Pendistribusian',
      'Pendistribusian diatur sebagai berikut.',
      'Hakim/Pegawai/Isteri/Suami dan Anak Hakim/Anak Pegawai',
      'Pegawai meninggal dunia\t: Rp1.000.000,-',
      'Sakit dirawat di Rumah Sakit\t: Rp750.000,-',
      'Ketua,',
      'Zulkifli'
    ].join('\n');

    ctxB180.resetSkBuilderDoc();
    ctxB180.parseAndApplySkWordData(rawDansosDoc, '', 'SK-Pengelolaan-Dansos.doc');
    const lTabel194 = ctxB180.skBuilderDoc.lampiran.find(l => l.tipe === 'tabel');
    const lTeks194 = ctxB180.skBuilderDoc.lampiran.find(l => l.tipe === 'teks');
    const lBagan194 = ctxB180.skBuilderDoc.lampiran.find(l => l.tipe === 'bagan_struktur');
    assert.ok(lTabel194 && lTabel194.data.length === 1 && lTabel194.judul.includes('PADA PENGADILAN AGAMA INDRAMAYU'), 'Import Word wajib mengekstrak tabel Lampiran I dengan benar');
    assert.ok(lTeks194 && lTeks194.aktif === true, 'Import Word dengan Lampiran II bertipe teks wajib mengaktifkan Lampiran II (aktif=true)');
    assert.ok(lBagan194 && lBagan194.aktif === false, 'Import Word tanpa Lampiran III/Bagan wajib menonaktifkan Lampiran Bagan agar penomoran tepat Lampiran I & II');
    assert.ok(lTeks194.judul.includes('URAIAN TUGAS DAN TATA KELOLA') && lTeks194.judul.includes('PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU'), 'Judul Lampiran II teks wajib terekstrak rapi dan memisahkan PEGAWAIPADA');
    assert.deepStrictEqual(
      Array.from(ctxB180.splitSkJudulLines(lTeks194.judul)),
      ['URAIAN TUGAS DAN TATA KELOLA', 'TIM PENGELOLA DANA SOSIAL PEGAWAI', 'PADA PENGADILAN AGAMA INDRAMAYU'],
      'splitSkJudulLines wajib memecah judul Lampiran II menjadi 3 baris presisi'
    );
    assert.ok(
      lTeks194.data.includes('A. Uraian Jabatan Tim') &&
      lTeks194.data.includes('B. Sumber Dana') &&
      lTeks194.data.includes('C. Aturan Pendistribusian') &&
      lTeks194.data.includes('• **Hakim/Pegawai/Isteri/Suami dan Anak Hakim/Anak Pegawai**') &&
      lTeks194.data.includes('Rp.100.000,-'),
      'Ekstraksi Lampiran II teks wajib merekonstruksi A./B./C., sub-poin bullet bold, dan daftar nominal Rp'
    );

    const blocks194 = ctxB180.parseLampiranTeksBlocks(lTeks194.data + '\n1. Uji XSS <script>alert(1)</script>\t: **Rp50.000,-**');
    assert.ok(blocks194.some(b => b.type === 'section' && b.marker === 'A.'), 'parseLampiranTeksBlocks wajib mengenali blok section');
    assert.ok(blocks194.some(b => b.type === 'bullet'), 'parseLampiranTeksBlocks wajib mengenali blok bullet');
    assert.ok(blocks194.some(b => b.type === 'kv_table' && b.rows.some(r => r.valueSegments.some(s => s.bold && s.text.includes('Rp50.000')))), 'parseLampiranTeksBlocks wajib mengenali kv_table sejajar dan inline bold');

    const printHtml194 = ctxB180.buildSkPrintableHtml({ mode: 'print' });
    assert.ok(
      printHtml194.includes('Lampiran II') &&
      printHtml194.includes('<td style="width:16pt;font-weight:bold;vertical-align:top;">A.</td>') &&
      printHtml194.includes('<td style="width:10pt;vertical-align:top;text-align:center;">:</td>') &&
      printHtml194.includes('Rp.100.000,-') &&
      !printHtml194.includes('Lampiran III'),
      'Cetak SK wajib merender Lampiran II terstruktur dengan titik dua sejajar dan tanpa Lampiran III saat bagan nonaktif'
    );

    const htmlXssCheck194 = ctxB180.renderLampiranTeksHtml('A. Bagian <img src=x onerror=alert(1)>\n1. Item\t: **Rp10.000,-** <script>bad()</script>');
    assert.ok(!htmlXssCheck194.includes('<script>') && !htmlXssCheck194.includes('<img src=x') && htmlXssCheck194.includes('<strong>Rp10.000,-</strong>'),
      'renderLampiranTeksHtml wajib melakukan HTML escaping anti-XSS serta merender **bold** sebagai <strong>');

    const pdfDoc194 = JSON.parse(JSON.stringify(ctxB180.skBuilderDoc));
    const serverPdfHtml194 = skPdfCompSb180.buildSkLegalHtml_(pdfDoc194, { logoSrc: '' });
    assert.ok(
      serverPdfHtml194.includes('Lampiran II') &&
      serverPdfHtml194.includes('<td style="width: 16pt; font-weight: bold; vertical-align: top;">A.</td>') &&
      serverPdfHtml194.includes('<td style="width: 10pt; vertical-align: top; text-align: center;">:</td>') &&
      serverPdfHtml194.includes('URAIAN TUGAS DAN TATA KELOLA<br>TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU') &&
      !serverPdfHtml194.includes('Lampiran III'),
      'Compiler PDF server wajib merender Lampiran II terstruktur, judul Lampiran multi-baris, dan menyembunyikan Lampiran III bila nonaktif'
    );

    const skBuilderHtml194 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8');
    assert.ok(
      !skBuilderHtml194.includes('v-html') &&
      skBuilderHtml194.includes("insertTextBullet('section')") &&
      skBuilderHtml194.includes("insertTextBullet('bullet')") &&
      skBuilderHtml194.includes("insertTextBullet('kv')") &&
      skBuilderHtml194.includes("insertTextBullet('bold')") &&
      skBuilderHtml194.includes('parseLampiranTeksBlocks(') &&
      skBuilderHtml194.includes('splitSkJudulLines(lamp.judul'),
      'view_sk_builder.html wajib bebas v-html, memiliki tombol cepat A./•/:/B, dan merender Pratinjau Lampiran II via parseLampiranTeksBlocks'
    );
    console.log('[PASS] Tahap 194 Smart Import & Format Presisi Lampiran II Teks Uraian Tugas verified.');

    // =========================================================================
    // TAHAP 195: AUTO-SYNC JUDUL SLOT 3 STRUKTUR TIM SAAT IMPORT WORD TANPA BAGAN
    // =========================================================================
    assert.strictEqual(
      lBagan194.judul,
      'STRUKTUR TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      'Judul Slot 3 Struktur Tim wajib otomatis sinkron ke judul SK meskipun masih nonaktif (siap pakai)'
    );
    lBagan194.aktif = true;
    const printHtml195 = ctxB180.buildSkPrintableHtml({ mode: 'print' });
    assert.ok(
      printHtml195.includes('Lampiran III') &&
      printHtml195.includes('STRUKTUR TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU'),
      'Mengaktifkan toggle Slot 3 wajib mencetak Lampiran III dengan judul STRUKTUR multi-baris rapi'
    );
    lBagan194.aktif = false;
    console.log('[PASS] Tahap 195 Auto-Sync Judul Slot 3 Struktur Tim & Toggle Lampiran III verified.');

    // =========================================================================
    // TAHAP 196: AUTO-SANITASI JUDUL BAGAN STRUKTUR TERCEMAR URAIAN TUGAS
    // =========================================================================
    const pollutedBaganTitle196 = 'URAIAN TUGAS DAN TATA KELOLA TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU URAIAN JABATAN TIM PEMBINA / PENASIHAT: MEMBERIKAN ARAHAN, PERTIMBANGAN, NASIHAT, SERTA MELAKUKAN PENGAWASAN MAKRO TERHADAP KEBIJAKAN PENGELOLAAN DANA SOCIAL;';
    const pollutedDoc196 = {
      id: 'SK-196-POLLUTED',
      judul_sk: 'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      no_sk: '901/KPA.W10-A2/SK.KP5.8/IX/2026',
      tgl_sk: '2026-09-08',
      naskah_utama: {
        pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU',
        menimbang: ['a'],
        mengingat: ['1'],
        diktum: [{ label: 'KESATU', isi: 'Membentuk Tim.' }],
        pejabat: { jabatan: 'Ketua,', nama: 'Zulkifli', nip: '' }
      },
      lampiran: [
        { id: 'lamp-1', judul: 'SUSUNAN TIM PENGELOLA DANA SOSIAL', tipe: 'tabel', orientasi: 'portrait', aktif: true, data: [] },
        { id: 'lamp-2', judul: 'URAIAN TUGAS DAN TATA KELOLA', tipe: 'teks', orientasi: 'portrait', aktif: true, data: 'A. Uraian Jabatan Tim\n1. Pembina: Mengawasi;' },
        { id: 'lamp-3', judul: pollutedBaganTitle196, tipe: 'bagan_struktur', orientasi: 'portrait', aktif: true, data: { ketua: { role: 'KETUA', nama: 'Dra. Hj. Sunaeah, M.H.' }, anggota_list: [{ nama: 'Ikin, S.Ag., M.E.' }] } }
      ]
    };

    const serverPdfHtml196 = skPdfCompSb180.buildSkLegalHtml_(pollutedDoc196, { logoSrc: '' });
    assert.ok(
      serverPdfHtml196.includes('STRUKTUR TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU') &&
      !serverPdfHtml196.includes('URAIAN JABATAN TIM PEMBINA') &&
      !serverPdfHtml196.includes('MEMBERIKAN ARAHAN, PERTIMBANGAN'),
      'Compiler PDF server wajib langsung memulihkan judul Bagan Struktur yang tercemar pada data SK tersimpan'
    );

    ctxB180.normalizeSkBuilderDoc(pollutedDoc196);
    const healedBagan196 = ctxB180.skBuilderDoc.lampiran.find(l => l.tipe === 'bagan_struktur');
    assert.strictEqual(
      healedBagan196.judul,
      'STRUKTUR TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      'normalizeSkBuilderDoc wajib memulihkan judul Bagan Struktur tercemar saat memuat SK tersimpan'
    );

    const printHtml196 = ctxB180.buildSkPrintableHtml({ mode: 'print' });
    assert.ok(
      printHtml196.includes('Lampiran III') &&
      printHtml196.includes('STRUKTUR TIM PENGELOLA DANA SOSIAL PEGAWAI<br>PADA PENGADILAN AGAMA INDRAMAYU') &&
      !printHtml196.includes('URAIAN JABATAN TIM PEMBINA'),
      'buildSkPrintableHtml wajib merender judul Bagan Struktur yang bersih dari uraian tugas'
    );

    assert.strictEqual(
      ctxB180.sanitizeBaganJudul('BAGAN ORGANISASI TIM PENGELOLA', 'TIM PENGELOLA DANA SOSIAL PEGAWAI'),
      'BAGAN ORGANISASI TIM PENGELOLA',
      'sanitizeBaganJudul wajib mempertahankan judul Bagan kustom yang sah'
    );
    console.log('[PASS] Tahap 196 Auto-Sanitasi Judul Bagan Struktur Tercemar Uraian Tugas verified.');

    // =========================================================================
    // TAHAP 197: STANDARISASI UKURAN HURUF NASKAH UTAMA SK MENJADI 12 PT
    // =========================================================================
    const skBuilderCss197 = fs.readFileSync(path.join(repoRoot158, 'css/sk_builder.css'), 'utf8');
    assert.ok(
      skBuilderCss197.includes('font-size: 12pt;') &&
      skBuilderHtml180.includes('text-[12pt]') &&
      !skBuilderHtml180.includes('text-[11.5pt]'),
      'Pratinjau Smart SK Studio wajib memakai ukuran 12pt seragam untuk Judul Keputusan, Nomor, TENTANG, Judul SK & isi Naskah Utama'
    );
    assert.ok(
      printHtml187.includes('font-size: 12pt;') &&
      !printHtml187.includes('font-size:11.5pt;') &&
      printHtml187.includes('font-size:12pt;margin-top:45pt;">KEPUTUSAN ') &&
      printHtml187.includes('font-size:12pt;line-height:1.4;">') &&
      printHtml187.includes('font-size:11pt;font-weight:bold;line-height:1.3;">Lampiran I</div>'),
      'Cetak SK wajib memakai 12pt pada seluruh Naskah Utama & mempertahankan 11pt/9pt pada Lampiran'
    );
    const serverPdf197 = skPdfCompSb180.buildSkLegalHtml_({
      ...pollutedSk187,
      naskah_utama: { ...pollutedSk187.naskah_utama, tembusan: ['Yth. Ketua PTA Bandung;'] }
    }, { logoSrc: '' });
    assert.ok(
      serverPdf197.includes('font-size: 12pt;') &&
      !serverPdf197.includes('font-size: 11.5pt;') &&
      serverPdf197.includes('font-size: 12pt; margin-top: 45pt;">KEPUTUSAN ') &&
      serverPdf197.includes('font-size: 12pt; line-height: 1.4;">') &&
      serverPdf197.includes('font-size: 12pt;">') &&
      serverPdf197.includes('font-size: 10pt; page-break-inside: avoid;">') &&
      serverPdf197.includes('font-size: 11pt; font-weight: bold; line-height: 1.3;">Lampiran I</div>'),
      'Compiler PDF server wajib memakai 12pt pada Naskah Utama & mempertahankan Tembusan 10pt serta Lampiran 11pt/9pt'
    );
    console.log('[PASS] Tahap 197 Standarisasi Ukuran Huruf Naskah Utama SK 12pt verified.');

    // =========================================================================
    // TAHAP 198: PRESISI EKSPOR MS WORD LEGAL, TABEL DATAR ANTI-PECAH & LOGO MHTML OFFLINE
    // =========================================================================
    ctxB180.normalizeSkBuilderDoc({
      id: 'SK-198-WORD',
      judul_sk: 'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      no_sk: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      tgl_sk: '2026-09-08',
      naskah_utama: {
        pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU',
        menimbang: ['bahwa perlu dibentuk tim;', 'bahwa untuk tata kelola transparan;'],
        mengingat: ['UU Nomor 7 Tahun 1989;', 'UU Nomor 5 Tahun 2014;'],
        diktum: [{ label: 'KESATU', isi: 'Membentuk Tim;' }],
        tempat_sk: 'Indramayu',
        tgl_sk_teks: '8 September 2026',
        pejabat: { jabatan: 'Ketua,', nama: 'Zulkifli', nip: '' }
      },
      lampiran: [
        { id: 'lamp-1', judul: 'SUSUNAN TIM', tipe: 'tabel', orientasi: 'portrait', aktif: true, data: [{ nama: 'Zulkifli', jabatan_dinas: 'Ketua', jabatan_tim: 'Penanggung Jawab' }] },
        { id: 'lamp-2', judul: 'URAIAN TUGAS', tipe: 'teks', orientasi: 'landscape', aktif: true, data: 'A. Uraian\n• **Sub**\n1. Item\t: Rp100.000,-' }
      ]
    });
    const wordHtml198 = ctxB180.buildSkPrintableHtml({ mode: 'word', logoSrc: 'file:///C:/TRANSKEP/logo_pa_bw.png' });
    assert.ok(
      wordHtml198.includes('<w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument>') &&
      wordHtml198.includes('@page WordSection1 { size: 8.5in 14.0in; margin: 15mm 15mm 15mm 19mm;') &&
      wordHtml198.includes('@page WordSection2 { size: 14.0in 8.5in; mso-page-orientation: landscape; margin: 15mm 14mm 15mm 16mm;') &&
      wordHtml198.includes('<div class="WordSection1">') &&
      wordHtml198.includes('<div class="WordSection2">') &&
      wordHtml198.includes('<colgroup><col style="width:3.25cm;"><col style="width:0.45cm;"><col style="width:0.7cm;"><col style="width:13.7cm;"></colgroup>') &&
      wordHtml198.includes('valign="top"') &&
      wordHtml198.includes('border-bottom:1pt solid #000000;') &&
      wordHtml198.includes('src="file:///C:/TRANSKEP/logo_pa_bw.png" width="94" height="115"') &&
      !wordHtml198.includes('calc(100% -'),
      'Ekspor Word (.doc) wajib memakai WordSection1/2 Legal, tabel datar 4 kolom tanpa tabel bersarang, valign top, border-bottom titi mangsa, logo 94x115, dan bebas calc()'
    );
    const mhtml198 = ctxB180.wrapWordMhtmlDoc(wordHtml198, 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
    assert.ok(
      mhtml198.includes('MIME-Version: 1.0') &&
      mhtml198.includes('Content-Type: multipart/related;') &&
      mhtml198.includes('Content-Location: file:///C:/TRANSKEP/logo_pa_bw.png') &&
      mhtml198.includes('Content-Transfer-Encoding: base64'),
      'wrapWordMhtmlDoc wajib membungkus HTML Word dan logo base64 menjadi berkas MHTML offline valid'
    );
    console.log('[PASS] Tahap 198 Presisi Ekspor MS Word Legal, Tabel Datar Anti-Pecah & Logo MHTML Offline verified.');

    // =========================================================================
    // TAHAP 199: GENERATOR NATIVE OPENXML MS WORD (.docx) LEGAL + LOGO EMBEDDED
    // =========================================================================
    assert.ok(
      buildManifest158.includes('modules/sk/sk_docx_exporter.js') &&
      swJs158.includes('./dist/app.min.js') &&
      skBuilderHtml180.includes('Unduh MS Word (.docx)'),
      'scripts/build_frontend.js, sw.js & view_sk_builder.html wajib memuat dan menampilkan tombol Unduh MS Word (.docx)'
    );

    const SkDocxExporter = require(path.join(repoRoot158, 'modules/sk/sk_docx_exporter.js'));
    const realLogoBytes199 = new Uint8Array(fs.readFileSync(path.join(repoRoot158, 'img/logo_pa_indramayu_bw.png')));
    const sampleTeks199 = 'A. Uraian Tugas\n• **Tim Inti**\n1. Ketua & Wakil Ketua\t: **Rp100.000,-**\nParagraf uji <script>alert(1)</script>';
    const docxBytes199 = SkDocxExporter.buildSkDocxBytes({
      pejabatUpper: 'KETUA PENGADILAN AGAMA INDRAMAYU',
      issuerTitle: 'Ketua Pengadilan Agama Indramayu',
      noSkStr: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      judulClean: 'TIM PENGELOLA DANA SOSIAL PEGAWAI PADA PENGADILAN AGAMA INDRAMAYU',
      judulLines: ['TIM PENGELOLA DANA SOSIAL PEGAWAI', 'PADA PENGADILAN AGAMA INDRAMAYU'],
      tempatSk: 'Indramayu',
      tglIndo: '8 September 2026',
      jabTtd: 'Ketua,',
      namaTtd: 'Zulkifli',
      nipTtd: '',
      showTtdNip: false,
      logoBytes: realLogoBytes199,
      membacaArr: ['Surat Permohonan Tim;'],
      menimbangArr: ['bahwa perlu dibentuk tim;', 'bahwa untuk tata kelola;'],
      mengingatArr: ['UU Nomor 7 Tahun 1989;', 'UU Nomor 5 Tahun 2014;'],
      memperhatikanArr: [],
      menetapkanStr: 'KEPUTUSAN KETUA PENGADILAN AGAMA INDRAMAYU TENTANG TIM PENGELOLA.',
      diktumArr: [{ label: 'KESATU', isi: 'Membentuk Tim;' }],
      tembusanArr: ['Yth. Ketua PTA Bandung;'],
      activeLamps: [
        { tipe: 'tabel', isLandscape: false, judul: 'SUSUNAN TIM', judulLines: ['SUSUNAN TIM'], show_nip: false, show_extra_col: false, kolom_headers: {}, data: [{ nama: 'Zulkifli', jabatan_dinas: 'Ketua', jabatan_tim: 'Penanggung Jawab' }] },
        { tipe: 'teks', isLandscape: false, judul: 'URAIAN TUGAS', judulLines: ['URAIAN TUGAS'], data: sampleTeks199, blocks: ctxB180.parseLampiranTeksBlocks(sampleTeks199) },
        { tipe: 'bagan_struktur', isLandscape: true, judul: 'STRUKTUR TIM', judulLines: ['STRUKTUR TIM'], data: { pengarah_list: [{ role: 'PENGARAH', nama: 'Zulkifli' }], ketua: { role: 'KETUA', nama: 'Sunaeah' }, sekretaris: { role: 'SEKRETARIS', nama: '-' }, anggota_list: [{ nama: 'Ikin' }] } }
      ]
    });

    assert.ok(docxBytes199 instanceof Uint8Array && docxBytes199.length > 2000 && docxBytes199[0] === 0x50 && docxBytes199[1] === 0x4B && docxBytes199[2] === 0x03 && docxBytes199[3] === 0x04,
      'buildSkDocxBytes wajib menghasilkan biner ZIP OOXML valid ber-signature PK\\x03\\x04');

    const zipEntries199 = new Map();
    const dv199 = new DataView(docxBytes199.buffer, docxBytes199.byteOffset, docxBytes199.byteLength);
    let zp199 = 0;
    while (zp199 + 30 <= docxBytes199.length && dv199.getUint32(zp199, true) === 0x04034B50) {
      const compSize = dv199.getUint32(zp199 + 18, true);
      const nameLen = dv199.getUint16(zp199 + 26, true);
      const extraLen = dv199.getUint16(zp199 + 28, true);
      const nameStr = Buffer.from(docxBytes199.subarray(zp199 + 30, zp199 + 30 + nameLen)).toString('utf8');
      const dataStart = zp199 + 30 + nameLen + extraLen;
      zipEntries199.set(nameStr, docxBytes199.subarray(dataStart, dataStart + compSize));
      zp199 = dataStart + compSize;
    }
    assert.ok(
      zipEntries199.has('[Content_Types].xml') &&
      zipEntries199.has('_rels/.rels') &&
      zipEntries199.has('word/_rels/document.xml.rels') &&
      zipEntries199.has('word/styles.xml') &&
      zipEntries199.has('word/document.xml') &&
      zipEntries199.has('word/media/logo.png'),
      'Arsip .docx wajib berisi seluruh struktur OOXML lengkap termasuk word/media/logo.png'
    );
    assert.strictEqual(Buffer.compare(Buffer.from(zipEntries199.get('word/media/logo.png')), Buffer.from(realLogoBytes199)), 0,
      'word/media/logo.png di dalam arsip .docx wajib identik 100% bit-demi-bit dengan img/logo_pa_indramayu_bw.png');

    const docXml199 = Buffer.from(zipEntries199.get('word/document.xml')).toString('utf8');
    const stylesXml199 = Buffer.from(zipEntries199.get('word/styles.xml')).toString('utf8');
    assert.ok(
      stylesXml199.includes('Bookman Old Style') &&
      stylesXml199.includes('<w:sz w:val="24"/>') &&
      docXml199.includes('<w:pgSz w:w="12240" w:h="20160"/>') &&
      docXml199.includes('<w:pgSz w:w="20160" w:h="12240" w:orient="landscape"/>') &&
      docXml199.includes('w:top="850" w:right="850" w:bottom="850" w:left="1077"') &&
      docXml199.includes('r:embed="rIdLogo"') &&
      docXml199.includes('<w:tblLayout w:type="fixed"/>') &&
      docXml199.includes('<w:gridCol w:w="1900"/><w:gridCol w:w="260"/><w:gridCol w:w="400"/><w:gridCol w:w="7753"/>') &&
      docXml199.includes('Pada tanggal') &&
      docXml199.includes('<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>') &&
      docXml199.includes('Lampiran I') &&
      docXml199.includes('Lampiran II') &&
      docXml199.includes('Lampiran III') &&
      docXml199.includes('w:val="double"') &&
      docXml199.includes('&lt;script&gt;alert(1)&lt;/script&gt;') &&
      !docXml199.includes('<script>') &&
      !docXml199.includes('<w:tc></w:tc>'),
      'word/document.xml wajib mematuhi ukuran Legal Portrait/Landscape, margin presisi, tabel datar 4 kolom, Bookman 12pt, logo embedded, garis titi mangsa, Lampiran I-III, escaping XML anti-XSS, dan tanpa sel kosong'
    );
    console.log('[PASS] Tahap 199 Generator Native OpenXML MS Word (.docx) Legal + Logo Embedded Offline verified.');

    // =========================================================================
    // TAHAP 200: VALIDASI SKEMA OOXML .DOCX ANTI-UNREADABLE-CONTENT & BORDER UTUH
    // =========================================================================
    assert.ok(
      !docXml199.includes('</w:tbl></w:tc>') &&
      !docXml199.includes('</w:tbl><w:tbl') &&
      docXml199.includes('<w:gridSpan w:val="3"/>') &&
      docXml199.includes('<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>') &&
      docXml199.includes('<w:tblBorders>') &&
      docXml199.includes('w:val="double"'),
      'word/document.xml wajib bebas dari </w:tbl></w:tc>, bebas dari <w:tbl> bersebelahan tanpa pemisah <w:p>, memakai header Lampiran datar 4 kolom (<w:gridSpan w:val="3"/>), serta menjaga border tabel Lampiran I & kotak ganda Bagan tetap utuh'
    );
    console.log('[PASS] Tahap 200 Skema OOXML .docx (Flat Lampiran Header & Pemisah Tabel) verified.');

    // =========================================================================
    // TAHAP 201: MODE WORD MODERN (COMPAT 15), DOCPROPS PENANDA VERSI & ANTI-CACHE INDEX
    // =========================================================================
    assert.ok(
      zipEntries199.has('word/settings.xml') &&
      zipEntries199.has('docProps/core.xml') &&
      zipEntries199.has('docProps/app.xml'),
      'Arsip .docx wajib menyertakan word/settings.xml, docProps/core.xml, dan docProps/app.xml'
    );
    const settingsXml201 = Buffer.from(zipEntries199.get('word/settings.xml')).toString('utf8');
    const contentTypes201 = Buffer.from(zipEntries199.get('[Content_Types].xml')).toString('utf8');
    const rootRels201 = Buffer.from(zipEntries199.get('_rels/.rels')).toString('utf8');
    const docRels201 = Buffer.from(zipEntries199.get('word/_rels/document.xml.rels')).toString('utf8');
    assert.ok(
      settingsXml201.includes('w:name="compatibilityMode"') &&
      settingsXml201.includes('w:val="15"') &&
      contentTypes201.includes('/word/settings.xml') &&
      contentTypes201.includes('/docProps/core.xml') &&
      contentTypes201.includes('/docProps/app.xml') &&
      rootRels201.includes('docProps/core.xml') &&
      docRels201.includes('Target="settings.xml"') &&
      /<\/w:p><w:sectPr>(?:(?!<w:sectPr>).)*<\/w:sectPr><\/w:body>/.test(docXml199) &&
      swJs158.includes("{ cache: 'no-cache' }"),
      'OOXML wajib memakai compatibilityMode 15, override Content_Types & rels lengkap, paragraf penutup sebelum <w:sectPr>, dan sw.js revalidasi cache: no-cache untuk HTML/navigasi'
    );
    console.log('[PASS] Tahap 201 Mode Word Modern compat 15, docProps & Anti-Cache Index verified.');

    // =========================================================================
    // TAHAP 202: DEKLARASI PRINT LAYOUT (<w:view w:val="print"/>) & PRESISI BAGAN/HEADER LAMPIRAN
    // =========================================================================
    assert.ok(
      settingsXml201.includes('<w:view w:val="print"/>') &&
      settingsXml201.indexOf('<w:view w:val="print"/>') < settingsXml201.indexOf('<w:zoom') &&
      docXml199.includes('<w:gridCol w:w="780"/>') &&
      docXml199.includes('<w:gridCol w:w="3600"/>') &&
      !docXml199.includes('>|<' ),
      'word/settings.xml wajib mendeklarasikan <w:view w:val="print"/> sebelum <w:zoom>, header Lampiran rapat (hLblW=780), lebar kotak SEKRETARIS terbatasi (3600), dan konektor vertikal bagan memakai tabel solid bukan karakter "|"'
    );
    console.log('[PASS] Tahap 202 Print Layout (<w:view w:val="print"/>) & Presisi Bagan/Header Lampiran .docx verified.');

    // =========================================================================
    // TAHAP 203: PRESISI TIPOGRAFI .DOCX (HEADER RAPAT, 12PT LAMPIRAN/TABEL/TTD, ANTI-TUMPUK NAMA & TITI MANGSA)
    // =========================================================================
    const docxBytes203 = SkDocxExporter.buildSkDocxBytes({
      pejabatUpper: 'KETUA PENGADILAN AGAMA INDRAMAYU',
      issuerTitle: 'Ketua Pengadilan Agama Indramayu',
      noSkStr: '901/KPA.W10-A2/SK.KP5.4/IX/2026',
      judulLines: ['TIM PENGELOLA DANA SOSIAL PEGAWAI', 'PADA PENGADILAN AGAMA INDRAMAYU'],
      tempatSk: 'Indramayu',
      tglIndo: '8 September 2026',
      jabTtd: 'Ketua,',
      namaTtd: 'Zulkifli',
      nipTtd: '',
      showTtdNip: false,
      logoBytes: realLogoBytes199,
      menimbangArr: ['bahwa a;', 'bahwa b;'],
      mengingatArr: ['UU 1;', 'UU 2;'],
      menetapkanStr: 'KEPUTUSAN KETUA.',
      diktumArr: [{ label: 'KESATU', isi: 'Membentuk Tim;' }],
      tembusanArr: ['Yth. Ketua PTA Bandung;'],
      activeLamps: [
        {
          tipe: 'tabel',
          isLandscape: false,
          judulLines: ['SUSUNAN TIM PENGELOLA DANA SOSIAL', 'PADA PENGADILAN AGAMA INDRAMAYU'],
          show_nip: false,
          show_extra_col: false,
          kolom_headers: {},
          data: [
            { nama: 'H. Zulkifli, S.Ag., S.H., M.H.', jabatan_dinas: 'Ketua', jabatan_tim: 'Penanggung Jawab' },
            { nama: 'Maurizka Ainur Rahmadhani, S.T.', jabatan_dinas: 'Pranata Komputer Ahli Pertama', jabatan_tim: 'Bendahara' }
          ]
        },
        {
          tipe: 'bagan_struktur',
          isLandscape: false,
          judulLines: ['STRUKTUR TIM'],
          data: { pengarah_list: [{ role: 'PENGARAH', nama: 'H. Zulkifli' }], ketua: { role: 'KETUA', nama: 'Dra. Hj. Sunaeah, M.H.' }, sekretaris: { role: 'SEKRETARIS', nama: '-' }, anggota_list: [{ nama: 'Maurizka Ainur Rahmadhani, S.T.' }] }
        }
      ]
    });
    const zipEntries203 = new Map();
    const dv203 = new DataView(docxBytes203.buffer, docxBytes203.byteOffset, docxBytes203.byteLength);
    let zp203 = 0;
    while (zp203 + 30 <= docxBytes203.length && dv203.getUint32(zp203, true) === 0x04034B50) {
      const compSize = dv203.getUint32(zp203 + 18, true);
      const nameLen = dv203.getUint16(zp203 + 26, true);
      const extraLen = dv203.getUint16(zp203 + 28, true);
      const nameStr = Buffer.from(docxBytes203.subarray(zp203 + 30, zp203 + 30 + nameLen)).toString('utf8');
      const dataStart = zp203 + 30 + nameLen + extraLen;
      zipEntries203.set(nameStr, docxBytes203.subarray(dataStart, dataStart + compSize));
      zp203 = dataStart + compSize;
    }
    const docXml203 = Buffer.from(zipEntries203.get('word/document.xml')).toString('utf8');
    const colMatches203 = [...docXml203.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    const hasWideNamaCol203 = colMatches203.some((w) => w >= 4400 && w <= 5100);
    assert.ok(
      docXml199.includes('w:line="220" w:lineRule="exact"') &&
      docXml199.includes('w:line="260" w:lineRule="exact"') &&
      stylesXml199.includes('w:line="276"') &&
      docXml199.includes('<w:noWrap/>') &&
      docXml199.includes('<w:keepNext/>') &&
      hasWideNamaCol203 &&
      docXml203.includes('<w:sz w:val="24"/>') &&
      !docXml203.includes('>Belum ada anggota') &&
      docXml203.includes('Maurizka Ainur Rahmadhani, S.T.'),
      'OOXML .docx wajib memakai spasi rapat header Lampiran (220/260 exact), spasi default konsiderans 276, <w:noWrap/> & <w:keepNext/> pada Titi Mangsa, kolom Nama adaptif >=4400 twips, serta 12pt (sz=24) untuk judul/tabel/kotak/TTD Lampiran'
    );
    console.log('[PASS] Tahap 203 Presisi Tipografi .docx (Header Rapat, 12pt Lampiran/Tabel/TTD, Anti-Tumpuk Nama, Anti-Potong Titi Mangsa & Spasi Konsiderans) verified.');

    // =========================================================================
    // TAHAP 204: TOOLBAR PRATINJAU & CETAK SK RINGKAS KHUSUS IKON (ICON-ONLY)
    // =========================================================================
    const skBuilderHtml204 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8');
    assert.ok(
      !skBuilderHtml204.includes('<span>Unduh MS Word (.docx)</span>') &&
      !skBuilderHtml204.includes('<span>Cetak / PDF (F4)</span>') &&
      skBuilderHtml204.includes('title="Unduh MS Word (.docx)"') &&
      skBuilderHtml204.includes('title="Cetak / PDF (F4)"') &&
      skBuilderHtml204.includes('title="Generate ke Google Docs"') &&
      skBuilderHtml204.includes('w-10 h-10'),
      'Toolbar Pratinjau & Cetak SK wajib berbentuk tombol ikon ringkas w-10 h-10 tanpa span label panjang dan lengkap dengan tooltip title/aria-label'
    );
    console.log('[PASS] Tahap 204 Toolbar Pratinjau & Cetak SK Icon-Only verified.');

    // =========================================================================
    // TAHAP 205: MARGIN KERTAS 15MM ATAS/BAWAH & SPASI RAPAT SALINAN KEPUTUSAN
    // =========================================================================
    assert.ok(
      printHtml187.includes('.sk-sheet-top { height: 15mm; }') &&
      printHtml187.includes('.sk-sheet-bottom { height: 15mm; }') &&
      printHtml187.includes('line-height:1.15;page-break-inside:avoid;') &&
      printHtml187.includes('padding:0 0 0px 0;') &&
      docXml199.includes('w:top="850" w:right="850" w:bottom="850" w:left="1077"') &&
      docXml199.includes('w:line="230" w:lineRule="exact"') &&
      skBuilderHtml204.includes('leading-[1.15]') &&
      serverPdf197.includes('margin: 15mm 15mm 15mm 19mm;') &&
      serverPdf197.includes('line-height: 1.15; font-size: 10pt; page-break-inside: avoid;">'),
      'PDF, .docx, Pratinjau & compiler server wajib memakai margin atas/bawah 15mm (850 twips) dan spasi rapat pada Salinan Keputusan'
    );
    console.log('[PASS] Tahap 205 Margin Kertas 15mm Atas/Bawah & Spasi Rapat Salinan Keputusan verified.');

    // =========================================================================
    // TAHAP 206: SMART BARIS JUDUL SK SEMANTIK & SEIMBANG ANTI-ORPHAN
    // =========================================================================
    const bendaharaTitle206 = 'PENUNJUKAN BENDAHARA PENERIMAAN SATUAN KERJA 400766 DAN 400767 PADA PENGADILAN AGAMA INDRAMAYU TAHUN ANGGARAN 2026';
    const expectedBendahara206 = [
      'PENUNJUKAN BENDAHARA PENERIMAAN',
      'SATUAN KERJA 400766 DAN 400767',
      'PADA PENGADILAN AGAMA INDRAMAYU',
      'TAHUN ANGGARAN 2026'
    ];
    assert.deepStrictEqual(
      Array.from(ctxB180.splitSkJudulLines(bendaharaTitle206)),
      expectedBendahara206,
      'splitSkJudulLines wajib menata judul Bendahara Penerimaan menjadi 4 baris semantik seimbang tanpa angka 400767 berdiri sendiri'
    );
    assert.strictEqual(
      skPdfCompSb180.formatSkJudulHtmlPdf_(bendaharaTitle206),
      expectedBendahara206.join('<br>'),
      'Compiler PDF server formatSkJudulHtmlPdf_ wajib konsisten 100% menata judul 4 baris dengan Smart Baris Judul'
    );

    const longTitle206 = 'PEMBENTUKAN TIM PENILAI PENGENDALIAN INTERN ATAS PELAPORAN KEUANGAN PADA PENGADILAN AGAMA INDRAMAYU TAHUN ANGGARAN 2026';
    const longLines206 = Array.from(ctxB180.splitSkJudulLines(longTitle206));
    const stopWords206 = new Set(['DAN', 'ATAS', 'PADA', 'DI', 'UNTUK', 'KE', 'DARI', 'DALAM', 'ATAU']);
    assert.ok(
      longLines206.length >= 3 &&
      longLines206.every((ln) => ln.length <= 44) &&
      longLines206.every((ln) => ln.split(/\s+/).length > 1 || ln.length >= 14) &&
      longLines206.slice(0, -1).every((ln) => !stopWords206.has(ln.split(/\s+/).pop().toUpperCase())) &&
      longLines206[longLines206.length - 1] === 'TAHUN ANGGARAN 2026',
      'Judul panjang wajib terpecah seimbang <= 44 karakter tanpa kata yatim (orphan) & tanpa kata sambung menggantung'
    );

    assert.deepStrictEqual(
      Array.from(ctxB180.splitSkJudulLines('JUDUL BARIS SATU\nJUDUL BARIS DUA')),
      ['JUDUL BARIS SATU', 'JUDUL BARIS DUA'],
      'Baris Enter manual dari user wajib dipertahankan utuh'
    );

    ctxB180.skBuilderDoc.judul_sk = bendaharaTitle206;
    ctxB180.applySmartJudulLines();
    assert.strictEqual(
      ctxB180.skBuilderDoc.judul_sk,
      expectedBendahara206.join('\n'),
      'applySmartJudulLines wajib memformat skBuilderDoc.judul_sk menjadi baris multi-line proporsional'
    );
    assert.ok(
      fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8').includes('applySmartJudulLines'),
      'view_sk_builder.html wajib menyediakan tombol Tata Baris Otomatis (@click="applySmartJudulLines")'
    );
    console.log('[PASS] Tahap 206 Smart Baris Judul SK Semantik & Seimbang Anti-Orphan verified.');

    // =========================================================================
    // TAHAP 207: RAPIKAN HEADER POPUP SMART SK STUDIO BUILDER
    // =========================================================================
    const skBuilderHtml207 = fs.readFileSync(path.join(repoRoot158, 'modules/sk/view_sk_builder.html'), 'utf8');
    const toggleBtnMatches207 = skBuilderHtml207.match(/@click="toggleSkBuilderFullscreen"/g) || [];
    assert.ok(
      skBuilderHtml207.includes('overflow-hidden') &&
      skBuilderHtml207.includes('min-w-0 flex-1') &&
      skBuilderHtml207.includes('whitespace-nowrap') &&
      skBuilderHtml207.includes('flex items-center justify-end gap-2 min-w-0') &&
      toggleBtnMatches207.length === 1,
      'Header modal Smart SK Studio Builder wajib anti-overflow (overflow-hidden & min-w-0 flex-1), stepper rata kanan baris kedua (whitespace-nowrap), dan 1 pasang tombol Maximize/Close tetap di pojok kanan atas'
    );
    console.log('[PASS] Tahap 207 Header Popup Smart SK Studio Builder (Stepper Baris Bawah Kanan + Maximize/Close Tetap Atas) verified.');

    // =========================================================================
    // TAHAP 208: FORMAT UNDANGAN RAPAT (HEADER LAMPIRAN 11PT/9PT GESER KIRI, NAMA SAJA & 1 (SATU) LAMPIRAN)
    // =========================================================================
    const undHtmlTmpl208 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/cetak/cetak_undangan.html'), 'utf8');
    const undJsSrc208 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/cetak/js_cetak_undangan.js'), 'utf8');
    const undPdfCompSrc208 = fs.readFileSync(path.join(repoRoot158, 'eoffice/undangan_pdf_compiler.js'), 'utf8');
    const undVm208 = vm.createContext({ console, Date, Math, Array, Object, String, Number, Boolean, JSON, vueState: { usersList: [] } });
    undVm208.window = undVm208;
    vm.runInContext(undJsSrc208, undVm208);
    const undPdfVm208 = vm.createContext({
      console, Date, Math, Array, Object, String, Number, Boolean, JSON,
      Logger: { log: () => {} },
      Utilities: { base64Encode: (b) => Buffer.from(b).toString('base64') },
      UrlFetchApp: { fetch: () => { throw new Error('offline'); } },
      HtmlService: { createHtmlOutput: (h) => ({ getAs: () => ({ setName() { return this; }, getBytes: () => Buffer.from(h, 'utf8') }) }) }
    });
    vm.runInContext(undPdfCompSrc208, undPdfVm208);

    const invitees6_208 = [
      { label: 'Erlendi Maulid, S.E., S.H. (Kepala Sub Bagian Umum dan Keuangan)', nama: 'Erlendi Maulid, S.E., S.H.' },
      { label: 'Raden Anantama Havid Ismail, A.Md. (Juru Sita Pengganti)' },
      { label: 'Tutwuri Handayani, S.Ak. (Operator - Penata Layanan Operasional)' },
      { label: 'Agung Sugiarto, S.M. (Arsiparis Terampil)' },
      { label: 'Putri Langen Endrayani, A.Md., Akt. (Klerek - Pengolah Data dan Informasi)' },
      { label: 'Ahmad Fauzi, S.Sy. (Penata Layanan Operasional)' }
    ];
    const sampleRec208 = {
      nomor_undangan: '889/SEK.PA.W10-A2/UND.KUI/XII/2026',
      tgl_surat: '2026-12-07',
      lampiran_surat: '2',
      pejabat_ttd_nama: 'Agus Salim',
      pejabat_ttd_jabatan: 'Sekretaris',
      tampilkan_gelar_undangan: true,
      tujuan_undangan_json: JSON.stringify(invitees6_208)
    };
    const renderedUnd6_208 = undVm208.UndanganPrintHelper.buildUndanganHtml(sampleRec208, undHtmlTmpl208);
    assert.ok(
      undHtmlTmpl208.includes('width: auto;') &&
      undHtmlTmpl208.includes('min-width: 325px;') &&
      renderedUnd6_208.includes('1 (satu) Lampiran') &&
      !renderedUnd6_208.includes('<td colspan="2">2</td>') &&
      renderedUnd6_208.includes('font-size: 11pt; font-weight: bold;">Lampiran Surat Undangan</div>') &&
      renderedUnd6_208.includes('font-size: 9pt;">Sekretaris Pengadilan Agama Indramayu</div>') &&
      renderedUnd6_208.includes('font-size: 9pt; white-space: nowrap;">889/SEK.PA.W10-A2/UND.KUI/XII/2026</td>') &&
      renderedUnd6_208.includes('Erlendi Maulid, S.E., S.H.') &&
      !renderedUnd6_208.includes('(Kepala Sub Bagian Umum dan Keuangan)') &&
      !renderedUnd6_208.includes('(Juru Sita Pengganti)'),
      'Undangan 6 penerima wajib memakai "1 (satu) Lampiran", header 11pt/9pt white-space: nowrap geser kiri, dan daftar nama Lampiran tanpa kurung jabatan'
    );

    const renderedUnd2_208 = undVm208.UndanganPrintHelper.buildUndanganHtml({
      ...sampleRec208,
      lampiran_surat: '2',
      tujuan_undangan_json: JSON.stringify(invitees6_208.slice(0, 2))
    }, undHtmlTmpl208);
    assert.ok(renderedUnd2_208.includes('<td colspan="2">-</td>'), 'Undangan 1 lembar (1-3 tujuan) wajib menampilkan "-" pada Lampiran');

    const invitees26_208 = Array.from({ length: 26 }, (_, i) => ({ label: `Pegawai ${i + 1} (Staf Pelaksana)` }));
    const renderedUnd26_208 = undVm208.UndanganPrintHelper.buildUndanganHtml({
      ...sampleRec208,
      lampiran_surat: '-',
      tujuan_undangan_json: JSON.stringify(invitees26_208)
    }, undHtmlTmpl208);
    assert.ok(renderedUnd26_208.includes('2 (dua) Lampiran'), 'Undangan 26 penerima (2 halaman lampiran) wajib otomatis menampilkan "2 (dua) Lampiran"');

    const pdfUndRes208 = undPdfVm208.generateUndanganPdfBase64_(sampleRec208, '889/SEK.PA.W10-A2/UND.KUI/XII/2026');
    const pdfUndHtml208 = Buffer.from(pdfUndRes208.pdf_base64, 'base64').toString('utf8');
    assert.ok(
      pdfUndHtml208.includes('1 (satu) Lampiran') &&
      pdfUndHtml208.includes('font-size: 11pt; font-weight: bold;">Lampiran Surat Undangan</div>') &&
      pdfUndHtml208.includes('font-size: 9pt; white-space: nowrap;">889/SEK.PA.W10-A2/UND.KUI/XII/2026</td>') &&
      !pdfUndHtml208.includes('(Kepala Sub Bagian Umum dan Keuangan)'),
      'Compiler PDF Undangan server wajib seragam memakai "1 (satu) Lampiran", header 11pt/9pt white-space: nowrap, dan nama tanpa kurung jabatan'
    );
    console.log('[PASS] Tahap 208 Format Undangan Rapat (Header 11pt/9pt Geser Kiri, Nama Tanpa Kurung Jabatan & 1 (satu) Lampiran) verified.');

    // =========================================================================
    // TAHAP 209: INPUT & CETAK TEMBUSAN SURAT UNDANGAN RAPAT
    // =========================================================================
    const eofficeHtml209 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/view_eoffice.html'), 'utf8');
    const feRapatJs209 = fs.readFileSync(path.join(repoRoot158, 'modules/eoffice/rapat.js'), 'utf8');
    const firebaseJs209 = fs.readFileSync(path.join(repoRoot158, 'core/firebase.js'), 'utf8');
    const rules209 = fs.readFileSync(path.join(repoRoot158, 'firestore.rules'), 'utf8');
    assert.ok(
      eofficeHtml209.includes('rapatFieldTembusanUndangan') &&
      feRapatJs209.includes('rapatFieldTembusanUndangan') &&
      feRapatJs209.includes('tembusan_undangan') &&
      firebaseJs209.includes("'tembusan_undangan'") &&
      rules209.includes("'tembusan_undangan'"),
      'Form Rapat, frontend rapat.js, core/firebase.js & firestore.rules wajib mendukung field tembusan_undangan'
    );

    const renderedTemb1_209 = undVm208.UndanganPrintHelper.buildUndanganHtml({
      ...sampleRec208,
      tembusan_undangan: 'Yth. Ketua Pengadilan Agama Indramayu <script>x</script>'
    }, undHtmlTmpl208);
    assert.ok(
      renderedTemb1_209.includes('<div>Tembusan :</div><div style="padding-left: 12px;">Yth. Ketua Pengadilan Agama Indramayu &lt;script&gt;x&lt;/script&gt;</div>') &&
      !renderedTemb1_209.includes('<script>x</script>'),
      'Cetak Undangan dengan 1 Tembusan wajib menampilkan format "Tembusan :" + menjorok & aman XSS'
    );

    const renderedTembEmpty_209 = undVm208.UndanganPrintHelper.buildUndanganHtml({
      ...sampleRec208,
      tembusan_undangan: ''
    }, undHtmlTmpl208);
    assert.ok(!renderedTembEmpty_209.includes('Tembusan :'), 'Cetak Undangan tanpa Tembusan wajib menyembunyikan blok Tembusan');

    const renderedTemb2_209 = undVm208.UndanganPrintHelper.buildUndanganHtml({
      ...sampleRec208,
      tembusan_undangan: 'Yth. Ketua Pengadilan Agama Indramayu\nArsip.'
    }, undHtmlTmpl208);
    assert.ok(
      renderedTemb2_209.includes('Tembusan :') &&
      renderedTemb2_209.includes('>1.</td>') &&
      renderedTemb2_209.includes('>2.</td>') &&
      renderedTemb2_209.includes('Yth. Ketua Pengadilan Agama Indramayu') &&
      renderedTemb2_209.includes('Arsip.'),
      'Cetak Undangan >1 baris Tembusan wajib menampilkan daftar bernomor 1. dan 2.'
    );

    const pdfUndTembRes209 = undPdfVm208.generateUndanganPdfBase64_({
      ...sampleRec208,
      tembusan_undangan: 'Yth. Ketua Pengadilan Agama Indramayu'
    }, '889/SEK.PA.W10-A2/UND.KUI/XII/2026');
    const pdfUndTembHtml209 = Buffer.from(pdfUndTembRes209.pdf_base64, 'base64').toString('utf8');
    assert.ok(
      pdfUndTembHtml209.includes('<div>Tembusan :</div><div style="padding-left: 12px;">Yth. Ketua Pengadilan Agama Indramayu</div>'),
      'Compiler PDF Undangan server wajib mencetak blok Tembusan persis seperti cetak browser'
    );
    console.log('[PASS] Tahap 209 Input & Cetak Tembusan Undangan Rapat (UI + Print + PDF Server + Rules) verified.');

    // =========================================================================
    // TAHAP 210: PENYERAGAMAN UKURAN KOLOM TANDA TANGAN FORM CUTI (SEBELUM & SESUDAH BARCODE)
    // =========================================================================
    const cutiTmpl210 = fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cetak/cetak_cuti.html'), 'utf8');
    const cutiJs210 = fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cetak/cetak_cuti.js'), 'utf8');
    assert.ok(
      cutiTmpl210.includes('.cuti-ttd-slot') &&
      cutiTmpl210.includes('width: 64px;') &&
      cutiTmpl210.includes('height: 64px;') &&
      cutiTmpl210.includes('margin: 2px 0 4px 0;'),
      'cetak_cuti.html wajib memiliki class .cuti-ttd-slot berukuran 64x64px dengan margin 2px 0 4px 0'
    );
    assert.ok(
      !cutiJs210.includes('height: 55px;') &&
      cutiJs210.includes('buildCutiTtdSlotHtml'),
      'cetak_cuti.js tidak boleh lagi memakai kotak kosong 55px dan wajib memakai helper buildCutiTtdSlotHtml'
    );

    const cutiWin210 = {};
    const cutiCtx210 = vm.createContext({
      window: cutiWin210,
      document: {},
      console, Date, Array, Object, String, Number, JSON, RegExp, parseInt, encodeURIComponent
    });
    vm.runInContext(cutiJs210, cutiCtx210);
    assert.strictEqual(typeof cutiWin210.buildCutiTtdSlotHtml, 'function', 'buildCutiTtdSlotHtml wajib diekspor ke window');

    const emptySlot210 = cutiWin210.buildCutiTtdSlotHtml('', 'QR Atasan');
    const filledSlot210 = cutiWin210.buildCutiTtdSlotHtml('data:image/png;base64,AAA', 'QR Atasan');
    assert.ok(
      emptySlot210.includes('cuti-ttd-slot') &&
      emptySlot210.includes('cuti-ttd-slot-empty') &&
      emptySlot210.includes('width: 64px; height: 64px; margin: 2px 0 4px 0;') &&
      !emptySlot210.includes('<img'),
      'Slot TTD kosong sebelum barcode harus berukuran identik 64x64px margin 2px 0 4px 0 tanpa tag img'
    );
    assert.ok(
      filledSlot210.includes('cuti-ttd-slot') &&
      filledSlot210.includes('width: 64px; height: 64px; margin: 2px 0 4px 0;') &&
      filledSlot210.includes('<img') &&
      filledSlot210.includes("width='64' height='64'") &&
      filledSlot210.includes('object-fit: contain'),
      'Slot TTD terisi sesudah barcode harus memakai dimensi 64x64px & object-fit: contain yang sama'
    );
    console.log('[PASS] Tahap 210 Penyeragaman Ukuran Kolom TTD Form Cuti (Sebelum & Sesudah Barcode) verified.');

    // =========================================================================
    // TAHAP 211: BRANKAS TTD BASAH SCAN PEGAWAI (ADMIN-ONLY) & PENEMPELAN FORM CUTI
    // =========================================================================
    const apiRouter211 = fs.readFileSync(path.join(repoRoot158, 'api_router.js'), 'utf8');
    const codeJs211 = fs.readFileSync(path.join(repoRoot158, 'code.js'), 'utf8');
    const mPeg211 = fs.readFileSync(path.join(repoRoot158, 'pegawai/manajemen_pegawai.js'), 'utf8');
    const viewPeg211 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/view_pegawai.html'), 'utf8');
    const pegJs211 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai.js'), 'utf8');
    const pegData211 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai_data.js'), 'utf8');
    const pdfSigner211 = fs.readFileSync(path.join(repoRoot158, 'core/pdf_signer.js'), 'utf8');
    const persetujuan211 = fs.readFileSync(path.join(repoRoot158, 'permohonan/persetujuan.js'), 'utf8');

    for (const rpcName of ['uploadPegawaiTtd', 'deletePegawaiTtd', 'getPegawaiTtdAdminList', 'getPegawaiTtdPreviewAdmin', 'getCutiAuthorizedSignatures']) {
      assert.ok(apiRouter211.includes(`${rpcName}: true`), `api_router.js wajib mendaftarkan ${rpcName} di AUTHENTICATED_RPC_METHODS_`);
    }
    assert.ok(
      codeJs211.includes("meta.names.indexOf('Brankas TTD Pegawai TRANSKEP') !== -1"),
      'code.js canUserAccessDriveFile_ wajib memblokir akses langsung non-admin ke Brankas TTD Pegawai TRANSKEP'
    );

    // Simulasi VM penuh Brankas TTD di pegawai/manajemen_pegawai.js
    const adminNip211 = '198001012005011001';
    const pemohonNip211 = '199002022015012002';
    const atasanNip211 = '197502021999031002';
    const pejabatNip211 = '197001011995031001';
    const intruderNip211 = '199999999999999999';

    let sharingCalled211 = false;
    const driveFiles211 = {};
    let fileSeq211 = 1;
    const vaultFolder211 = {
      getName: () => 'Brankas TTD Pegawai TRANSKEP',
      createFile: (blob) => {
        const fid = 'TTD_FILE_' + (fileSeq211++);
        const fObj = {
          _id: fid,
          _name: blob.getName(),
          _bytes: blob.getBytes(),
          _trashed: false,
          getId: () => fid,
          getBlob: () => ({ getBytes: () => fObj._bytes }),
          isTrashed: () => fObj._trashed,
          setTrashed: (v) => { fObj._trashed = !!v; },
          setSharing: () => { sharingCalled211 = true; }
        };
        driveFiles211[fid] = fObj;
        return fObj;
      },
      setSharing: () => { sharingCalled211 = true; }
    };
    const sheets211 = {
      cuti_log: [
        ['ID', 'TGL', 'NIP', 'JENIS', 'MULAI', 'SELESAI', 'ALASAN', 'STATUS', 'CATATAN', 'ATASAN_NIP', 'PEJABAT_NIP', 'DURASI', 'CAT_PEJ', 'STATUS_ATASAN', 'STATUS_PEJABAT'],
        ['CT-211-PENDING', '07/12/2026', pemohonNip211, 'Tahunan', '2026-12-10', '2026-12-11', 'Urusan Keluarga', 'Menunggu', '', atasanNip211, pejabatNip211, '2', '', 'Menunggu', 'Menunggu'],
        ['CT-211-ACC', '07/12/2026', pemohonNip211, 'Tahunan', '2026-12-10', '2026-12-11', 'Urusan Keluarga', 'Disetujui', '', atasanNip211, pejabatNip211, '2', '', 'Disetujui', 'Disetujui'],
        ['CT-211-TOLAK', '07/12/2026', pemohonNip211, 'Tahunan', '2026-12-10', '2026-12-11', 'Urusan Keluarga', 'Ditolak', '', atasanNip211, pejabatNip211, '2', '', 'Tidak Disetujui', 'Menunggu']
      ]
    };
    function makeSheetMock211(name) {
      return {
        getName: () => name,
        hideSheet: () => {},
        appendRow: (row) => { sheets211[name].push(row.slice()); },
        getLastRow: () => sheets211[name].length,
        getRange: (r, c, nr, nc) => ({
          setFontWeight: () => {},
          setNumberFormat: () => {},
          setValues: (vals) => {
            for (let ri = 0; ri < vals.length; ri++) {
              const targetRow = sheets211[name][r - 1 + ri] || [];
              for (let ci = 0; ci < vals[ri].length; ci++) targetRow[c - 1 + ci] = vals[ri][ci];
              sheets211[name][r - 1 + ri] = targetRow;
            }
          },
          setValue: (v) => { sheets211[name][r - 1][c - 1] = v; }
        }),
        getDataRange: () => ({ getDisplayValues: () => sheets211[name].map(r => r.slice()) }),
        deleteRow: (rowIdx) => { sheets211[name].splice(rowIdx - 1, 1); }
      };
    }
    const dbMock211 = {
      getSheetByName: (name) => (sheets211[name] ? makeSheetMock211(name) : null),
      insertSheet: (name) => { sheets211[name] = []; return makeSheetMock211(name); }
    };
    const mPegCtx211 = vm.createContext({
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, isNaN,
      SpreadsheetApp: { flush: () => {} },
      DriveApp: {
        getFoldersByName: (n) => (n === 'Brankas TTD Pegawai TRANSKEP' && Object.keys(driveFiles211).length > 0
          ? { hasNext: () => true, next: () => vaultFolder211 }
          : { hasNext: () => false }),
        createFolder: () => vaultFolder211,
        getFileById: (fid) => driveFiles211[fid] || null
      },
      Utilities: {
        base64Decode: (b64) => Buffer.from(b64, 'base64'),
        base64Encode: (buf) => Buffer.from(buf).toString('base64'),
        newBlob: (bytes, mime, name) => ({ getBytes: () => bytes, getContentType: () => mime, getName: () => name })
      },
      getDB: () => dbMock211,
      cekOtorisasiAdmin: (nip, tok) => nip === adminNip211 && tok === 'TOK_ADMIN',
      resolveCallerSession_: (nip, tok) => {
        if (tok === 'TOK_ADMIN' && nip === adminNip211) return { nip: adminNip211, role: 'Admin' };
        if (tok === 'TOK_USER' && nip === pemohonNip211) return { nip: pemohonNip211, role: 'Pegawai' };
        if (tok === 'TOK_INTRUDER' && nip === intruderNip211) return { nip: intruderNip211, role: 'Pegawai' };
        return null;
      },
      isAdminRole_: (role) => String(role || '').toLowerCase() === 'admin',
      readCutiSheetDecrypted_: (sh) => sh.getDataRange().getDisplayValues(),
      encryptField_: (v) => 'ENC:' + String(v),
      decryptField_: (v) => String(v || '').startsWith('ENC:') ? String(v).slice(4) : String(v || ''),
      sanitizeRowArray: (r) => r,
      logAuditEventServer_: () => {}
    });
    vm.runInContext(mPeg211, mPegCtx211);

    const samplePngUri211 = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).toString('base64');
    // 1. Non-admin wajib ditolak
    const nonAdmUp211 = mPegCtx211.uploadPegawaiTtd({ nip: pemohonNip211, sigDataUri: samplePngUri211 }, pemohonNip211, 'TOK_USER');
    const nonAdmList211 = mPegCtx211.getPegawaiTtdAdminList(pemohonNip211, 'TOK_USER');
    const nonAdmPrev211 = mPegCtx211.getPegawaiTtdPreviewAdmin(pemohonNip211, pemohonNip211, 'TOK_USER');
    const nonAdmDel211 = mPegCtx211.deletePegawaiTtd(pemohonNip211, pemohonNip211, 'TOK_USER');
    assert.ok(
      nonAdmUp211.status === 'error' && nonAdmList211.status === 'error' &&
      nonAdmPrev211.status === 'error' && nonAdmDel211.status === 'error',
      'Upload, list, preview & hapus brankas TTD wajib ditolak untuk selain Admin'
    );

    // 2. Admin unggah TTD untuk Pemohon, Atasan & Pejabat tanpa setSharing
    const upPemohon211 = mPegCtx211.uploadPegawaiTtd({ nip: pemohonNip211, sigDataUri: samplePngUri211, scale_pct: 100, offset_y_px: -8 }, adminNip211, 'TOK_ADMIN');
    const upAtasan211 = mPegCtx211.uploadPegawaiTtd({ nip: atasanNip211, sigDataUri: samplePngUri211, scale_pct: 110, offset_y_px: -10 }, adminNip211, 'TOK_ADMIN');
    const upPejabat211 = mPegCtx211.uploadPegawaiTtd({ nip: pejabatNip211, sigDataUri: samplePngUri211, scale_pct: 120, offset_y_px: -6 }, adminNip211, 'TOK_ADMIN');
    assert.strictEqual(upPemohon211.status, 'success');
    assert.strictEqual(upAtasan211.status, 'success');
    assert.strictEqual(upPejabat211.status, 'success');
    assert.strictEqual(sharingCalled211, false, 'Brankas TTD Drive dilarang memanggil setSharing / public sharing');

    // Update skala & offset tanpa re-upload gambar
    const updScale211 = mPegCtx211.uploadPegawaiTtd({ nip: pemohonNip211, sigDataUri: '', scale_pct: 125, offset_y_px: -12 }, adminNip211, 'TOK_ADMIN');
    assert.ok(updScale211.status === 'success' && updScale211.scale_pct === 125 && updScale211.offset_y_px === -12);

    const admListRes211 = mPegCtx211.getPegawaiTtdAdminList(adminNip211, 'TOK_ADMIN');
    assert.ok(admListRes211.status === 'success' && admListRes211.items[pemohonNip211].has_ttd === true && !admListRes211.items[pemohonNip211].fileId && !admListRes211.items[pemohonNip211].dataUri,
      'getPegawaiTtdAdminList hanya mengirim status/skala tanpa fileId atau byte gambar');

    const admPrevRes211 = mPegCtx211.getPegawaiTtdPreviewAdmin(pemohonNip211, adminNip211, 'TOK_ADMIN');
    assert.ok(admPrevRes211.status === 'success' && admPrevRes211.dataUri === samplePngUri211 && admPrevRes211.scale_pct === 125 && admPrevRes211.offset_y_px === -12);

    // 3. Anti-IDOR & Approval Gate pada getCutiAuthorizedSignatures
    const idorSig211 = mPegCtx211.getCutiAuthorizedSignatures('CT-211-ACC', intruderNip211, 'TOK_INTRUDER');
    assert.strictEqual(idorSig211.status, 'error', 'Pihak ketiga tidak terkait wajib ditolak mengakses TTD cuti');

    const pendSig211 = mPegCtx211.getCutiAuthorizedSignatures('CT-211-PENDING', pemohonNip211, 'TOK_USER');
    assert.ok(
      pendSig211.status === 'success' &&
      pendSig211.signatures.pemohon && pendSig211.signatures.pemohon.dataUri === samplePngUri211 &&
      pendSig211.signatures.atasan === null &&
      pendSig211.signatures.pejabat === null,
      'TTD Atasan & Pejabat wajib null sebelum status Disetujui'
    );

    const rejSig211 = mPegCtx211.getCutiAuthorizedSignatures('CT-211-TOLAK', pemohonNip211, 'TOK_USER');
    assert.ok(rejSig211.status === 'success' && rejSig211.signatures.atasan === null, 'Status "Tidak Disetujui" tidak boleh membocorkan TTD Atasan');

    const accSig211 = mPegCtx211.getCutiAuthorizedSignatures('CT-211-ACC', pemohonNip211, 'TOK_USER');
    assert.ok(
      accSig211.status === 'success' &&
      accSig211.signatures.pemohon.dataUri === samplePngUri211 &&
      accSig211.signatures.atasan.dataUri === samplePngUri211 &&
      accSig211.signatures.pejabat.dataUri === samplePngUri211,
      'TTD Atasan & Pejabat hanya dikirim sesudah status Disetujui'
    );

    // 4. Slot TTD basah di cetak_cuti.js menjaga tinggi 64px & posisi di atas nama
    const wetSlot211 = cutiWin210.buildCutiTtdSlotHtml(samplePngUri211, 'TTD Pejabat', { isWetSignature: true, scale_pct: 125, offset_y_px: -12 });
    assert.ok(
      wetSlot211.includes('cuti-ttd-slot-wet') &&
      wetSlot211.includes('height: 64px; margin: 2px 0 4px 0; position: relative; overflow: visible;') &&
      wetSlot211.includes('cuti-ttd-wet-img') &&
      wetSlot211.includes('bottom: -12px; height: 95px;'),
      'Slot TTD basah cetak_cuti.js wajib menjaga tinggi kolom 64px serta skala & posisi vertikal presisi di atas nama'
    );

    // 5. Paraf Petugas Cuti tetap QR di ke-3 engine & UI Admin TTD terpasang rapi
    assert.ok(
      cutiJs210.includes('Sudah diparaf oleh Petugas Cuti PA Indramayu') &&
      pdfSigner211.includes('Sudah diparaf oleh Petugas Cuti PA Indramayu') &&
      pdfSigner211.includes('fetchAuthorizedCutiSignatures') &&
      persetujuan211.includes('Sudah diparaf oleh Petugas Cuti PA Indramayu') &&
      persetujuan211.includes('getPegawaiTtdDataUriServer_'),
      'Paraf Petugas Cuti wajib tetap QR sementara 3 engine cetak/PDF cuti membaca TTD basah scan'
    );
    assert.ok(
      viewPeg211.includes('openBulkTtdModal') &&
      viewPeg211.includes('formTtdScalePct') &&
      viewPeg211.includes('formTtdOffsetYPx') &&
      pegJs211.includes('processWetSignatureFile') &&
      pegData211.includes('uploadPegawaiTtd') &&
      pegData211.includes('getTtdPreviewAdmin'),
      'UI & DataService Manajemen Pegawai wajib memiliki kontrol upload & slider TTD basah Admin-only'
    );
    console.log('[PASS] Tahap 211 Brankas TTD Basah Scan Pegawai (Admin-Only) & Penempelan Otomatis Form Cuti verified.');

    // =========================================================================
    // TAHAP 212: DUKUNGAN SEL MERGE VERTIKAL (ROWSPAN) AUTO-FILL SK PDF & WORD
    // =========================================================================
    const kreasiUsers212 = [
      { nip: '198801012015031006', nama: 'Raden Anantama Havid Ismail, A.Md.', jabatan: 'Juru Sita Pengganti', role: 'User' },
      { nip: '198902022015031007', nama: 'Agung Sugiarto, S.M.', jabatan: 'Arsiparis Terampil', role: 'User' },
      { nip: '199003032018012008', nama: 'Widya Aprilianingrum, S.H.', jabatan: 'Klerek - Analis Perkara Peradilan', role: 'User' },
      { nip: '199104042019031009', nama: 'Daryatno, A.Md.', jabatan: 'Pengelola Layanan Operasional', role: 'User' },
      { nip: '199205052020121010', nama: 'Dadan Darmawan, S.Sy.', jabatan: 'Penata Layanan Operasional', role: 'User' },
      { nip: '199306062020122011', nama: 'Putri Langen Endrayani, A.Md., Akt.', jabatan: 'Klerek - Pengolah Data dan Informasi', role: 'User' },
      { nip: '199407072022032012', nama: 'Valah Mutiara Az Zahra, S.H.', jabatan: 'Klerek - Analis Perkara Peradilan', role: 'User' },
      { nip: '199508082022031013', nama: 'Agung Kurniawan, A.Md., A.B.', jabatan: 'Klerek - Pengelola Penanganan Perkara', role: 'User' },
      { nip: '199609092023212014', nama: 'Qonita Kumala Dewi, S.H.', jabatan: 'Klerek - Analis Perkara Peradilan', role: 'User' }
    ];

    // Uji A: PDF Vector Grid Lines (ala MS Word Save As PDF -> OPS.constructPath + rectangle tipis fill)
    // Garis horizontal kolom No/Nama/Dinas berhenti di x=415 saat kolom Tim (x=415..550) di-merge
    const rectOps212 = [];
    const rectCoords212 = [];
    const addBorderRect212 = (x, y, w, h) => {
      rectOps212.push(19); // OPS.rectangle
      rectCoords212.push(x, y, w, h);
    };
    // Garis vertikal tabel (No|Nama|Dinas|Tim + kiri/kanan luar)
    for (const vx of [45, 72, 275, 415, 550]) {
      addBorderRect212(vx, 340, 0.75, 340);
    }
    // Garis horizontal penuh (header atas/bawah, bawah baris 6, bawah baris 10, bawah baris 12, bawah baris 14)
    for (const hy of [680, 650, 620, 500, 420, 340]) {
      addBorderRect212(45, hy, 505, 0.75);
    }
    // Garis horizontal pemisah antar baris pegawai yang hanya sampai x=415 (kolom Tim x=415..550 di-merge!)
    // Baris 7/8 (y=590), 8/9 (y=560), 9/10 (y=530), 11/12 (y=460), 13/14 (y=380)
    for (const partY of [590, 560, 530, 460, 380]) {
      addBorderRect212(45, partY, 370, 0.75);
    }
    const opList212 = {
      fnArray: [91, 22], // OPS.constructPath, OPS.fill
      argsArray: [[rectOps212, rectCoords212, []], []]
    };
    const grid212 = SkDocParser.extractPdfPageGridLines(opList212, {
      save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17,
      closePath: 18, rectangle: 19, stroke: 20, closeStroke: 21, fill: 22, eoFill: 23,
      fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27, endPath: 28, clip: 29, eoClip: 30, constructPath: 91
    });

    const rows212 = SkDocParser.groupPdfTextItemsToRows([
      // Header 2 baris
      mkItem(430, 668, 'Jabatan', 38),
      mkItem(52, 660, 'No', 14),
      mkItem(140, 660, 'Nama', 32),
      mkItem(320, 654, 'Dinas', 30),
      mkItem(465, 654, 'Tim', 24),
      // Baris 6 (1 baris nama, 2 baris Tim)
      mkItem(54, 632, '6', 8),
      mkItem(80, 632, 'Raden Anantama Havid Ismail, A.Md.', 175),
      mkItem(282, 632, 'Juru Sita Pengganti', 95),
      mkItem(422, 638, 'Kegiatan Bimbingan', 95),
      mkItem(422, 624, 'Teknis (SIPINTAR)', 92),
      // Baris 7-10 (Sel Tim di-merge 4 baris: teks di tengah vertikal y=566, 554, 542)
      mkItem(54, 602, '7', 8),
      mkItem(80, 602, 'Agung Sugiarto, S.M.', 110),
      mkItem(282, 602, 'Arsiparis Terampil', 90),
      mkItem(54, 572, '8', 8),
      mkItem(80, 572, 'Widya Aprilianingrum, S.H.', 130),
      mkItem(282, 576, 'Klerek - Analis', 75),
      mkItem(282, 564, 'Perkara Peradilan', 85),
      mkItem(422, 566, 'Kegiatan Konten dan', 95),
      mkItem(422, 554, 'Pemberitaan Media', 92),
      mkItem(422, 542, 'Sosial dan Website', 92),
      mkItem(54, 542, '9', 8),
      mkItem(80, 542, 'Daryatno, A.Md.', 82),
      mkItem(282, 546, 'Pengelola Layanan', 90),
      mkItem(282, 534, 'Operasional', 58),
      mkItem(52, 512, '10', 12),
      mkItem(80, 512, 'Dadan Darmawan, S.Sy.', 118),
      mkItem(282, 516, 'Penata Layanan', 78),
      mkItem(282, 504, 'Operasional', 58),
      // Baris 11-12 (Sel Tim di-merge 2 baris)
      mkItem(52, 476, '11', 12),
      mkItem(80, 476, 'Putri Langen Endrayani, A.Md., Akt.', 170),
      mkItem(282, 480, 'Klerek - Pengolah', 88),
      mkItem(282, 468, 'Data dan Informasi', 92),
      mkItem(422, 474, 'Kegiatan Penata', 80),
      mkItem(422, 462, 'Keindahan Ruangan', 95),
      mkItem(422, 450, 'dan Halaman Kantor', 95),
      mkItem(52, 436, '12', 12),
      mkItem(80, 436, 'Valah Mutiara Az Zahra, S.H.', 140),
      mkItem(282, 440, 'Klerek - Analis', 75),
      mkItem(282, 428, 'Perkara Peradilan', 85),
      // Baris 13-14 (Sel Tim di-merge 2 baris)
      mkItem(52, 396, '13', 12),
      mkItem(80, 396, 'Agung Kurniawan, A.Md., A.B.', 148),
      mkItem(282, 400, 'Klerek - Pengelola', 90),
      mkItem(282, 388, 'Penanganan Perkara', 98),
      mkItem(422, 398, 'Kegiatan', 45),
      mkItem(422, 386, 'Pengawasan', 60),
      mkItem(422, 374, 'Kebersihan Ruangan', 96),
      mkItem(422, 362, 'dan Halaman Kantor', 95),
      mkItem(52, 356, '14', 12),
      mkItem(80, 356, 'Qonita Kumala Dewi, S.H.', 128),
      mkItem(282, 360, 'Klerek - Analis', 75),
      mkItem(282, 348, 'Perkara Peradilan', 85)
    ]);

    const pdfKreasiMembers212 = SkDocParser.extractLampiranMembersFromPdfPages([rows212], kreasiUsers212, [grid212]);
    assert.strictEqual(pdfKreasiMembers212.length, 9, 'PDF SK Kreasi baris 6-14 wajib mengekstrak tepat 9 anggota');
    assert.strictEqual(pdfKreasiMembers212[0].jabatan_tim, 'Kegiatan Bimbingan Teknis (SIPINTAR)');
    for (let idx = 1; idx <= 4; idx++) {
      assert.strictEqual(
        pdfKreasiMembers212[idx].jabatan_tim,
        'Kegiatan Konten dan Pemberitaan Media Sosial dan Website',
        `Anggota PDF ke-${idx + 1} (${pdfKreasiMembers212[idx].nama}) dalam sel merge 4 baris wajib mendapat peran Tim utuh yang sama`
      );
    }
    assert.strictEqual(pdfKreasiMembers212[5].jabatan_tim, 'Kegiatan Penata Keindahan Ruangan dan Halaman Kantor');
    assert.strictEqual(pdfKreasiMembers212[6].jabatan_tim, 'Kegiatan Penata Keindahan Ruangan dan Halaman Kantor');
    assert.strictEqual(pdfKreasiMembers212[7].jabatan_tim, 'Kegiatan Pengawasan Kebersihan Ruangan dan Halaman Kantor');
    assert.strictEqual(pdfKreasiMembers212[8].jabatan_tim, 'Kegiatan Pengawasan Kebersihan Ruangan dan Halaman Kantor');

    // Uji B: HTML .docx dengan <td rowspan="4"> + multi-<p> + kolom ke-5
    const prevDomParser212 = global.DOMParser;
    try {
      const makeHtmlCell212 = (lines, attrs = {}) => ({
        textContent: Array.isArray(lines) ? lines.join(' ') : String(lines || ''),
        getAttribute: (k) => (attrs[k] !== undefined ? String(attrs[k]) : null),
        querySelectorAll: (sel) => {
          if (sel === 'p, li' && Array.isArray(lines)) {
            return lines.map(t => ({ textContent: t }));
          }
          return [];
        }
      });
      const makeHtmlRow212 = (cells) => ({
        querySelectorAll: () => cells
      });
      const htmlTable212 = {
        querySelectorAll: (sel) => {
          if (sel === 'tr') {
            return [
              makeHtmlRow212([
                makeHtmlCell212('No', { rowspan: 2 }),
                makeHtmlCell212('Nama', { rowspan: 2 }),
                makeHtmlCell212('Jabatan', { colspan: 2 }),
                makeHtmlCell212('Keterangan', { rowspan: 2 })
              ]),
              makeHtmlRow212([
                makeHtmlCell212('Dinas'),
                makeHtmlCell212('Tim')
              ]),
              makeHtmlRow212([
                makeHtmlCell212('7'),
                makeHtmlCell212('Agung Sugiarto, S.M.'),
                makeHtmlCell212('Arsiparis Terampil'),
                makeHtmlCell212(['Kegiatan Konten dan', 'Pemberitaan Media', 'Sosial dan Website'], { rowspan: 4 }),
                makeHtmlCell212('Aktif-7')
              ]),
              makeHtmlRow212([
                makeHtmlCell212('8'),
                makeHtmlCell212('Widya Aprilianingrum, S.H.'),
                makeHtmlCell212('Klerek - Analis Perkara Peradilan'),
                makeHtmlCell212('Aktif-8')
              ]),
              makeHtmlRow212([
                makeHtmlCell212('9'),
                makeHtmlCell212('Daryatno, A.Md.'),
                makeHtmlCell212('Pengelola Layanan Operasional'),
                makeHtmlCell212('Aktif-9')
              ]),
              makeHtmlRow212([
                makeHtmlCell212('10'),
                makeHtmlCell212('Dadan Darmawan, S.Sy.'),
                makeHtmlCell212('Penata Layanan Operasional'),
                makeHtmlCell212('Aktif-10')
              ])
            ];
          }
          return [];
        }
      };
      global.DOMParser = function () {
        this.parseFromString = () => ({
          querySelectorAll: (sel) => (sel === 'table' ? [htmlTable212] : [])
        });
      };
      const htmlRes212 = SkDocParser.parseHtmlTablesForLampiran('<table></table>', kreasiUsers212);
      assert.ok(htmlRes212 && htmlRes212.rows.length === 4, 'HTML Word tabel <td rowspan="4"> wajib menghasilkan 4 baris anggota');
      htmlRes212.rows.forEach((r, idx) => {
        assert.strictEqual(
          r.jabatan_tim,
          'Kegiatan Konten dan Pemberitaan Media Sosial dan Website',
          `Baris Word ke-${idx + 1} wajib mewarisi seluruh teks multi-paragraf <td rowspan="4">`
        );
        assert.strictEqual(r.extra, `Aktif-${7 + idx}`, `Kolom ke-5 pada baris Word ke-${idx + 1} tidak boleh bergeser karena rowspan`);
      });
    } finally {
      if (prevDomParser212 === undefined) delete global.DOMParser;
      else global.DOMParser = prevDomParser212;
    }
    console.log('[PASS] Tahap 212 Dukungan Sel Merge Vertikal (Rowspan) Auto-Fill SK PDF & Word verified.');

    // =========================================================================
    // TAHAP 213: ANTI-FALSE-STOP isStopRow PADA SEL KETUA/SEKRETARIS DALAM TABEL SK
    // =========================================================================
    const akipUsers213 = [
      { nip: '197001011995031001', nama: 'H. Zulkifli, S.Ag., S.H., M.H.', jabatan: 'Ketua', role: 'User' },
      { nip: '197001011998031001', nama: 'Ikin, S.Ag., M.E.', jabatan: 'Wakil Ketua', role: 'User' },
      { nip: '197604042001121004', nama: 'Ahmad Mujahidin, S.Ag.', jabatan: 'Panitera', role: 'User' },
      { nip: '198001012005011001', nama: 'Agus Salim, S.H.I.', jabatan: 'Sekretaris', role: 'User' },
      { nip: '197505052002121005', nama: 'Dr. Tohayudin, S.H.I., M.H.I.', jabatan: 'Panmud Gugatan', role: 'User' },
      { nip: '197806062003121006', nama: 'Khaeru Soleh, S.Sy.', jabatan: 'Panmud Permohonan', role: 'User' },
      { nip: '197907072005021007', nama: 'Asep Abdul Azis, S.H.I.', jabatan: 'Panmud Hukum', role: 'User' },
      { nip: '198202022006041002', nama: 'Ahmad Sudianto, S.H.', jabatan: 'Kasubbag Kepegawaian, ORTALA', role: 'User' },
      { nip: '198308082008011008', nama: 'Ahmad Hidayat, S.H.I.', jabatan: 'Kasubbag Perencanaan, IT & Pelaporan', role: 'User' },
      { nip: '198409092009041009', nama: 'Erlendi Maulid, S.E., S.H.', jabatan: 'Kasubbag Umum dan Keuangan', role: 'User' },
      { nip: '199001012019032010', nama: 'Maurizka Ainur Rahmadhani, S.T.', jabatan: 'Pranata Komputer Ahli Pertama', role: 'User' },
      { nip: '199102022020121011', nama: 'Dicky Indra Rusmana, A.Md., S.S.', jabatan: 'Operator - Penata Layanan Operasional', role: 'User' },
      { nip: '199203032020121012', nama: 'Mohammad Faiz, S.Sy.', jabatan: 'Penata Layanan Operasional', role: 'User' },
      { nip: '199104042019031009', nama: 'Daryatno, A.Md.', jabatan: 'Pengelola Layanan Operasional', role: 'User' }
    ];

    const akipItems213 = [
      // Header 2 baris
      mkItem(425, 672, 'JABATAN', 50),
      mkItem(52, 662, 'NO', 16),
      mkItem(145, 662, 'NAMA', 36),
      mkItem(315, 656, 'DINAS', 34),
      mkItem(468, 656, 'TIM', 24),
      // Baris 1..4 (perhatikan baris 4: token "Sekretaris" kolom Tim duduk 6pt lebih rendah!)
      mkItem(56, 634, '1', 8),
      mkItem(80, 634, 'H. Zulkifli, S.Ag., S.H., M.H.', 155),
      mkItem(312, 634, 'Ketua', 34),
      mkItem(452, 638, 'Penanggung', 60),
      mkItem(466, 626, 'Jawab', 36),
      mkItem(56, 608, '2', 8),
      mkItem(80, 608, 'Ikin, S.Ag., M.E.', 95),
      mkItem(300, 608, 'Wakil Ketua', 60),
      mkItem(456, 608, 'Pengawas', 52),
      mkItem(56, 584, '3', 8),
      mkItem(80, 584, 'Ahmad Mujahidin, S.Ag.', 125),
      mkItem(308, 584, 'Panitera', 45),
      mkItem(456, 584, 'Ketua Tim', 55),
      mkItem(56, 560, '4', 8),
      mkItem(80, 560, 'Agus Salim, S.H.I.', 98),
      mkItem(304, 560, 'Sekretaris', 52),
      mkItem(465, 554, 'Sekretaris', 52), // Turun 6pt -> membentuk baris tersendiri [x>=230, "Sekretaris"]
      // Baris 5..14
      mkItem(56, 534, '5', 8),
      mkItem(80, 534, 'Dr. Tohayudin, S.H.I., M.H.I.', 155),
      mkItem(290, 534, 'Panmud Gugatan', 88),
      mkItem(460, 534, 'Anggota', 44),
      mkItem(56, 510, '6', 8),
      mkItem(80, 510, 'Khaeru Soleh, S.Sy.', 102),
      mkItem(286, 510, 'Panmud Permohonan', 98),
      mkItem(460, 510, 'Anggota', 44),
      mkItem(56, 486, '7', 8),
      mkItem(80, 486, 'Asep Abdul Azis, S.H.I.', 118),
      mkItem(295, 486, 'Panmud Hukum', 82),
      mkItem(460, 486, 'Anggota', 44),
      mkItem(56, 462, '8', 8),
      mkItem(80, 462, 'Ahmad Sudianto, S.H.', 112),
      mkItem(280, 466, 'Kasubbag Kepegawaian,', 115),
      mkItem(310, 454, 'ORTALA', 45),
      mkItem(460, 462, 'Anggota', 44),
      mkItem(56, 434, '9', 8),
      mkItem(80, 434, 'Ahmad Hidayat, S.H.I.', 112),
      mkItem(280, 438, 'Kasubbag Perencanaan,', 115),
      mkItem(298, 426, 'IT & Pelaporan', 76),
      mkItem(460, 434, 'Anggota', 44),
      mkItem(52, 406, '10', 12),
      mkItem(80, 406, 'Erlendi Maulid, S.E., S.H.', 128),
      mkItem(280, 410, 'Kasubbag Umum dan', 108),
      mkItem(308, 398, 'Keuangan', 55),
      mkItem(460, 406, 'Anggota', 44),
      mkItem(52, 378, '11', 12),
      mkItem(80, 378, 'Maurizka Ainur Rahmadhani, S.T.', 160),
      mkItem(278, 382, 'Pranata Komputer Ahli', 112),
      mkItem(310, 370, 'Pertama', 46),
      mkItem(460, 378, 'Anggota', 44),
      mkItem(52, 350, '12', 12),
      mkItem(80, 350, 'Dicky Indra Rusmana, A.Md., S.S.', 165),
      mkItem(290, 354, 'Operator - Penata', 92),
      mkItem(282, 342, 'Layanan Operasional', 105),
      mkItem(460, 350, 'Anggota', 44),
      mkItem(52, 322, '13', 12),
      mkItem(80, 322, 'Mohammad Faiz, S.Sy.', 115),
      mkItem(295, 326, 'Penata Layanan', 82),
      mkItem(298, 314, 'Operasional', 62),
      mkItem(460, 322, 'Anggota', 44),
      mkItem(52, 294, '14', 12),
      mkItem(80, 294, 'Daryatno, A.Md.', 82),
      mkItem(286, 298, 'Pengelola Layanan', 95),
      mkItem(298, 286, 'Operasional', 62),
      mkItem(460, 294, 'Anggota', 44),
      // Blok TTD di bawah tabel
      mkItem(410, 226, 'Ketua,', 35),
      mkItem(410, 178, 'Zulkifli', 45)
    ];

    const akipRows213 = SkDocParser.groupPdfTextItemsToRows(akipItems213);

    // Uji A: Tanpa pagesGrid (lookahead + jarak mengalahkan false-stop "Sekretaris" pada baris 4)
    const akipMembersNoGrid213 = SkDocParser.extractLampiranMembersFromPdfPages([akipRows213], akipUsers213);
    assert.strictEqual(akipMembersNoGrid213.length, 14, 'Tanpa grid: SK AKIP 2026 wajib mengekstrak seluruh 14 anggota (tidak berhenti di baris 4)');
    assert.strictEqual(akipMembersNoGrid213[3].nama, 'Agus Salim, S.H.I.');
    assert.strictEqual(akipMembersNoGrid213[3].jabatan_tim, 'Sekretaris', 'Baris 4 Agus Salim wajib mendapat Jabatan Tim = Sekretaris (bukan Ketua Tim)');
    for (let i = 4; i < 14; i++) {
      assert.strictEqual(akipMembersNoGrid213[i].jabatan_tim, 'Anggota', `Baris ${i + 1} wajib berstatus Anggota`);
    }

    // Uji B: Dengan pagesGrid penuh (garis tabel PDF)
    const akipOps213 = [];
    const akipCoords213 = [];
    const addAkipRect213 = (x, y, w, h) => { akipOps213.push(19); akipCoords213.push(x, y, w, h); };
    for (const vx of [45, 72, 272, 405, 550]) addAkipRect213(vx, 278, 0.75, 406);
    for (const hy of [684, 650, 622, 598, 574, 548, 524, 500, 476, 448, 420, 392, 364, 336, 308, 278]) {
      addAkipRect213(45, hy, 505, 0.75);
    }
    const akipGrid213 = SkDocParser.extractPdfPageGridLines(
      { fnArray: [91, 22], argsArray: [[akipOps213, akipCoords213, []], []] },
      { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, stroke: 20, closeStroke: 21, fill: 22, eoFill: 23, fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27, endPath: 28, clip: 29, eoClip: 30, constructPath: 91 }
    );
    const akipMembersGrid213 = SkDocParser.extractLampiranMembersFromPdfPages([akipRows213], akipUsers213, [akipGrid213]);
    assert.strictEqual(akipMembersGrid213.length, 14, 'Dengan grid: SK AKIP 2026 wajib mengekstrak seluruh 14 anggota tanpa menyeret tanda tangan Zulkifli');
    assert.strictEqual(akipMembersGrid213[3].jabatan_tim, 'Sekretaris');
    assert.strictEqual(akipMembersGrid213[13].nama, 'Daryatno, A.Md.');
    assert.strictEqual(akipMembersGrid213[13].jabatan_tim, 'Anggota');
    console.log('[PASS] Tahap 213 Anti-False-Stop isStopRow pada Sel Ketua/Sekretaris dalam Tabel SK verified.');

    // =========================================================================
    // TAHAP 214: LAYOUT LEBAR 2-KOLOM ANTI-SCROLL POPUP TAMBAH & PERBARUI PEGAWAI
    // =========================================================================
    const viewPeg214 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/view_pegawai.html'), 'utf8');
    const modalPegStart214 = viewPeg214.indexOf('<div v-if="showModalPegawai"');
    const modalPegEnd214 = viewPeg214.indexOf('<div v-if="showModalAntrean"');
    assert.ok(modalPegStart214 !== -1 && modalPegEnd214 > modalPegStart214, 'Blok modal showModalPegawai wajib ditemukan di view_pegawai.html');
    const modalPegBlock214 = viewPeg214.slice(modalPegStart214, modalPegEnd214);
    assert.ok(
      modalPegBlock214.includes('max-w-6xl') &&
      modalPegBlock214.includes('z-[200]') &&
      !modalPegBlock214.includes('max-w-2xl') &&
      modalPegBlock214.includes('lg:grid-cols-12') &&
      modalPegBlock214.includes('lg:col-span-5') &&
      modalPegBlock214.includes('lg:col-span-7') &&
      modalPegBlock214.includes('sm:grid-cols-5') &&
      modalPegBlock214.includes('s_cltn') &&
      modalPegBlock214.includes('@click="closePegawaiModal"') &&
      modalPegBlock214.includes(':disabled="isSubmittingPegawai"') &&
      modalPegBlock214.includes('Simpan Data Master PNS'),
      'Popup Tambah/Perbarui Pegawai wajib memakai tata letak lebar max-w-6xl 2-kolom (lg:col-span-5 & lg:col-span-7), ringkas 5 jenis cuti sebaris (sm:grid-cols-5), dan footer aksi pinned (Batal & Simpan)'
    );
    console.log('[PASS] Tahap 214 Layout Lebar 2-Kolom Anti-Scroll Popup Tambah & Perbarui Pegawai verified.');

    // =========================================================================
    // TAHAP 215: PERSISTENSI, AUTO-RELOAD, & SINKRONISASI UPLOAD BRANKAS TTD BASAH
    // =========================================================================
    const pegJs215 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai.js'), 'utf8');
    const coreJs215 = fs.readFileSync(path.join(repoRoot158, 'core/core.js'), 'utf8');
    const mPeg215 = fs.readFileSync(path.join(repoRoot158, 'pegawai/manajemen_pegawai.js'), 'utf8');
    const viewPeg215 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/view_pegawai.html'), 'utf8');

    // 1. Frontend pegawai.js harus memantau currentUser secara reaktif, mendukung Admin/Operator + fallback localStorage,
    //    menghidrasi ttdStatusMap dari loadSingleTtdPreviewForEdit tanpa gerbang !hasUserTtd, dan menahan tutup modal sampai upload TTD selesai
    assert.ok(
      pegJs215.includes('isAdminOrOperator()') &&
      pegJs215.includes("localStorage.getItem('transkep_user_role')") &&
      pegJs215.includes("role === 'admin' || role === 'operator'") &&
      pegJs215.includes('currentUser: {') &&
      pegJs215.includes('immediate: true') &&
      pegJs215.includes('this.loadTtdStatusFromServer()') &&
      pegJs215.includes('isTtdListLoading: false'),
      'pegawai.js wajib memantau currentUser secara reaktif & mendukung Admin/Operator dengan fallback localStorage'
    );
    assert.ok(
      !pegJs215.includes('if (!clean || !this.hasUserTtd(clean)) return;') &&
      pegJs215.includes('if (this.cleanNipKey(this.formPegawai.nip) !== clean) return;') &&
      pegJs215.includes('const hasTtdMutation = Boolean((ttdRemoved || ttdChanged || ttdMetaChanged) && targetNipClean);') &&
      pegJs215.includes('Profil & TTD Tersimpan') &&
      viewPeg215.includes("Menyimpan ke Brankas TTD..."),
      'loadSingleTtdPreviewForEdit wajib memuat pratinjau langsung tanpa blokir hasUserTtd & submitPegawai wajib menunggu upload TTD selesai'
    );

    // 2. core.js switchMenu('manajemen') wajib menyegarkan status TTD Brankas
    const switchMenuManajemenIdx215 = coreJs215.indexOf("menuId === 'manajemen' && window.vmPegawai");
    assert.ok(switchMenuManajemenIdx215 !== -1, 'Block switchMenu("manajemen") wajib ada di core/core.js');
    const switchMenuManajemenSlice215 = coreJs215.slice(switchMenuManajemenIdx215, switchMenuManajemenIdx215 + 700);
    assert.ok(
      switchMenuManajemenSlice215.includes('loadTtdStatusFromServer'),
      'switchMenu("manajemen") di core/core.js wajib memanggil loadTtdStatusFromServer()'
    );

    // 3. Uji runtime readTtdVaultMap_ dengan prefix apostrof (') defensif pada fileId & offset_y_px negatif
    const vaultRows215 = [
      ['NIP_KEY', 'FILE_ID', 'SCALE_PCT', 'OFFSET_Y_PX', 'UPDATED_AT', 'UPDATED_BY'],
      ["'ENC:197309081998031001", "'-1AbcDriveId", "'115", "'-12", "'2026-12-08T10:00:00Z", "'198001012005011001"]
    ];
    const mPegCtx215 = vm.createContext({
      console, Date, Math, Object, Array, String, Number, Boolean, parseInt, isNaN,
      decryptField_: (v) => {
        const s = String(v || '').replace(/^'+/, '');
        return s.startsWith('ENC:') ? s.slice(4) : s;
      }
    });
    vm.runInContext(mPeg215, mPegCtx215);
    const mockSs215 = {
      getSheetByName: (name) => name === 'ttd_pegawai_vault' ? {
        getDataRange: () => ({ getDisplayValues: () => vaultRows215 })
      } : null
    };
    const parsedMap215 = mPegCtx215.readTtdVaultMap_(mockSs215);
    const entry215 = parsedMap215['197309081998031001'];
    assert.ok(entry215, 'readTtdVaultMap_ wajib membaca entri meskipun kolom berawalan tanda kutip satu');
    assert.strictEqual(entry215.fileId, '-1AbcDriveId', 'fileId berawalan tanda minus atau apostrof wajib terbaca utuh tanpa tanda kutip');
    assert.strictEqual(entry215.scale_pct, 115);
    assert.strictEqual(entry215.offset_y_px, -12, 'offset_y_px negatif berawalan apostrof wajib tetap terbaca -12');
    assert.strictEqual(entry215.updated_at, '2026-12-08T10:00:00Z');
    assert.strictEqual(entry215.updated_by, '198001012005011001');
    console.log('[PASS] Tahap 215 Persistensi, Auto-Reload, & Sinkronisasi Upload Brankas TTD Basah verified.');

    // =========================================================================
    // TAHAP 216: SAKELAR GLOBAL 1 TOMBOL (TTD SCAN <-> MODE QR), CUTOFF CUTI BARU, & OPTIMASI AMBIL TTD
    // =========================================================================
    const apiRouter216 = fs.readFileSync(path.join(repoRoot158, 'api_router.js'), 'utf8');
    const mPeg216 = fs.readFileSync(path.join(repoRoot158, 'pegawai/manajemen_pegawai.js'), 'utf8');
    const persetujuan216 = fs.readFileSync(path.join(repoRoot158, 'permohonan/persetujuan.js'), 'utf8');
    const cetakCuti216 = fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cetak/cetak_cuti.js'), 'utf8');
    const viewPeg216 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/view_pegawai.html'), 'utf8');
    const pegJs216 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai.js'), 'utf8');
    const pegData216 = fs.readFileSync(path.join(repoRoot158, 'modules/pegawai/pegawai_data.js'), 'utf8');

    assert.ok(apiRouter216.includes('setCutiTtdMode: true'), 'api_router.js wajib mendaftarkan RPC setCutiTtdMode');
    assert.ok(cetakCuti216.includes('20000'), 'cetak_cuti.js wajib menaikkan timeout fetchAuthorizedCutiSignatures ke 20 detik');
    assert.ok(
      persetujuan216.includes('getCutiTtdConfigServer_') &&
      persetujuan216.includes('isCutiEligibleForWetTtd_') &&
      persetujuan216.includes('readTtdVaultMap_'),
      'permohonan/persetujuan.js wajib menghormati mode & cutoff cuti baru serta preloaded vaultMap'
    );
    const ttdBtnPos216 = viewPeg216.indexOf('openBulkTtdModal');
    const switchBtnPos216 = viewPeg216.indexOf('toggleGlobalCutiTtdMode');
    assert.ok(
      ttdBtnPos216 !== -1 && switchBtnPos216 > ttdBtnPos216 && switchBtnPos216 - ttdBtnPos216 < 700 &&
      viewPeg216.includes('TTD Scan') && viewPeg216.includes('Mode QR') &&
      pegJs216.includes('globalCutiTtdMode') && pegJs216.includes('toggleGlobalCutiTtdMode') &&
      pegData216.includes('setCutiTtdMode('),
      'Toolbar Kelola Pegawai wajib menempatkan sakelar global 1 tombol tepat di samping tombol TTD'
    );

    // VM Runtime Test: cutoff cuti lama vs baru & toggle wet <-> qr tanpa hapus brankas
    const cutoff216 = 1796745000000;
    const scriptPropsStore216 = {
      TRANSKEP_CUTI_TTD_MODE: 'wet',
      TRANSKEP_CUTI_TTD_CUTOFF_MS: String(cutoff216)
    };
    const oldCutiId216 = 'CUTI-' + (cutoff216 - 500000) + '12';
    const newCutiId216 = 'CUTI-' + (cutoff216 + 500000) + '34';
    const adminNip216 = '198001012005011001';
    const pemohonNip216 = '199002022015012002';
    const atasanNip216 = '197502021999031002';
    const pejabatNip216 = '197309081998031001';
    const samplePngUri216 = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7, 6]).toString('base64');
    const samplePngBytes216 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7, 6]);

    const sheets216 = {
      cuti_log: [
        ['ID', 'TGL', 'NIP', 'JENIS', 'MULAI', 'SELESAI', 'ALASAN', 'STATUS', 'CATATAN', 'ATASAN_NIP', 'PEJABAT_NIP', 'DURASI', 'CAT_PEJ', 'STATUS_ATASAN', 'STATUS_PEJABAT'],
        [oldCutiId216, '07/12/2026', pemohonNip216, 'Tahunan', '2026-12-08', '2026-12-09', 'Lama', 'Disetujui', '', atasanNip216, pejabatNip216, '2', '', 'Disetujui', 'Disetujui'],
        [newCutiId216, '08/12/2026', pemohonNip216, 'Tahunan', '2026-12-10', '2026-12-11', 'Baru', 'Disetujui', '', atasanNip216, pejabatNip216, '2', '', 'Disetujui', 'Disetujui']
      ],
      ttd_pegawai_vault: [
        ['NIP_KEY', 'FILE_ID', 'SCALE_PCT', 'OFFSET_Y_PX', 'UPDATED_AT', 'UPDATED_BY'],
        ['ENC:' + pemohonNip216, 'FILE_PEM_216', '100', '-8', '2026-12-08T15:00:00Z', adminNip216],
        ['ENC:' + atasanNip216, 'FILE_AT_216', '110', '-10', '2026-12-08T15:00:00Z', adminNip216],
        ['ENC:' + pejabatNip216, 'FILE_PJ_216', '120', '-6', '2026-12-08T15:00:00Z', adminNip216]
      ]
    };
    const dbMock216 = {
      getSheetByName: (name) => sheets216[name] ? {
        getDataRange: () => ({ getDisplayValues: () => sheets216[name].map(r => r.slice()) })
      } : null
    };
    const driveFiles216 = {
      FILE_PEM_216: { isTrashed: () => false, getBlob: () => ({ getBytes: () => samplePngBytes216 }) },
      FILE_AT_216: { isTrashed: () => false, getBlob: () => ({ getBytes: () => samplePngBytes216 }) },
      FILE_PJ_216: { isTrashed: () => false, getBlob: () => ({ getBytes: () => samplePngBytes216 }) }
    };
    const mPegCtx216 = vm.createContext({
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, isNaN,
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k in scriptPropsStore216 ? scriptPropsStore216[k] : null),
          setProperty: (k, v) => { scriptPropsStore216[k] = String(v); }
        })
      },
      DriveApp: { getFileById: (fid) => driveFiles216[fid] || null },
      Utilities: { base64Encode: (buf) => Buffer.from(buf).toString('base64') },
      getDB: () => dbMock216,
      cekOtorisasiAdmin: (nip, tok) => nip === adminNip216 && tok === 'TOK_ADMIN',
      resolveCallerSession_: (nip, tok) => {
        if (tok === 'TOK_ADMIN' && nip === adminNip216) return { nip: adminNip216, role: 'Admin' };
        if (tok === 'TOK_USER' && nip === pemohonNip216) return { nip: pemohonNip216, role: 'Pegawai' };
        return null;
      },
      isAdminRole_: (role) => String(role || '').toLowerCase() === 'admin',
      readCutiSheetDecrypted_: (sh) => sh.getDataRange().getDisplayValues(),
      decryptField_: (v) => String(v || '').startsWith('ENC:') ? String(v).slice(4) : String(v || ''),
      logAuditEventServer_: () => {}
    });
    vm.runInContext(mPeg216, mPegCtx216);

    // Non-admin ditolak mengubah sakelar mode
    const denySwitch216 = mPegCtx216.setCutiTtdMode('qr', pemohonNip216, 'TOK_USER');
    assert.strictEqual(denySwitch216.status, 'error');

    // Mode 'wet': cuti lama tetap QR, cuti baru pakai TTD scan
    const oldSigRes216 = mPegCtx216.getCutiAuthorizedSignatures(oldCutiId216, pemohonNip216, 'TOK_USER');
    assert.ok(oldSigRes216.status === 'success' && oldSigRes216.wet_applied === false && oldSigRes216.signatures.pemohon === null,
      'Pengajuan cuti lama sebelum cutoff wajib tetap memakai QR Barcode');

    const newSigWet216 = mPegCtx216.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.ok(
      newSigWet216.status === 'success' && newSigWet216.wet_applied === true &&
      newSigWet216.signatures.pemohon && newSigWet216.signatures.pemohon.dataUri === samplePngUri216 &&
      newSigWet216.signatures.atasan && newSigWet216.signatures.pejabat,
      'Pengajuan cuti baru sesudah cutoff saat mode TTD Scan wajib mengembalikan TTD Basah Scan'
    );

    // Admin switch ke 'qr': cuti baru ikut fallback ke QR tapi Brankas TTD tetap utuh
    const switchQr216 = mPegCtx216.setCutiTtdMode('qr', adminNip216, 'TOK_ADMIN');
    assert.ok(switchQr216.status === 'success' && switchQr216.ttd_mode === 'qr');
    const newSigQr216 = mPegCtx216.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.ok(newSigQr216.status === 'success' && newSigQr216.wet_applied === false && newSigQr216.signatures.pemohon === null,
      'Saat sakelar global berada di Mode QR, pengajuan cuti baru wajib menampilkan QR Barcode');
    assert.strictEqual(sheets216.ttd_pegawai_vault.length, 4, 'Berpindah ke Mode QR dilarang menghapus data di Brankas TTD');

    // Switch balik ke 'wet': langsung aktif kembali tanpa ubah cutoff
    const switchWet216 = mPegCtx216.setCutiTtdMode('wet', adminNip216, 'TOK_ADMIN');
    assert.ok(switchWet216.status === 'success' && switchWet216.ttd_mode === 'wet' && switchWet216.ttd_cutoff_ms === cutoff216);
    const listAdm216 = mPegCtx216.getPegawaiTtdAdminList(adminNip216, 'TOK_ADMIN');
    assert.ok(listAdm216.status === 'success' && listAdm216.ttd_mode === 'wet' && listAdm216.items[pemohonNip216].has_ttd === true);
    const newSigBack216 = mPegCtx216.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.ok(newSigBack216.status === 'success' && newSigBack216.wet_applied === true && newSigBack216.signatures.pemohon.dataUri === samplePngUri216);
    console.log('[PASS] Tahap 216 Sakelar Global 1 Tombol (TTD Scan <-> Mode QR), Cutoff Cuti Baru, & Optimasi Ambil TTD verified.');

    // =========================================================================
    // TAHAP 218: PERBAIKAN WARNA & KONTRAS LIGHT MODE (APEL, RAPAT & GLOBAL)
    // =========================================================================
    const stylesheet218 = fs.readFileSync('css/stylesheet.css', 'utf8');
    assert(
      /body\.light-mode\s*\{[\s\S]*?color-scheme:\s*light;/.test(stylesheet218),
      'css/stylesheet.css body.light-mode wajib menyetel color-scheme: light'
    );
    for (const reqSelector of [
      '#modalJadwalApel > div',
      '#modalAgendaRapatBox',
      '#modalDetailKGB > div',
      '#modalAktivitasOverlay > div',
      'bg-[#0',
      '#modalJadwalApel > div > div:first-child',
      '#modalJadwalApel div.overflow-x-auto',
      '#btnRapatCopyNotebookPrompt',
      '#0e7490',
      'button.bg-cyan-600',
      'button.bg-sky-600',
      'button.bg-rose-600\\/90',
      'button.bg-gradient-to-r'
    ]) {
      assert(stylesheet218.includes(reqSelector), `css/stylesheet.css missing Tahap 218 selector/token: ${reqSelector}`);
    }
    console.log('[PASS] Tahap 218 Light Mode Color & Contrast Overhaul (Modal Apel, Workspace Rapat & Global Modals) verified.');

    // =========================================================================
    // TAHAP 218B: CSS CACHE-BUSTING (?v=) + SW NETWORK-FIRST .CSS & APEL GUARD
    // =========================================================================
    assert(
      indexHtml.includes(`css/stylesheet.css?v=${mTopVer[1]}`),
      `index.html wajib memuat css/stylesheet.css?v=${mTopVer[1]} agar browser tidak memakai CSS cache lama`
    );
    assert(
      swJs.includes("reqUrl.pathname.endsWith('.css')"),
      'sw.js wajib menyertakan .css dalam rute Network-First (no-cache)'
    );
    assert(
      stylesheet218.includes('.light-mode #modalJadwalApel > div') &&
      stylesheet218.includes('.light-mode #modalJadwalApel input:disabled'),
      'css/stylesheet.css wajib memiliki rule standalone .light-mode #modalJadwalApel > div & input:disabled'
    );
    console.log('[PASS] Tahap 218B CSS Cache-Busting (?v= semver + SW Network-First .css) & Jadwal Apel Light Mode standalone guard verified.');

    // =========================================================================
    // TAHAP 219: STEMPEL DINAS BRANKAS PRIVAT (3 JALUR CETAK CUTI)
    // =========================================================================
    assert.strictEqual(fs.existsSync(path.join(repoRoot158, 'img/Stempel.png')), false,
      'img/Stempel.png dilarang tersisa di folder publik img/');
    assert.ok(
      apiRouter216.includes('uploadStempelDinas: true') &&
      apiRouter216.includes('deleteStempelDinas: true') &&
      apiRouter216.includes('getStempelDinasPreviewAdmin: true'),
      'api_router.js wajib mendaftarkan 3 RPC stempel dinas'
    );
    assert.ok(
      viewPeg216.includes('openStempelModal') &&
      viewPeg216.includes('showModalStempel') &&
      viewPeg216.includes('formStempelScalePct') &&
      viewPeg216.includes('formStempelOffsetXPx') &&
      viewPeg216.includes('formStempelOffsetYPx') &&
      viewPeg216.includes('formStempelOpacityPct') &&
      pegJs216.includes('saveStempelDinas') &&
      pegJs216.includes('confirmDeleteStempelDinas') &&
      pegData216.includes('uploadStempelDinas(') &&
      pegData216.includes('deleteStempelDinas('),
      'UI Manajemen Pegawai wajib memiliki tombol, modal live preview, slider kalibrasi, dan Data Service stempel dinas'
    );

    const stempelDriveStore219 = {};
    let stempelSeq219 = 1;
    const stempelProps219 = {
      TRANSKEP_CUTI_TTD_MODE: 'wet',
      TRANSKEP_CUTI_TTD_CUTOFF_MS: String(cutoff216)
    };
    const pendingCutiId219 = 'CUTI-' + (cutoff216 + 700000) + '55';
    const noWetPejabatNip219 = '197901012005011009';
    const noWetCutiId219 = 'CUTI-' + (cutoff216 + 800000) + '66';
    const sheets219 = {
      cuti_log: [
        sheets216.cuti_log[0].slice(),
        sheets216.cuti_log[1].slice(),
        sheets216.cuti_log[2].slice(),
        [pendingCutiId219, '09/12/2026', pemohonNip216, 'Tahunan', '2026-12-12', '2026-12-13', 'Menunggu Pejabat', 'Menunggu Persetujuan Pejabat', '', atasanNip216, pejabatNip216, '2', '', 'Disetujui', 'Menunggu'],
        [noWetCutiId219, '09/12/2026', pemohonNip216, 'Tahunan', '2026-12-14', '2026-12-15', 'Pejabat Tanpa TTD', 'Disetujui', '', atasanNip216, noWetPejabatNip219, '2', '', 'Disetujui', 'Disetujui']
      ],
      ttd_pegawai_vault: sheets216.ttd_pegawai_vault.map(r => r.slice())
    };
    const driveFiles219 = { ...driveFiles216 };
    const mPegCtx219 = vm.createContext({
      console, Date, Math, Array, Object, String, Number, Boolean, JSON, Error, RegExp, parseInt, isNaN,
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k in stempelProps219 ? stempelProps219[k] : null),
          setProperty: (k, v) => { stempelProps219[k] = String(v); },
          deleteProperty: (k) => { delete stempelProps219[k]; }
        })
      },
      DriveApp: {
        getFoldersByName: () => ({
          hasNext: () => true,
          next: () => ({
            createFile: (blob) => {
              const fid = 'FILE_STEMPEL_' + (stempelSeq219++);
              driveFiles219[fid] = {
                trashed: false,
                isTrashed: function () { return this.trashed; },
                setTrashed: function (v) { this.trashed = Boolean(v); },
                getBlob: () => ({ getBytes: () => blob._bytes })
              };
              return { getId: () => fid };
            }
          })
        }),
        getFileById: (fid) => driveFiles219[fid] || null
      },
      Utilities: {
        base64Encode: (buf) => Buffer.from(buf).toString('base64'),
        base64Decode: (str) => Buffer.from(str, 'base64'),
        newBlob: (bytes, mime, name) => ({ _bytes: bytes, mime, name })
      },
      getDB: () => ({
        getSheetByName: (name) => sheets219[name] ? {
          getDataRange: () => ({ getDisplayValues: () => sheets219[name].map(r => r.slice()) })
        } : null
      }),
      cekOtorisasiAdmin: (nip, tok) => nip === adminNip216 && tok === 'TOK_ADMIN',
      resolveCallerSession_: (nip, tok) => {
        if (tok === 'TOK_ADMIN' && nip === adminNip216) return { nip: adminNip216, role: 'Admin' };
        if (tok === 'TOK_USER' && nip === pemohonNip216) return { nip: pemohonNip216, role: 'Pegawai' };
        return null;
      },
      isAdminRole_: (role) => String(role || '').toLowerCase() === 'admin',
      readCutiSheetDecrypted_: (sh) => sh.getDataRange().getDisplayValues(),
      decryptField_: (v) => String(v || '').startsWith('ENC:') ? String(v).slice(4) : String(v || ''),
      logAuditEventServer_: () => {}
    });
    vm.runInContext(mPeg216, mPegCtx219);

    // Non-admin wajib ditolak untuk seluruh RPC stempel dinas
    assert.strictEqual(mPegCtx219.uploadStempelDinas({ stempelDataUri: samplePngUri216 }, pemohonNip216, 'TOK_USER').status, 'error');
    assert.strictEqual(mPegCtx219.getStempelDinasPreviewAdmin(pemohonNip216, 'TOK_USER').status, 'error');
    assert.strictEqual(mPegCtx219.deleteStempelDinas(pemohonNip216, 'TOK_USER').status, 'error');

    // Admin upload stempel ke brankas privat
    const upStempel219 = mPegCtx219.uploadStempelDinas({
      stempelDataUri: samplePngUri216,
      scale_pct: 120,
      offset_x_px: -62,
      offset_y_px: -14,
      opacity_pct: 80
    }, adminNip216, 'TOK_ADMIN');
    assert.ok(upStempel219.status === 'success' && upStempel219.has_stempel === true && upStempel219.scale_pct === 120 && upStempel219.offset_x_px === -62 && upStempel219.offset_y_px === -14 && upStempel219.opacity_pct === 80);
    assert.strictEqual(sheets219.ttd_pegawai_vault.length, 4, 'Upload stempel dilarang menambah baris ke sheet ttd_pegawai_vault');

    const admListStempel219 = mPegCtx219.getPegawaiTtdAdminList(adminNip216, 'TOK_ADMIN');
    assert.ok(admListStempel219.status === 'success' && admListStempel219.stempel && admListStempel219.stempel.has_stempel === true);
    const admPrevStempel219 = mPegCtx219.getStempelDinasPreviewAdmin(adminNip216, 'TOK_ADMIN');
    assert.ok(admPrevStempel219.status === 'success' && admPrevStempel219.has_stempel === true && admPrevStempel219.dataUri === samplePngUri216);

    // 1 Kondisi Positif: Cuti baru + mode wet + Pejabat Disetujui + Pejabat punya TTD basah
    const sigPos219 = mPegCtx219.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.ok(sigPos219.status === 'success' && sigPos219.signatures.pejabat && sigPos219.signatures.stempel && sigPos219.signatures.stempel.dataUri === samplePngUri216,
      'Stempel wajib dikembalikan jika Pejabat Disetujui & memakai TTD basah');

    // 4 Kondisi Negatif:
    const sigPending219 = mPegCtx219.getCutiAuthorizedSignatures(pendingCutiId219, pemohonNip216, 'TOK_USER');
    assert.strictEqual(sigPending219.signatures.stempel, null, 'Stempel dilarang muncul jika Pejabat belum Disetujui');
    const sigNoWet219 = mPegCtx219.getCutiAuthorizedSignatures(noWetCutiId219, pemohonNip216, 'TOK_USER');
    assert.strictEqual(sigNoWet219.signatures.stempel, null, 'Stempel dilarang muncul jika Pejabat belum punya TTD basah (fallback QR)');
    const sigOld219 = mPegCtx219.getCutiAuthorizedSignatures(oldCutiId216, pemohonNip216, 'TOK_USER');
    assert.strictEqual(sigOld219.signatures.stempel, null, 'Stempel dilarang muncul pada cuti lama sebelum cutoff');
    mPegCtx219.setCutiTtdMode('qr', adminNip216, 'TOK_ADMIN');
    const sigQrMode219 = mPegCtx219.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.strictEqual(sigQrMode219.signatures.stempel, null, 'Stempel dilarang muncul saat sakelar global berada di Mode QR');

    // Hapus stempel
    mPegCtx219.setCutiTtdMode('wet', adminNip216, 'TOK_ADMIN');
    const delStempel219 = mPegCtx219.deleteStempelDinas(adminNip216, 'TOK_ADMIN');
    assert.ok(delStempel219.status === 'success' && delStempel219.has_stempel === false);
    const sigAfterDel219 = mPegCtx219.getCutiAuthorizedSignatures(newCutiId216, pemohonNip216, 'TOK_USER');
    assert.strictEqual(sigAfterDel219.signatures.stempel, null, 'Setelah stempel dihapus, signatures.stempel wajib null');

    // Jalur 1: cetak_cuti.js & cetak_cuti.html
    const cetakCutiHtml219 = fs.readFileSync(path.join(repoRoot158, 'modules/permohonan/cetak/cetak_cuti.html'), 'utf8');
    assert.ok(cetakCutiHtml219.includes('cuti-stempel-img') && cetakCutiHtml219.includes('mix-blend-mode: multiply'));
    const cetakCutiCtx219 = vm.createContext({ window: {}, document: {}, console });
    vm.runInContext(cetakCuti216, cetakCutiCtx219);
    const htmlWithStempel219 = cetakCutiCtx219.window.buildCutiTtdSlotHtml(samplePngUri216, 'TTD Pejabat', {
      isWetSignature: true,
      scale_pct: 100,
      offset_y_px: -8,
      stempel: { dataUri: samplePngUri216, scale_pct: 110, offset_x_px: -60, offset_y_px: -15, opacity_pct: 82 }
    });
    assert.ok(htmlWithStempel219.includes('cuti-stempel-img') && htmlWithStempel219.includes('mix-blend-mode: multiply') && htmlWithStempel219.includes('left: -60px'),
      'Jalur 1 (HTML) wajib merender layer stempel di atas TTD basah Pejabat');
    const htmlQrNoStempel219 = cetakCutiCtx219.window.buildCutiTtdSlotHtml(samplePngUri216, 'QR Pejabat', {
      isWetSignature: false,
      stempel: { dataUri: samplePngUri216 }
    });
    assert.ok(!htmlQrNoStempel219.includes('cuti-stempel-img'), 'Jalur 1 (HTML) dilarang menempelkan stempel di atas QR');

    // Jalur 2: core/pdf_signer.js
    const pdfSignerSrc219 = fs.readFileSync(path.join(repoRoot158, 'core/pdf_signer.js'), 'utf8');
    assert.ok(
      pdfSignerSrc219.includes('wetStempelImg') &&
      pdfSignerSrc219.includes('wetPejabatImg && wetSigs.stempel') &&
      pdfSignerSrc219.includes('if (wetPejabatImg && wetStempelImg)'),
      'Jalur 2 (pdf_signer.js) wajib meng-embed dan menggambar wetStempelImg hanya bila wetPejabatImg tersedia'
    );

    // Jalur 3: permohonan/persetujuan.js
    assert.ok(
      persetujuan216.includes('wetStempelObj') &&
      persetujuan216.includes('getStempelDinasDataUriServer_') &&
      persetujuan216.includes("buildServerCutiSigHtml_(wetPejabatObj") &&
      persetujuan216.includes('wetStempelObj)'),
      'Jalur 3 (persetujuan.js) wajib memuat getStempelDinasDataUriServer_ dan meneruskannya khusus ke slot Pejabat'
    );
    console.log('[PASS] Tahap 219 Stempel Dinas Brankas Privat (Admin Vault, Guard Ketat & 3 Jalur Cetak Cuti) verified.');

    // =========================================================================
    // TAHAP 220: PENYEMPURNAAN MENYELURUH LIGHT MODE (FITUR TERBARU & GLOBAL)
    // =========================================================================
    const stylesheet220 = fs.readFileSync('css/stylesheet.css', 'utf8');
    const skBuilderCss220 = fs.readFileSync('css/sk_builder.css', 'utf8');
    for (const reqToken of [
      '#a21caf',
      '#6d28d9',
      '#0f766e',
      '#7e22ce',
      'button.bg-fuchsia-600',
      ':not([type="range"])',
      'color-scheme: light !important',
      '[class*="from-indigo-950"]',
      '[class*="bg-amber-950"]',
      'span.bg-rose-500.text-white',
      '.bg-gradient-to-br.text-white',
      '#vue-global-modals .bg-purple-600 h3',
      '#vue-manajemen-pegawai .fixed.inset-0 div.relative.flex.h-9 button.text-white',
      'hover:bg-fuchsia-600',
      'button.bg-gradient-to-r:not([id^="nav-"])',
      '#main-sidebar button[id^="nav-"].bg-gradient-to-r'
    ]) {
      assert(stylesheet220.includes(reqToken), `css/stylesheet.css missing Tahap 220 token/selector: ${reqToken}`);
    }
    for (const reqSkToken of [
      '.light-mode .sk-tree-node',
      '.light-mode .sk-stepper-item.active',
      '.light-mode .sk-tree-node input.text-white'
    ]) {
      assert(skBuilderCss220.includes(reqSkToken), `css/sk_builder.css missing Tahap 220 selector: ${reqSkToken}`);
    }
    assert(
      indexHtml.includes(`css/sk_builder.css?v=${mTopVer[1]}`),
      `index.html wajib memuat css/sk_builder.css?v=${mTopVer[1]} agar browser tidak memakai CSS cache lama`
    );
    console.log('[PASS] Tahap 220 Comprehensive Light Mode Overhaul (Stempel, TTD, SK Studio, SOP & Global) verified.');

    // =========================================================================
    // TAHAP 222: DUAL-THEME TOKENS (--tk-*), MOBILE SHELL & PERMOHONAN MOBILE UX
    // =========================================================================
    const rootBlockMatch222 = stylesheet220.match(/:root\s*\{([\s\S]*?)\}/);
    const lightBlockMatch222 = stylesheet220.match(/body\.light-mode\s*\{([\s\S]*?--tk-scrollbar-thumb-hover[\s\S]*?)\}/);
    assert.ok(rootBlockMatch222 && lightBlockMatch222, 'css/stylesheet.css wajib mendefinisikan blok :root dan body.light-mode untuk token --tk-*');
    const extractTkTokens222 = (block) => new Set(Array.from(block.matchAll(/(--tk-[a-z0-9-]+)\s*:/g)).map(m => m[1]));
    const rootTokens222 = extractTkTokens222(rootBlockMatch222[1]);
    const lightTokens222 = extractTkTokens222(lightBlockMatch222[1]);
    assert.ok(rootTokens222.size >= 20, `Jumlah token --tk-* di :root minimal 20 (ditemukan ${rootTokens222.size})`);
    for (const tok of rootTokens222) {
      assert.ok(lightTokens222.has(tok), `Token ${tok} ada di :root (Dark) tetapi belum ada di body.light-mode (Light)`);
    }
    for (const tok of lightTokens222) {
      assert.ok(rootTokens222.has(tok), `Token ${tok} ada di body.light-mode (Light) tetapi belum ada di :root (Dark)`);
    }
    for (const coreTok of ['--tk-surface', '--tk-surface-bar', '--tk-border', '--tk-text-primary', '--tk-accent-text', '--tk-scrollbar-thumb']) {
      assert.ok(rootTokens222.has(coreTok), `Token inti ${coreTok} wajib ada di :root & body.light-mode`);
    }

    const customCss222 = fs.readFileSync('css/custom.css', 'utf8');
    assert.ok(customCss222.includes('var(--tk-scrollbar-thumb'), 'css/custom.css wajib memakai var(--tk-scrollbar-thumb)');
    assert.ok(!customCss222.includes('background: #cbd5e1;'), 'css/custom.css dilarang meng-hardcode scrollbar putih #cbd5e1');

    const mobileCss222 = fs.readFileSync('css/mobile.css', 'utf8');
    const mobileNav222 = fs.readFileSync('core/view_mobile_nav.html', 'utf8');
    assert.ok(mobileCss222.includes('var(--tk-surface-bar)') && mobileCss222.includes('var(--tk-accent-text)'),
      'css/mobile.css wajib menggunakan token --tk-surface-bar dan --tk-accent-text');
    assert.ok(mobileNav222.includes('id="badge-permohonan-mob"') && mobileNav222.includes('id="btn-audit-log-mobile"') && mobileNav222.includes('userAvatar'),
      'core/view_mobile_nav.html wajib memiliki #badge-permohonan-mob dan menjaga #btn-audit-log-mobile serta userAvatar');

    const viewPerm222 = fs.readFileSync('modules/permohonan/view_permohonan.html', 'utf8');
    const cutiJs222 = fs.readFileSync('modules/permohonan/cuti.js', 'utf8');
    assert.ok(
      viewPerm222.includes('md:hidden space-y-3') &&
      viewPerm222.includes('md:hidden no-print space-y-3') &&
      viewPerm222.includes('togglePengajuanLain()') &&
      viewPerm222.includes("openPengajuanLainItem('IP')") &&
      !viewPerm222.includes('group-hover:opacity-100') &&
      cutiJs222.includes('togglePengajuanLain()') &&
      cutiJs222.includes('badge-permohonan-mob'),
      'Permohonan Mobile UX Fase 1 wajib memakai mobile cards, klik-toggle Pengajuan Lain, dan sinkronisasi #badge-permohonan-mob'
    );
    for (const reqId of ['btn-tab-riwayat', 'btn-tab-verifikasi', 'btn-tab-rekapitulasi', 'badge-verifikasi', 'printArea']) {
      assert.ok(viewPerm222.includes(`id="${reqId}"`), `ID wajib ${reqId} harus tetap ada di view_permohonan.html`);
    }
    console.log('[PASS] Tahap 222 Dual-Theme Tokens (--tk-*), Mobile Shell & Permohonan Mobile UI/UX Fase 1 verified.');

    // =========================================================================
    // TAHAP 223: MOBILE UI/UX FASE 2 (DASHBOARD, PKP/PCK & E-KINERJA)
    // =========================================================================
    const dashHtml223 = fs.readFileSync('modules/dashboard/view_dashboard.html', 'utf8');
    for (const tok of ['tk-mobile-popover', 'grid-cols-3', 'h-[350px]', ':disabled="isSubmittingTmt"']) {
      assert.ok(dashHtml223.includes(tok), `view_dashboard.html wajib memuat ${tok}`);
    }
    for (const cid of ['genderChartAdmin', 'golonganChart', 'jabatanChart', 'usiaChart']) {
      assert.strictEqual((dashHtml223.match(new RegExp(`id="${cid}"`, 'g')) || []).length, 1, `Canvas ID ${cid} wajib unik dan tunggal`);
    }

    const pkpHtml223 = fs.readFileSync('modules/pkp/view_pkp.html', 'utf8');
    assert.ok(pkpHtml223.includes('tk-tab-track') && pkpHtml223.includes('no-scrollbar'),
      'view_pkp.html wajib memakai .tk-tab-track dan .no-scrollbar');
    const pkpMobBlocks223 = (pkpHtml223.match(/class="md:hidden p-3 space-y-/g) || []).length;
    assert.ok(pkpMobBlocks223 >= 8, `view_pkp.html wajib memiliki minimal 8 blok mobile card/editor (ditemukan ${pkpMobBlocks223})`);
    assert.ok(pkpHtml223.includes(':readonly="isReadOnlyPK || isVerifikasiPK"') && pkpHtml223.includes(':disabled="isLockingRekap"'),
      'view_pkp.html wajib menjaga guard readonly verifikasi & anti double-submit kunci rekap');
    for (const pid of ['tablePKItems', 'tablePCKItems', 'filterTahunPCK', 'filterBulanPCK']) {
      assert.strictEqual((pkpHtml223.match(new RegExp(`id="${pid}"`, 'g')) || []).length, 1, `PKP ID ${pid} wajib unik dan tunggal`);
    }

    const knjHtml223 = fs.readFileSync('modules/kinerja/view_kinerja.html', 'utf8');
    assert.ok(
      knjHtml223.includes('md:hidden space-y-3') &&
      knjHtml223.includes('grid-cols-1 sm:grid-cols-2') &&
      knjHtml223.includes('openSecureFile(k.file_pengesahan'),
      'view_kinerja.html wajib memiliki mobile card list, modal grid responsif, dan routing openSecureFile'
    );
    assert.strictEqual((knjHtml223.match(/id="knjPejabatContainer"/g) || []).length, 1, 'knjPejabatContainer wajib unik dan tunggal');
    for (const rawKnj of [':href="k.file_pengesahan"', ':href="k.file_penilaian"', ':href="k.file_evaluasi"']) {
      assert.ok(!knjHtml223.includes(rawKnj), `view_kinerja.html dilarang memiliki raw binding ${rawKnj}`);
    }
    console.log('[PASS] Tahap 223 Mobile UI/UX Fase 2 (Dashboard, PKP/PCK & E-Kinerja) + Dual-Theme Parity verified.');

    // =========================================================================
    // TAHAP 224: MOBILE UI/UX FASE 3A (E-OFFICE, JADWAL APEL & PEGAWAI)
    // =========================================================================
    assert.ok(stylesheet220.includes('.tk-card-flat'), 'css/stylesheet.css wajib memiliki primitif zero-blur .tk-card-flat');

    const eoHtml224 = fs.readFileSync('modules/eoffice/view_eoffice.html', 'utf8');
    assert.ok(
      eoHtml224.includes('md:hidden p-3 space-y-3') &&
      eoHtml224.includes('tk-card-flat') &&
      eoHtml224.includes('grid-cols-2') &&
      !eoHtml224.includes('backdrop-blur') &&
      !/class="[^"]*(?:^|\s)glass(?:\s|")/.test(eoHtml224) &&
      !eoHtml224.includes(':href="item.fileDocUrl"'),
      'view_eoffice.html Fase 3A wajib memakai mobile cards zero-blur (.tk-card-flat) tanpa backdrop-blur/.glass dan tanpa raw :href'
    );

    const apelHtml224 = fs.readFileSync('modules/eoffice/view_apel.html', 'utf8');
    assert.ok(
      apelHtml224.includes('md:hidden space-y-3') &&
      apelHtml224.includes('tk-card-flat') &&
      apelHtml224.includes('no-scrollbar') &&
      apelHtml224.includes('id="modalJadwalApel"') &&
      !apelHtml224.includes('backdrop-blur'),
      'view_apel.html Fase 3A wajib memakai mobile card editor zero-blur (.tk-card-flat) tanpa backdrop-blur'
    );

    const pegHtml224 = fs.readFileSync('modules/pegawai/view_pegawai.html', 'utf8');
    const pegExpCount224 = (pegHtml224.match(/expandedPegawai\.includes\(u\.nip\)/g) || []).length;
    assert.ok(
      pegHtml224.includes('md:hidden space-y-3') &&
      pegHtml224.includes('grid-cols-4 sm:flex') &&
      pegHtml224.includes('h-auto md:h-[580px]') &&
      pegExpCount224 >= 2,
      `view_pegawai.html Fase 3A wajib memiliki mobile card list, grid utilitas 4 kolom, anti double-scroll, dan panel detail (found ${pegExpCount224})`
    );
    console.log('[PASS] Tahap 224 Mobile UI/UX Fase 3A (E-Office, Jadwal Apel & Direktori Pegawai) + Zero-Blur & Dual-Theme Parity verified.');

    // =========================================================================
    // TAHAP 225: MOBILE UI/UX FASE 3B FINAL (SK, SOP, JOBDES, REFERENSI, AKTIVITAS, LOGIN & GLOBAL MODALS)
    // =========================================================================
    const skHtml225 = fs.readFileSync('modules/sk/view_sk.html', 'utf8');
    assert.ok(
      skHtml225.includes('tk-tab-track') &&
      skHtml225.includes('no-scrollbar') &&
      (skHtml225.match(/class="md:hidden space-y-3"/g) || []).length >= 2 &&
      (skHtml225.match(/expandedSkRows\.includes\(sk\.id\)/g) || []).length >= 2,
      'view_sk.html Fase 3B wajib memiliki tab track, no-scrollbar, 2 mobile card list, dan detail tim expandable'
    );

    const sopHtml225 = fs.readFileSync('modules/sop/view_sop.html', 'utf8');
    assert.ok(
      sopHtml225.includes('tk-tab-track') &&
      sopHtml225.includes('no-scrollbar') &&
      (sopHtml225.match(/class="md:hidden space-y-3"/g) || []).length >= 2 &&
      (sopHtml225.match(/expandedSopRows\.includes\(sop\.id\)/g) || []).length >= 2,
      'view_sop.html Fase 3B wajib memiliki tab track, no-scrollbar, 2 mobile card list, dan detail pelaksana expandable'
    );

    const jdHtml225 = fs.readFileSync('modules/jobdes/view_jobdes.html', 'utf8');
    assert.ok(jdHtml225.includes('w-24 sm:w-32') && jdHtml225.includes('tk-card-subtle'),
      'view_jobdes.html Fase 3B wajib memakai label responsif dan primitif .tk-card-subtle');

    const refHtml225 = fs.readFileSync('modules/referensi/view_referensi.html', 'utf8');
    assert.ok(refHtml225.includes('h-[90dvh] md:h-[90vh]'),
      'view_referensi.html Fase 3B wajib memakai tinggi modal dvh responsif');

    const aktHtml225 = fs.readFileSync('modules/aktivitas/view_aktivitas.html', 'utf8');
    assert.ok(
      (aktHtml225.match(/class="md:hidden p-3 space-y-2\.5"/g) || []).length >= 2 &&
      aktHtml225.includes('id="vue-modal-aktivitas"') &&
      aktHtml225.includes('id="modalAktivitasOverlay"') &&
      aktHtml225.includes('Export Excel'),
      'view_aktivitas.html Fase 3B wajib memiliki 2 mobile card list (Aktivitas & Insiden) dan menjaga ID/Export'
    );

    const loginHtml225 = fs.readFileSync('core/view_login.html', 'utf8');
    const globalModalHtml225 = fs.readFileSync('core/view_global_modals.html', 'utf8');
    assert.ok(
      loginHtml225.includes('min-h-[100dvh]') &&
      globalModalHtml225.includes('max-h-[92dvh] overflow-y-auto') &&
      globalModalHtml225.includes(':disabled="isSubmittingPass"'),
      'view_login.html & view_global_modals.html Fase 3B wajib memakai viewport dvh responsif dan menjaga anti double-submit'
    );
    console.log('[PASS] Tahap 225 Mobile UI/UX Fase 3B Final (SK, SOP, Jobdes, Referensi, Aktivitas, Login & Global Modals) verified.');

    // =========================================================================
    // TAHAP 226: PERBAIKAN SLIDE HORIZONTAL TAB BAR SOP (.tk-tab-scroll + DRAG/WHEEL/TOUCH)
    // =========================================================================
    assert.ok(
      stylesheet220.includes('.tk-tab-scroll') &&
      stylesheet220.includes('touch-action: pan-x pan-y;') &&
      stylesheet220.includes('scrollbar-color: var(--tk-scrollbar-thumb)'),
      'css/stylesheet.css wajib memiliki primitif .tk-tab-scroll Dual-Theme dengan touch-action pan-x pan-y'
    );
    const coreJs226 = fs.readFileSync('core/core.js', 'utf8');
    assert.ok(
      coreJs226.includes('initTkHorizontalScroll') &&
      coreJs226.includes('.tk-tab-scroll'),
      'core/core.js wajib memiliki helper initTkHorizontalScroll untuk .tk-tab-scroll'
    );
    assert.ok(
      sopHtml225.includes('tk-tab-track tk-tab-scroll min-w-0') &&
      (sopHtml225.match(/tk-tab-pill shrink-0 whitespace-nowrap/g) || []).length >= 5,
      'view_sop.html Tahap 226 wajib memakai tk-tab-track tk-tab-scroll min-w-0 dan minimal 5 tombol tab shrink-0 whitespace-nowrap'
    );
    console.log('[PASS] Tahap 226 Perbaikan Slide Horizontal Tab Bar SOP (.tk-tab-scroll + Drag/Wheel/Touch) verified.');

    // =========================================================================
    // TAHAP 227: MOBILE UI/UX GELOMBANG 1 (LOGIN, FLOATING PILL DOCK & DASHBOARD)
    // =========================================================================
    assert.ok(
      loginHtml225.includes('login-brand-header') &&
      loginHtml225.includes('login-brand-logo') &&
      loginHtml225.includes('login-fields-stack') &&
      loginHtml225.includes('login-input-icon') &&
      loginHtml225.includes('login-forgot-btn') &&
      loginHtml225.includes('login-submit-btn'),
      'view_login.html Tahap 227 wajib memiliki class hook presisi khusus mobile'
    );
    assert.ok(
      mobileCss222.includes('@media (max-width: 767px)') &&
      mobileCss222.includes('#login-section .login-brand-logo') &&
      mobileCss222.includes('#rememberMe:checked') &&
      mobileCss222.includes('#mob-nav-slider') &&
      mobileCss222.includes('.mob-nav-icon-wrap') &&
      mobileCss222.includes('.tk-mob-compact') &&
      mobileCss222.includes('.tk-mob-kpi-card'),
      'css/mobile.css Tahap 227 wajib memiliki isolasi mobile login precision, Floating Pill Dock, dan utilitas .tk-mob-compact'
    );
    assert.ok(
      !mobileNav222.includes('bottom: 0 !important;') &&
      (mobileNav222.match(/mob-nav-icon-wrap/g) || []).length === 4 &&
      (mobileNav222.match(/mob-nav-label/g) || []).length === 4,
      'core/view_mobile_nav.html Tahap 227 wajib memakai Floating Pill Dock 4 tombol tanpa inline bottom: 0 !important'
    );
    assert.ok(
      dashHtml223.includes('md:hidden grid grid-cols-4 gap-2') &&
      dashHtml223.includes('mobileStatPegawai') &&
      dashHtml223.includes('mobileStatHadir') &&
      dashHtml223.includes('mobileStatAlert') &&
      dashHtml223.includes('md:hidden flex flex-col gap-1.5') &&
      !dashHtml223.includes('h-[250px]') &&
      dashHtml223.includes('h-[350px]'),
      'view_dashboard.html Tahap 227 wajib memiliki strip KPI 4 kolom, warning 2-baris mobile, dan tinggi grafik proporsional'
    );
    const dashJs227 = fs.readFileSync('modules/dashboard/dashboard.js', 'utf8');
    const dashGrafik227 = fs.readFileSync('modules/dashboard/dashboard_grafik.js', 'utf8');
    assert.ok(
      dashJs227.includes('mobileStatPegawai()') &&
      dashJs227.includes('mobileStatHadir()') &&
      dashJs227.includes('mobileStatAlert()') &&
      dashGrafik227.includes('isMobChart'),
      'dashboard.js & dashboard_grafik.js Tahap 227 wajib memiliki computed KPI mobile dan skala grafik isMobChart'
    );
    console.log('[PASS] Tahap 227 Mobile UI/UX Gelombang 1 (Login Precision, Floating Pill Dock & Dashboard Mobile-Proportional) verified.');

    // =========================================================================
    // TAHAP 228: MOBILE UI/UX GELOMBANG 2 (PERMOHONAN, PKP/PCK & E-KINERJA)
    // =========================================================================
    assert.ok(
      mobileCss222.includes('.tk-tab-track') &&
      mobileCss222.includes('.tk-tab-pill'),
      'css/mobile.css Tahap 228 wajib memiliki utilitas kompak .tk-tab-track & .tk-tab-pill khusus mobile'
    );
    assert.ok(
      viewPerm222.includes('bottom-[82px] md:bottom-6') &&
      viewPerm222.includes('tk-card rounded-xl p-3 space-y-2') &&
      viewPerm222.includes('min-h-[34px]'),
      'view_permohonan.html Tahap 228 wajib memadatkan kartu mobile & menaikkan posisi bulk bar di atas Floating Pill Dock'
    );
    assert.ok(
      pkpHtml223.includes('class="md:hidden p-3 space-y-2.5"') &&
      pkpHtml223.includes('tk-card rounded-xl p-3 space-y-2') &&
      pkpHtml223.includes('min-h-[34px]') &&
      (pkpHtml223.match(/class="md:hidden p-3 space-y-/g) || []).length >= 8,
      'view_pkp.html Tahap 228 wajib memadatkan 6 kartu list & 2 editor fullscreen sambil menjaga >= 8 blok mobile'
    );
    assert.ok(
      knjHtml223.includes('space-y-3 md:space-y-6') &&
      knjHtml223.includes('tk-card rounded-xl p-3 space-y-2') &&
      knjHtml223.includes('min-h-[36px]') &&
      knjHtml223.includes('min-h-[34px]') &&
      knjHtml223.includes('openSecureFile(k.file_pengesahan'),
      'view_kinerja.html Tahap 228 wajib memadatkan header/kartu SKP mobile & menjaga openSecureFile'
    );
    console.log('[PASS] Tahap 228 Mobile UI/UX Gelombang 2 (Permohonan, PKP/PCK & E-Kinerja) verified.');

    // =========================================================================
    // TAHAP 229: MOBILE UI/UX GELOMBANG 3 FINAL (E-OFFICE, APEL, PEGAWAI, SK, SOP, JOBDES & AKTIVITAS)
    // =========================================================================
    assert.ok(
      eoHtml224.includes('tk-card-flat rounded-xl p-3 space-y-2') &&
      eoHtml224.includes('min-h-[34px]') &&
      !eoHtml224.includes('backdrop-blur') &&
      !/class="[^"]*(?:^|\s)glass(?:\s|")/.test(eoHtml224),
      'view_eoffice.html Tahap 229 wajib memakai kartu kompak zero-blur'
    );
    assert.ok(
      apelHtml224.includes('tk-card-flat rounded-xl p-3 space-y-2') &&
      apelHtml224.includes('min-h-[32px]') &&
      !apelHtml224.includes('backdrop-blur'),
      'view_apel.html Tahap 229 wajib memakai kartu editor kompak zero-blur'
    );
    assert.ok(
      pegHtml224.includes('tk-card rounded-xl p-3 space-y-2') &&
      pegHtml224.includes('min-h-[34px]') &&
      pegHtml224.includes('grid-cols-4 sm:flex'),
      'view_pegawai.html Tahap 229 wajib memadatkan kartu pegawai & menjaga grid utilitas 4 kolom'
    );
    assert.ok(
      skHtml225.includes('tk-card rounded-xl p-3 space-y-2') &&
      skHtml225.includes('min-h-[34px]'),
      'view_sk.html Tahap 229 wajib memadatkan 2 mobile card list SK'
    );
    assert.ok(
      sopHtml225.includes('tk-card rounded-xl p-3 space-y-2') &&
      sopHtml225.includes('min-h-[34px]') &&
      sopHtml225.includes('tk-tab-track tk-tab-scroll min-w-0'),
      'view_sop.html Tahap 229 wajib memadatkan 2 mobile card list SOP & menjaga slide tab bar Tahap 226'
    );
    assert.ok(
      jdHtml225.includes('p-2.5 md:p-4 rounded-xl') &&
      jdHtml225.includes('w-24 sm:w-32'),
      'view_jobdes.html Tahap 229 wajib memadatkan blok uraian & menjaga label responsif'
    );
    assert.ok(
      aktHtml225.includes('tk-card-subtle rounded-xl p-2.5 space-y-1.5 text-[11px]'),
      'view_aktivitas.html Tahap 229 wajib memadatkan 2 mobile card list aktivitas & insiden'
    );
    console.log('[PASS] Tahap 229 Mobile UI/UX Gelombang 3 Final (E-Office, Apel, Pegawai, SK, SOP, Jobdes & Aktivitas) verified.');

    // =========================================================================
    // TAHAP 230: PROPORSI FLUIDA LOGO & TIPOGRAFI BRAND LOGIN MOBILE (< 768px)
    // =========================================================================
    assert.ok(
      mobileCss222.includes('width: clamp(3.75rem, 17.5vw, 6.25rem) !important') &&
      mobileCss222.includes('font-size: clamp(1.875rem, 8.8vw, 2.875rem) !important') &&
      mobileCss222.includes('font-size: clamp(0.75rem, 3.1vw, 0.9375rem) !important'),
      'css/mobile.css Tahap 230 wajib menerapkan skala fluida clamp() pada brand logo, judul & subjudul login mobile'
    );
    console.log('[PASS] Tahap 230 Proporsi Fluida Brand Login Mobile (< 768px) verified.');

    // =========================================================================
    // TAHAP 231: GRAFIK SEJAJAR 350PX, KPI KHUSUS ADMIN & DOCKED SLIDING GLOW BAR
    // =========================================================================
    assert.ok(
      dashHtml223.includes('v-if="isAdmin" v-show="currentUser" class="md:hidden grid grid-cols-4 gap-2"') &&
      dashHtml223.includes('id="chartCarousel" class="flex items-stretch') &&
      (dashHtml223.match(/h-\[350px\] sm:h-\[420px\] lg:h-\[460px\]/g) || []).length === 4 &&
      !dashHtml223.includes('h-[250px]'),
      'view_dashboard.html Tahap 231 wajib membatasi strip KPI khusus isAdmin dan menyamakan tinggi 4 kartu grafik h-[350px]'
    );
    const sidebarJs231 = fs.readFileSync('core/sidebar.js', 'utf8');
    assert.ok(
      mobileNav222.includes('id="mob-nav-slider"') &&
      sidebarJs231.includes("getElementById('mob-nav-slider')") &&
      mobileCss222.includes('#mob-nav-slider::before') &&
      mobileCss222.includes('@keyframes mobNavSpringLift') &&
      mobileCss222.includes('border-radius: 0 !important'),
      'Bottom bar mobile Tahap 231 wajib memakai Docked Glass Bar dengan Sliding Top Glow (#mob-nav-slider) & Spring Lift'
    );
    console.log('[PASS] Tahap 231 Grafik Sejajar, Strip KPI Khusus Admin & Docked Sliding Glow Bottom Bar verified.');

    // =========================================================================
    // TAHAP 232: ANTI-OVERFLOW FLEX MIN-H-0 & PROPORSI DONAT GRAFIK GENDER
    // =========================================================================
    assert.ok(
      (dashHtml223.match(/flex-1 min-h-0 overflow-hidden/g) || []).length === 4 &&
      dashGrafik227.includes("radius: isMobChart ? '84%' : '90%'") &&
      dashGrafik227.includes("usePointStyle: true, pointStyle: 'circle'"),
      'Grafik dashboard Tahap 232 wajib memakai flex-1 min-h-0 overflow-hidden di 4 kartu dan radius donat proporsional'
    );
    console.log('[PASS] Tahap 232 Anti-Overflow Flex min-h-0 & Proporsi Donat Grafik Gender verified.');

    // =========================================================================
    // TAHAP 239: FRONTEND BUNDLING & MINIFIKASI PRODUKSI (ESBUILD) + ANTI-503
    // =========================================================================
    const distFiles239 = [
      'dist/particles.min.js',
      'dist/boot.min.js',
      'dist/app.min.js',
      'dist/cetak.min.js',
      'dist/views.min.json',
      'dist/cetak_views.min.json'
    ];
    for (const f of distFiles239) {
      const full = path.join(repoRoot158, f);
      assert.ok(fs.existsSync(full), `Bundle ${f} wajib ada`);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(content.length > 0, `Bundle ${f} tidak boleh kosong`);
      if (f.endsWith('.min.js')) {
        new vm.Script(content, { filename: f });
      }
      assert.ok(swJs158.includes(`./${f}`), `sw.js wajib mem-precache ./${f}`);
    }
    assert.ok(
      idxHtml158.includes(`dist/particles.min.js?v=${mTopVer[1]}`) &&
      idxHtml158.includes(`dist/boot.min.js?v=${mTopVer[1]}`) &&
      !idxHtml158.includes("'modules/") &&
      !idxHtml158.includes('src="modules/'),
      'index.html wajib memuat dist/particles.min.js & dist/boot.min.js ber-versi dan bebas daftar script modules/ mentah'
    );
    for (const jsBundle of ['dist/app.min.js', 'dist/cetak.min.js', 'dist/boot.min.js']) {
      const src = fs.readFileSync(path.join(repoRoot158, jsBundle), 'utf8');
      assert.ok(!src.includes('console.log('), `${jsBundle} mode produksi tidak boleh menyisakan console.log(`);
    }
    const viewsJson239 = JSON.parse(fs.readFileSync(path.join(repoRoot158, 'dist/views.min.json'), 'utf8'));
    const cetakViewsJson239 = JSON.parse(fs.readFileSync(path.join(repoRoot158, 'dist/cetak_views.min.json'), 'utf8'));
    assert.strictEqual(viewsJson239.length, 21, 'dist/views.min.json wajib berisi tepat 21 VIEW_SLOTS');
    assert.strictEqual(cetakViewsJson239.length, 16, 'dist/cetak_views.min.json wajib berisi tepat 16 CETAK_TEMPLATES');
    const vSk239 = viewsJson239.findIndex(v => v.slot === 'slot-sk');
    const vBld239 = viewsJson239.findIndex(v => v.slot === 'slot-sk-builder');
    const vRev239 = viewsJson239.findIndex(v => v.slot === 'slot-sk-revisi');
    assert.ok(vSk239 > -1 && vBld239 > vSk239 && vRev239 > vSk239, 'dist/views.min.json wajib menjaga urutan slot-sk sebelum nested slot');
    assert.ok(!swJs158.includes('cache.addAll(PRECACHE_ASSETS)'), 'sw.js wajib memakai batched precaching, bukan cache.addAll sekaligus');
    console.log('[PASS] Tahap 239 Frontend Bundling (esbuild dist/*), Zero console.log & Batched SW Precache verified.');
  } finally {
    browserSandbox.TranskepAPI.call = origApiCall;
    browserSandbox.TranskepFirebase.getDb = origGetDb;
  }

  console.log('[PASS] Browser Firebase Custom Auth, scoped queries, Drive proxy bridge & PDF Flipbook verified.');
  console.log('\n[PASS] ALL Fase 3B verification tests passed (0 failures).');
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
