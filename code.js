// ==========================================
// FILE: code.gs (Core Controller & API)
// ==========================================

function doGet(e) {
  // 1. TRANSKEP ADAPTOR: Cek apakah pemanggil adalah API (GitHub Pages / Domain Luar)
  if (e && e.parameter && (e.parameter.api === 'true' || e.parameter.format === 'json')) {
    return handleApiGet_(e);
  }

  // 2. Default: Render Web App Google Apps Script dengan proteksi anti-clickjacking
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('TRANSKEP v2.1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ------------------------------------------
// FUNGSI PEMBANTU KONEKSI & KEAMANAN (TRANSKEP)
// ------------------------------------------

// 1. Sentralisasi Koneksi Database (DRY)
function getDB() {
  let ss;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch(e) {}
  if(!ss) ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("TRANSKEP_DB_ID"));
  return ss;
}

// 2. Sentralisasi Token Sesi Kriptografis (HMAC-SHA256) & Validasi RBAC (DRY)
var _cachedSessionSecret_ = null;
var SESSION_TOKEN_TTL_SEC_ = 21600; // 6 jam (selaras dengan batas maksimal CacheService GAS)
var SESSION_CACHE_TTL_SEC_ = 21600; // 6 jam batas maksimal CacheService GAS
var REVOKED_JTIS_PROP_KEY_ = 'TRANSKEP_REVOKED_JTIS';
var USER_SESSION_EPOCH_PROP_KEY_ = 'TRANSKEP_USER_SESSION_EPOCHS';

function normalizeNipKey_(val) {
  return String(val === null || val === undefined ? '' : val).replace(/['"\s]/g, '').trim();
}

function getUserSessionEpoch_(nip) {
  const cleanNip = normalizeNipKey_(nip);
  if (!cleanNip) return 0;

  try {
    const cached = CacheService.getScriptCache().get('sess_epoch_' + cleanNip);
    if (cached) {
      const parsedEpoch = parseInt(cached, 10);
      if (!isNaN(parsedEpoch) && parsedEpoch > 0) return parsedEpoch;
    }
  } catch (e) {}

  try {
    const raw = PropertiesService.getScriptProperties().getProperty(USER_SESSION_EPOCH_PROP_KEY_);
    if (!raw) return 0;
    const map = JSON.parse(raw);
    if (map && typeof map === 'object' && map[cleanNip]) {
      const propEpoch = parseInt(map[cleanNip], 10) || 0;
      if (propEpoch > 0) {
        try {
          CacheService.getScriptCache().put('sess_epoch_' + cleanNip, String(propEpoch), SESSION_CACHE_TTL_SEC_);
        } catch (eC) {}
        return propEpoch;
      }
    }
  } catch (e) {}

  return 0;
}

function setUserSessionEpoch_(nip, epochSec) {
  const cleanNip = normalizeNipKey_(nip);
  const val = Math.floor(Number(epochSec) || 0);
  if (!cleanNip || val <= 0) return 0;

  try {
    CacheService.getScriptCache().put('sess_epoch_' + cleanNip, String(val), SESSION_CACHE_TTL_SEC_);
  } catch (e) {}

  try {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(USER_SESSION_EPOCH_PROP_KEY_);
    let map = {};
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) map = parsed;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const maxAge = SESSION_TOKEN_TTL_SEC_ + 3600;
    const pruned = {};
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const ep = parseInt(map[k], 10) || 0;
      if (ep > 0 && (nowSec - ep) <= maxAge) {
        pruned[k] = ep;
      }
    }
    pruned[cleanNip] = val;
    props.setProperty(USER_SESSION_EPOCH_PROP_KEY_, JSON.stringify(pruned));
  } catch (e) {}

  return val;
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getSessionSecret_() {
  if (_cachedSessionSecret_) return _cachedSessionSecret_;
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('TRANSKEP_SESSION_SECRET');
  if (!secret) {
    const lock = LockService.getScriptLock();
    let locked = false;
    try {
      locked = lock.tryLock(5000);
      secret = props.getProperty('TRANSKEP_SESSION_SECRET');
      if (!secret) {
        const seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + new Date().getTime();
        const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
        secret = bytesToHex_(digest);
        props.setProperty('TRANSKEP_SESSION_SECRET', secret);
      }
    } finally {
      if (locked) {
        try { lock.releaseLock(); } catch (eLock) {}
      }
    }
  }
  if (!secret) throw new Error('Kunci sesi server tidak tersedia.');
  _cachedSessionSecret_ = secret;
  return secret;
}

function signSessionToken_(nip, role, customIatSec) {
  const cleanNip = normalizeNipKey_(nip);
  const nowSec = Math.floor(Date.now() / 1000);
  const minEpoch = getUserSessionEpoch_(cleanNip);
  const baseIat = Math.max(nowSec, minEpoch);
  const iatSec = (Number(customIatSec) > baseIat) ? Math.floor(Number(customIatSec)) : baseIat;
  const jti = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  const payloadObj = {
    n: cleanNip,
    r: String(role || ''),
    iat: iatSec,
    exp: iatSec + SESSION_TOKEN_TTL_SEC_,
    jti: jti
  };
  const payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj)).replace(/=+$/, '');
  const signingInput = 'v2.' + payloadB64;
  const sigHex = bytesToHex_(Utilities.computeHmacSha256Signature(signingInput, getSessionSecret_()));
  return { token: signingInput + '.' + sigHex, jti: jti, exp: payloadObj.exp };
}

function parseAndVerifySignedToken_(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = String(token).trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v2' || !parts[1] || !parts[2]) return null;

  const signingInput = parts[0] + '.' + parts[1];
  let expectedHex = '';
  try {
    expectedHex = bytesToHex_(Utilities.computeHmacSha256Signature(signingInput, getSessionSecret_()));
  } catch (e) {
    return null;
  }
  if (!constantTimeEquals_(String(parts[2]).toLowerCase(), expectedHex.toLowerCase())) {
    return null;
  }

  try {
    const mod = parts[1].length % 4;
    if (mod === 1) return null;
    const paddedB64 = mod === 0 ? parts[1] : parts[1] + '==='.slice(0, 4 - mod);
    const jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(paddedB64)).getDataAsString('UTF-8');
    const payload = JSON.parse(jsonStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload || !payload.n || !payload.jti || !payload.exp || Number(payload.exp) <= nowSec) {
      return null;
    }
    return payload;
  } catch (e) {
    return null;
  }
}

function isJtiRevoked_(jti) {
  if (!jti) return true;
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get('revoked_' + jti)) return true;
  } catch (e) {}

  try {
    const raw = PropertiesService.getScriptProperties().getProperty(REVOKED_JTIS_PROP_KEY_);
    if (!raw) return false;
    const list = JSON.parse(raw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].j === jti && Number(list[i].e) > nowSec) {
          try {
            CacheService.getScriptCache().put('revoked_' + jti, '1', Math.min(SESSION_CACHE_TTL_SEC_, Math.max(60, Number(list[i].e) - nowSec)));
          } catch (eC) {}
          return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function revokeSessionToken_(token) {
  if (!token || typeof token !== 'string') return;
  const cache = CacheService.getScriptCache();
  try {
    cache.remove(token);
    cache.remove(token + '_role');
  } catch (e) {}

  const payload = parseAndVerifySignedToken_(token);
  if (!payload || !payload.jti) return;

  const nowSec = Math.floor(Date.now() / 1000);
  const remSec = Math.min(SESSION_CACHE_TTL_SEC_, Math.max(60, Number(payload.exp) - nowSec));
  try {
    cache.remove('sess_' + payload.jti);
    cache.put('revoked_' + payload.jti, '1', remSec);
  } catch (e) {}

  const lock = (typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function')
    ? LockService.getScriptLock()
    : null;
  let locked = false;
  try {
    if (lock) locked = lock.tryLock(3000);
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(REVOKED_JTIS_PROP_KEY_);
    let list = [];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    }
    const active = list.filter(item => item && item.j && item.j !== payload.jti && Number(item.e) > nowSec);
    active.push({ j: payload.jti, e: Number(payload.exp) });
    if (active.length > 250) active.splice(0, active.length - 250);
    props.setProperty(REVOKED_JTIS_PROP_KEY_, JSON.stringify(active));
  } catch (e) {
  } finally {
    if (locked && lock) {
      try { lock.releaseLock(); } catch (eLock) {}
    }
  }
}

function getVerifiedSession_(nip, clientToken) {
  const cleanNip = normalizeNipKey_(nip);
  if (!cleanNip || !clientToken || typeof clientToken !== 'string') return null;

  const payload = parseAndVerifySignedToken_(clientToken);
  if (!payload || normalizeNipKey_(payload.n) !== cleanNip) return null;
  if (isJtiRevoked_(payload.jti)) return null;
  const minEpoch = getUserSessionEpoch_(cleanNip);
  if (minEpoch > 0 && Number(payload.iat || 0) < minEpoch) return null;

  const cache = CacheService.getScriptCache();
  try {
    const cachedSessStr = cache.get('sess_' + payload.jti);
    if (cachedSessStr) {
      const cachedSess = JSON.parse(cachedSessStr);
      if (cachedSess && normalizeNipKey_(cachedSess.nip) === cleanNip) {
        return { nip: cleanNip, role: String(cachedSess.role || ''), jti: payload.jti };
      }
      return null;
    }
  } catch (e) {}

  // Pemulihan cache hanya dilakukan SETELAH tanda tangan HMAC + revokasi terverifikasi,
  // sekaligus mengambil role terbaru & memastikan akun masih terdaftar di user_data.
  try {
    const ss = getDB();
    const sheet = ss.getSheetByName('user_data');
    if (!sheet) return null;
    const data = readUserSheetDecrypted_(sheet);
    for (let i = 1; i < data.length; i++) {
      if (normalizeNipKey_(data[i][0]) === cleanNip) {
        const liveRole = String(data[i][3] || '');
        const nowSec = Math.floor(Date.now() / 1000);
        const ttl = Math.min(SESSION_CACHE_TTL_SEC_, Math.max(60, Number(payload.exp) - nowSec));
        try {
          cache.put('sess_' + payload.jti, JSON.stringify({ nip: cleanNip, role: liveRole }), ttl);
        } catch (ePut) {}
        return { nip: cleanNip, role: liveRole, jti: payload.jti };
      }
    }
  } catch (e) {}
  return null;
}

function cekOtorisasi(nip, clientToken) {
  return Boolean(getVerifiedSession_(nip, clientToken));
}

// 3. Sentralisasi Validasi Role Admin / Operator (DRY & RBAC)
function cekOtorisasiAdmin(nip, clientToken) {
  const sess = getVerifiedSession_(nip, clientToken);
  if (!sess) return false;
  const cr = String(sess.role || '').toLowerCase().trim();
  return cr === 'admin' || cr === 'operator';
}

// 3b. Alias Kompatibilitas Validasi Role Admin / Operator (DRY & RBAC)
function cekOtorisasiAdminOrOperator(nip, clientToken) {
  return cekOtorisasiAdmin(nip, clientToken);
}

// 3c. Konteks Sesi Terverifikasi per-Request & Helper Otorisasi (Fase 2)
var _ACTIVE_SESSION_ = null;

function setActiveSession_(sess) {
  _ACTIVE_SESSION_ = (sess && sess.nip) ? sess : null;
}

function getActiveSession_() {
  return _ACTIVE_SESSION_;
}

function clearActiveSession_() {
  _ACTIVE_SESSION_ = null;
}

function isAdminRole_(role) {
  const cr = String(role || '').toLowerCase().trim();
  return cr === 'admin' || cr === 'operator' || cr === 'super admin' || cr === 'administrator';
}

// 3c-2. Validasi Anti-Self-Approval & Keberadaan Atasan/Pejabat di user_data (H1)
function validateApproverAssignment_(ownerNip, approverNip, fieldLabel, ss, callerRole, opts) {
  const options = opts || {};
  const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
  const cleanOwner = norm(ownerNip);
  const cleanApprover = norm(approverNip);
  if (!cleanApprover || cleanApprover === '-') {
    if (options.required) {
      return { ok: false, message: (fieldLabel || 'Pejabat penyetuju') + ' wajib ditentukan.' };
    }
    return { ok: true };
  }
  const isAdmin = isAdminRole_(callerRole);
  if (cleanOwner && cleanApprover === cleanOwner && !isAdmin) {
    // Pengecualian eksplisit hanya jika pemohon adalah pimpinan puncak (Ketua)
    let isKetua = false;
    try {
      const sheetUser = ss ? ss.getSheetByName('user_data') : null;
      if (sheetUser) {
        const uData = readUserSheetDecrypted_(sheetUser);
        for (let i = 1; i < uData.length; i++) {
          if (norm(uData[i][0]) === cleanOwner) {
            const jab = String(uData[i][2] || '').toLowerCase().trim();
            isKetua = (jab === 'ketua' || jab.indexOf('ketua pengadilan') !== -1);
            break;
          }
        }
      }
    } catch (eJab) {}
    if (!isKetua) {
      return {
        ok: false,
        message: 'Akses Ditolak: ' + (fieldLabel || 'Atasan/Pejabat penyetuju') + ' tidak boleh sama dengan NIP pemohon (self-approval dilarang).'
      };
    }
  }
  if (ss && !options.skipExistsCheck) {
    try {
      const sheetUser = ss.getSheetByName('user_data');
      if (sheetUser) {
        const uData = readUserSheetDecrypted_(sheetUser);
        let found = false;
        for (let i = 1; i < uData.length; i++) {
          if (norm(uData[i][0]) === cleanApprover) {
            found = true;
            break;
          }
        }
        if (!found) {
          return {
            ok: false,
            message: (fieldLabel || 'Atasan/Pejabat penyetuju') + ' dengan NIP tersebut tidak terdaftar di database pegawai.'
          };
        }
      }
    } catch (eFind) {}
  }
  return { ok: true };
}

function resolveCallerSession_(explicitNip, clientToken) {
  if (explicitNip !== undefined && explicitNip !== null && String(explicitNip).trim() !== '' && clientToken) {
    return getVerifiedSession_(explicitNip, clientToken);
  }
  return getActiveSession_();
}

// 3d. Sanitasi HTML Server & PDF (Anti-XSS & Anti-SSRF PDF Renderer)
function sanitizePdfHtml_(html) {
  let str = String(html == null ? '' : html);
  str = str
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[\s\S]*?<\/object>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
    .replace(/<form\b[\s\S]*?<\/form>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*(['"]?)refresh\1[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/(href|src|action)\s*=\s*(['"]?)\s*(javascript|vbscript|data\s*:\s*text\/html):/gi, '$1=$2blocked:');
  return str;
}

// 3e. Server-Side Rate Limiting Berbasis CacheService (Anti Brute-Force & OTP Flooding)
function checkRateLimitBlocked_(key, maxAttempts) {
  try {
    const cache = CacheService.getScriptCache();
    const lockVal = cache.get('rl_lock_' + key);
    if (lockVal) return true;
    const raw = cache.get('rl_cnt_' + key);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed && Number(parsed.exp) > nowSec && Number(parsed.c) >= maxAttempts) {
      return true;
    }
  } catch (e) {}
  return false;
}

function recordRateLimitHit_(key, maxAttempts, windowSec, lockSec) {
  try {
    const cache = CacheService.getScriptCache();
    const nowSec = Math.floor(Date.now() / 1000);
    let count = 0;
    let exp = nowSec + windowSec;
    const raw = cache.get('rl_cnt_' + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Number(parsed.exp) > nowSec) {
        count = Number(parsed.c) || 0;
        exp = Number(parsed.exp);
      }
    }
    count += 1;
    const ttl = Math.min(21600, Math.max(10, exp - nowSec));
    cache.put('rl_cnt_' + key, JSON.stringify({ c: count, exp: exp }), ttl);
    if (count >= maxAttempts && lockSec > 0) {
      cache.put('rl_lock_' + key, '1', Math.min(21600, Math.max(10, lockSec)));
    }
    return count;
  } catch (e) {
    return 0;
  }
}

function clearRateLimit_(key) {
  try {
    const cache = CacheService.getScriptCache();
    cache.remove('rl_cnt_' + key);
    cache.remove('rl_lock_' + key);
  } catch (e) {}
}

// 4. Sentralisasi Sanitasi Anti Formula / CSV Injection (CWE-1236)
function sanitizeFormulaInput(val) {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('=') || trimmed.startsWith('+') || trimmed.startsWith('@') || (trimmed.startsWith('-') && !/^-?\d+(\.\d+)?$/.test(trimmed))) {
      return "'" + val;
    }
  }
  return val;
}

function sanitizeRowArray(row) {
  if (!Array.isArray(row)) return row;
  return row.map(cell => sanitizeFormulaInput(cell));
}

// 4B. Sentralisasi Validasi Upload File (Allowlist MIME, Magic Bytes, Ekstensi Aman, & Batas Ukuran)
function validateUploadedFile_(fileData, fileName, fileMimeType, opts) {
  const cfg = opts || {};
  const allowPdf = cfg.allowPdf !== false;
  const allowImages = Boolean(cfg.allowImages);
  const allowZip = Boolean(cfg.allowZip);
  const allowAudio = Boolean(cfg.allowAudio);
  const maxBytes = Number(cfg.maxBytes) > 0 ? Number(cfg.maxBytes) : (10 * 1024 * 1024);

  if (!fileData || typeof fileData !== 'string') {
    throw new Error('Data berkas unggahan tidak valid atau kosong.');
  }

  let cleanB64 = fileData.trim();
  let declaredDataUriMime = '';
  const dataUriMatch = cleanB64.match(/^data:([^;]+);base64,/i);
  if (dataUriMatch) {
    declaredDataUriMime = String(dataUriMatch[1] || '').toLowerCase().trim();
    cleanB64 = cleanB64.slice(dataUriMatch[0].length);
  }
  cleanB64 = cleanB64.replace(/\s+/g, '');

  if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    throw new Error('Format encoding Base64 berkas tidak valid.');
  }

  const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
  if (estimatedBytes > maxBytes + 64) {
    throw new Error('Ukuran berkas melebihi batas maksimum (' + Math.round(maxBytes / (1024 * 1024)) + ' MB).');
  }

  const bytes = Utilities.base64Decode(cleanB64);
  if (!bytes || bytes.length === 0) {
    throw new Error('Berkas kosong tidak dapat diunggah.');
  }
  if (bytes.length > maxBytes) {
    throw new Error('Ukuran berkas melebihi batas maksimum (' + Math.round(maxBytes / (1024 * 1024)) + ' MB).');
  }

  const u = (idx) => (idx < bytes.length ? (bytes[idx] & 0xFF) : -1);
  // Cek signature magic bytes terlebih dahulu
  let sig = null;
  if (bytes.length >= 5 && u(0) === 0x25 && u(1) === 0x50 && u(2) === 0x44 && u(3) === 0x46 && u(4) === 0x2D) {
    sig = { type: 'pdf', mime: 'application/pdf', ext: 'pdf' };
  } else if (bytes.length >= 8 && u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47 && u(4) === 0x0D && u(5) === 0x0A && u(6) === 0x1A && u(7) === 0x0A) {
    sig = { type: 'image', mime: 'image/png', ext: 'png' };
  } else if (bytes.length >= 3 && u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF) {
    sig = { type: 'image', mime: 'image/jpeg', ext: 'jpg' };
  } else if (bytes.length >= 4 && u(0) === 0x50 && u(1) === 0x4B && ((u(2) === 0x03 && u(3) === 0x04) || (u(2) === 0x05 && u(3) === 0x06) || (u(2) === 0x07 && u(3) === 0x08))) {
    sig = { type: 'zip', mime: 'application/zip', ext: 'zip' };
  } else if ((bytes.length >= 3 && u(0) === 0x49 && u(1) === 0x44 && u(2) === 0x33) ||
             (bytes.length >= 2 && u(0) === 0xFF && (u(1) === 0xFB || u(1) === 0xF3 || u(1) === 0xF2 || u(1) === 0xFA))) {
    sig = { type: 'audio', mime: 'audio/mpeg', ext: 'mp3' };
  } else if (bytes.length >= 8 && u(4) === 0x66 && u(5) === 0x74 && u(6) === 0x79 && u(7) === 0x70) {
    sig = { type: 'audio', mime: 'audio/mp4', ext: 'm4a' };
  } else if (bytes.length >= 12 && u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 &&
             u(8) === 0x57 && u(9) === 0x41 && u(10) === 0x56 && u(11) === 0x45) {
    sig = { type: 'audio', mime: 'audio/wav', ext: 'wav' };
  } else if (bytes.length >= 4 && u(0) === 0x4F && u(1) === 0x67 && u(2) === 0x67 && u(3) === 0x53) {
    sig = { type: 'audio', mime: 'audio/ogg', ext: 'ogg' };
  } else if (bytes.length >= 4 && u(0) === 0x1A && u(1) === 0x45 && u(2) === 0xDF && u(3) === 0xA3) {
    sig = { type: 'audio', mime: 'audio/webm', ext: 'webm' };
  }

  if (!sig) {
    throw new Error('Format isi berkas tidak dikenali atau ditolak demi keamanan.');
  }
  if (sig.type === 'pdf' && !allowPdf) {
    throw new Error('Berkas PDF tidak diizinkan untuk jenis unggahan ini.');
  }
  if (sig.type === 'image' && !allowImages) {
    throw new Error('Hanya berkas PDF yang diizinkan untuk modul ini.');
  }
  if (sig.type === 'zip' && !allowZip) {
    throw new Error('Berkas arsip ZIP tidak diizinkan untuk modul ini.');
  }
  if (sig.type === 'audio' && !allowAudio) {
    throw new Error('Berkas audio tidak diizinkan untuk jenis unggahan ini.');
  }

  // Tolak jika bagian awal payload meniru markup aktif (HTML/SVG/Script)
  let headStr = '';
  const headLen = Math.min(bytes.length, 256);
  for (let h = 0; h < headLen; h++) {
    const ch = bytes[h] & 0xFF;
    if (ch >= 32 && ch <= 126) headStr += String.fromCharCode(ch);
  }
  const headLower = headStr.trim().toLowerCase();
  if (headLower.startsWith('<!doctype') || headLower.startsWith('<html') || headLower.startsWith('<script') || headLower.startsWith('<svg')) {
    throw new Error('Konten berkas mengandung markup berbahaya dan ditolak.');
  }

  const rawExt = String(fileName || '').split('.').pop().toLowerCase().trim();
  const forbiddenExts = ['html', 'htm', 'svg', 'js', 'mjs', 'cjs', 'exe', 'bat', 'cmd', 'ps1', 'sh', 'php', 'jsp', 'asp', 'aspx'];
  if (rawExt && forbiddenExts.indexOf(rawExt) !== -1) {
    throw new Error('Ekstensi berkas .' + rawExt + ' dilarang oleh kebijakan keamanan.');
  }

  const mimeToCheck = String(fileMimeType || declaredDataUriMime || '').toLowerCase().trim();
  if (mimeToCheck) {
    const validMimesByType = {
      pdf: ['application/pdf'],
      image: ['image/png', 'image/jpeg', 'image/jpg'],
      zip: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
      audio: ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'video/webm', 'application/octet-stream']
    };
    const allowedMimes = validMimesByType[sig.type] || [];
    if (allowedMimes.indexOf(mimeToCheck) === -1) {
      throw new Error('Tipe MIME berkas (' + mimeToCheck + ') tidak cocok dengan konten berkas asli.');
    }
  }

  return {
    bytes: bytes,
    blobMimeType: sig.mime,
    ext: sig.ext,
    size: bytes.length
  };
}

function generateSecureTempPass_() {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + new Date().getTime() + ':' + Math.random();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
  let token = '';
  for (let i = 0; i < 8; i++) {
    const b = (digest[i] & 0xFF);
    token += charset.charAt(b % charset.length);
  }
  return 'TR-' + token;
}

function verifyAndConsumePendingReset_(ss, userSheet, rowNum, cleanNip, inputPass) {
  if (!cleanNip || !inputPass) return false;
  const passStr = String(inputPass).trim();
  if (!passStr) return false;

  // 1. Cek kandidat reset sementara ber-TTL di CacheService (tidak menimpa password asli sebelum dipakai)
  try {
    const cache = CacheService.getScriptCache();
    const rawPending = cache.get('pending_reset_' + cleanNip);
    if (rawPending) {
      const parsed = JSON.parse(rawPending);
      if (parsed && parsed.hash && verifyPasswordHash_(parsed.hash, passStr)) {
        userSheet.getRange(rowNum, 6).setNumberFormat('@').setValue(parsed.hash);
        cache.remove('pending_reset_' + cleanNip);
        try {
          const logSheet = ss.getSheetByName('log_reset_pass');
          if (logSheet) {
            const lData = logSheet.getDataRange().getDisplayValues();
            for (let r = lData.length - 1; r >= 1; r--) {
              if (normalizeNipKey_(decryptField_(lData[r][2])) === cleanNip) {
                logSheet.deleteRow(r + 1);
              }
            }
          }
        } catch (eClean) {}
        return true;
      }
    }
  } catch (eCache) {}

  // 2. Plan B Fallback: Antrean manual Admin di log_reset_pass (maksimal berlaku 30 menit)
  try {
    const logSheet = ss.getSheetByName('log_reset_pass');
    if (logSheet && logSheet.getLastRow() > 1) {
      const lData = logSheet.getDataRange().getDisplayValues();
      const nowMs = new Date().getTime();
      const maxAgeMs = 30 * 60 * 1000;
      for (let r = lData.length - 1; r >= 1; r--) {
        if (normalizeNipKey_(decryptField_(lData[r][2])) === cleanNip) {
          const rawTs = String(lData[r][1] || '').trim();
          let tsMs = NaN;
          const mIndoTs = rawTs.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
          if (mIndoTs) {
            tsMs = new Date(Number(mIndoTs[3]), Number(mIndoTs[2]) - 1, Number(mIndoTs[1]), Number(mIndoTs[4] || 0), Number(mIndoTs[5] || 0), Number(mIndoTs[6] || 0)).getTime();
          } else {
            const parsedDt = new Date(rawTs);
            tsMs = parsedDt.getTime();
          }
          if (isNaN(tsMs) || (nowMs - tsMs) > maxAgeMs) {
            continue; // Kedaluwarsa (>30 menit) atau timestamp tidak valid -> fail-closed
          }
          const candidateTemp = String(decryptField_(lData[r][5]) || '').trim();
          if (candidateTemp && !candidateTemp.startsWith('SHA256$') && !candidateTemp.startsWith('PBKDF2$') && constantTimeEquals_(candidateTemp, passStr)) {
            const promotedHash = hashPassword_(passStr);
            userSheet.getRange(rowNum, 6).setNumberFormat('@').setValue(promotedHash);
            logSheet.deleteRow(r + 1);
            if (typeof bumpDataVersion === 'function') bumpDataVersion();
            return true;
          }
        }
      }
    }
  } catch (ePlanB) {}

  return false;
}

// 5. Sentralisasi Hashing Kriptografis Iterated PBKDF2-HMAC-SHA256 (128-bit salt) & Enkripsi PII Vault ENC$v2$
var PBKDF2_DEFAULT_ITERATIONS_ = 2000;

function legacySha256Hash_(plainPassword, salt) {
  const rawBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ":" + plainPassword,
    Utilities.Charset.UTF_8
  );
  return "SHA256$" + salt + "$" + bytesToHex_(rawBytes);
}

function pbkdf2HmacSha256Hex_(plainPassword, salt, iterations) {
  const iter = Math.max(1000, Math.min(10000, Number(iterations) || PBKDF2_DEFAULT_ITERATIONS_));
  let uBytes = Utilities.computeHmacSha256Signature(salt + ":00000001", String(plainPassword), Utilities.Charset.UTF_8);
  const dk = uBytes.slice(0, 32).map(b => (b < 0 ? b + 256 : b));
  for (let i = 1; i < iter; i++) {
    uBytes = Utilities.computeHmacSha256Signature(bytesToHex_(uBytes), String(plainPassword), Utilities.Charset.UTF_8);
    for (let j = 0; j < 32; j++) {
      const ub = uBytes[j] < 0 ? uBytes[j] + 256 : uBytes[j];
      dk[j] = (dk[j] ^ ub) & 0xFF;
    }
  }
  const signedDk = dk.map(b => (b > 127 ? b - 256 : b));
  return bytesToHex_(signedDk);
}

function hashPassword_(plainPassword, salt) {
  const cleanSalt = salt ? String(salt) : Utilities.getUuid().replace(/-/g, '');
  const hashHex = pbkdf2HmacSha256Hex_(plainPassword, cleanSalt, PBKDF2_DEFAULT_ITERATIONS_);
  return "PBKDF2$" + PBKDF2_DEFAULT_ITERATIONS_ + "$" + cleanSalt + "$" + hashHex;
}

function verifyPasswordHash_(storedValue, inputPassword) {
  if (!storedValue || !inputPassword) return false;
  const storedStr = String(storedValue).replace(/^'+/, '').trim();
  // 1. Format Iterated PBKDF2-HMAC-SHA256 (PBKDF2$<iter>$<salt>$<hex>)
  if (storedStr.startsWith("PBKDF2$")) {
    const parts = storedStr.split("$");
    if (parts.length === 4) {
      const iter = parseInt(parts[1], 10);
      const salt = parts[2];
      const expectedHex = parts[3];
      if (!isNaN(iter) && iter >= 1000 && salt && expectedHex) {
        const calcHex = pbkdf2HmacSha256Hex_(inputPassword, salt, iter);
        return constantTimeEquals_(calcHex.toLowerCase(), expectedHex.toLowerCase());
      }
    }
    return false;
  }
  // 2. Format Enkripsi Dua Arah Kolom (ENC$v2$... atau legacy ENC$...)
  if (isEncryptedField_(storedStr)) {
    return constantTimeEquals_(decryptField_(storedStr), String(inputPassword));
  }
  // 3. Format Hash Salted SHA-256 Legacy (SHA256$<salt>$<hex>)
  if (storedStr.startsWith("SHA256$")) {
    const parts = storedStr.split("$");
    if (parts.length === 3) {
      const salt = parts[1];
      const expectedHash = legacySha256Hash_(inputPassword, salt);
      return constantTimeEquals_(storedStr, expectedHash);
    }
  }
  // 4. Mode Transisi / Input Darurat Plaintext di Sheet
  return constantTimeEquals_(storedStr, String(inputPassword));
}

// 5B. Mesin Enkripsi Dua Arah Kolom Rahasia (NIP, Nomor WA, Password, Alamat Pegawai & Alamat Cuti)
var _cachedEncSecret_ = null;
var _encMemoryCache_ = {};
var _decMemoryCache_ = {};

function getEncryptionSecret_() {
  if (_cachedEncSecret_) return _cachedEncSecret_;
  try {
    const props = PropertiesService.getScriptProperties();
    let secret = props.getProperty('TRANSKEP_ENC_SECRET');
    if (!secret) {
      const rawSeed = Utilities.getUuid() + ":" + Utilities.getUuid() + ":TRANSKEP_PII_VAULT_2026";
      const seedBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawSeed, Utilities.Charset.UTF_8);
      secret = bytesToHex_(seedBytes);
      props.setProperty('TRANSKEP_ENC_SECRET', secret);
    }
    _cachedEncSecret_ = secret;
    return secret;
  } catch (e) {
    throw new Error('Gagal membaca/menginisialisasi TRANSKEP_ENC_SECRET dari ScriptProperties: ' + e.toString());
  }
}

function bytesToHex_(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    let b = bytes[i];
    if (b < 0) b += 256;
    let h = b.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return hex;
}

function hexToBytes_(hex) {
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    let b = parseInt(hex.substring(i, i + 2), 16);
    if (b > 127) b -= 256;
    bytes.push(b);
  }
  return bytes;
}

function isEncryptedField_(val) {
  if (val === null || val === undefined) return false;
  const s = String(val).replace(/^'+/, '').trim();
  if (!s.startsWith('ENC$')) return false;
  const parts = s.split('$');
  // ENC$v2$<nonceHex>$<cipherHex>$<macHex>
  if (parts.length === 5 && parts[1] === 'v2') {
    return parts[2].length >= 16 && parts[3].length > 0 && (parts[3].length % 2 === 0) && parts[4].length === 64;
  }
  // Legacy ENC$<tagHex>$<cipherHex>
  return parts.length === 3 && parts[1].length > 0 && parts[2].length > 0 && (parts[2].length % 2 === 0);
}

function deriveVaultSubkeys_(secret) {
  const encKey = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'ENC_KEY:' + secret, Utilities.Charset.UTF_8));
  const macKey = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'MAC_KEY:' + secret, Utilities.Charset.UTF_8));
  return { encKey: encKey, macKey: macKey };
}

function encryptField_(plainVal) {
  if (plainVal === null || plainVal === undefined) return '';
  const rawStr = String(plainVal);
  const str = rawStr.replace(/^'+/, '').trim();
  if (str === '' || str === '-') return rawStr;
  if (isEncryptedField_(str)) return str;

  const secret = getEncryptionSecret_();
  const keys = deriveVaultSubkeys_(secret);
  const nonceHex = Utilities.getUuid().replace(/-/g, '');

  const plainBytes = Utilities.newBlob(str, 'text/plain').getBytes();
  const cipherBytes = [];
  let blockIdx = 0;
  let keystream = [];

  for (let i = 0; i < plainBytes.length; i++) {
    if (i % 32 === 0) {
      keystream = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        keys.encKey + ':v2:' + nonceHex + ':' + blockIdx,
        Utilities.Charset.UTF_8
      );
      blockIdx++;
    }
    let pByte = plainBytes[i] < 0 ? plainBytes[i] + 256 : plainBytes[i];
    let kByte = keystream[i % 32] < 0 ? keystream[i % 32] + 256 : keystream[i % 32];
    let cByte = (pByte ^ kByte) & 0xFF;
    if (cByte > 127) cByte -= 256;
    cipherBytes.push(cByte);
  }

  const cipherHex = bytesToHex_(cipherBytes);
  const macHex = bytesToHex_(Utilities.computeHmacSha256Signature('v2:' + nonceHex + ':' + cipherHex, keys.macKey, Utilities.Charset.UTF_8));
  const result = 'ENC$v2$' + nonceHex + '$' + cipherHex + '$' + macHex;
  _decMemoryCache_[result] = str;
  return result;
}

function decryptField_(cipherVal) {
  if (cipherVal === null || cipherVal === undefined) return '';
  const rawStr = String(cipherVal);
  const clean = rawStr.replace(/^'+/, '').trim();
  if (!clean.startsWith('ENC$')) return rawStr.replace(/^'+/, '');
  if (_decMemoryCache_[clean]) return _decMemoryCache_[clean];

  const parts = clean.split('$');
  // 1. Format Terautentikasi ENC$v2$<nonceHex>$<cipherHex>$<macHex>
  if (parts.length === 5 && parts[1] === 'v2') {
    const nonceHex = parts[2];
    const cipherHex = parts[3];
    const macHex = parts[4];
    if (!nonceHex || !cipherHex || !macHex || cipherHex.length % 2 !== 0) return '';
    try {
      const secret = getEncryptionSecret_();
      const keys = deriveVaultSubkeys_(secret);
      const expectedMac = bytesToHex_(Utilities.computeHmacSha256Signature('v2:' + nonceHex + ':' + cipherHex, keys.macKey, Utilities.Charset.UTF_8));
      if (!constantTimeEquals_(macHex.toLowerCase(), expectedMac.toLowerCase())) {
        return ''; // MAC gagal -> ciphertext telah dimodifikasi (fail-closed)
      }
      const cipherBytes = hexToBytes_(cipherHex);
      const plainBytes = [];
      let blockIdx = 0;
      let keystream = [];
      for (let i = 0; i < cipherBytes.length; i++) {
        if (i % 32 === 0) {
          keystream = Utilities.computeDigest(
            Utilities.DigestAlgorithm.SHA_256,
            keys.encKey + ':v2:' + nonceHex + ':' + blockIdx,
            Utilities.Charset.UTF_8
          );
          blockIdx++;
        }
        let cByte = cipherBytes[i] < 0 ? cipherBytes[i] + 256 : cipherBytes[i];
        let kByte = keystream[i % 32] < 0 ? keystream[i % 32] + 256 : keystream[i % 32];
        let pByte = (cByte ^ kByte) & 0xFF;
        if (pByte > 127) pByte -= 256;
        plainBytes.push(pByte);
      }
      const plainText = Utilities.newBlob(plainBytes).getDataAsString('UTF-8');
      _decMemoryCache_[clean] = plainText;
      return plainText;
    } catch (eV2) {
      return '';
    }
  }

  // 2. Fallback Legacy ENC$<tagHex>$<cipherHex>
  if (parts.length !== 3) return rawStr;

  const tagHex = parts[1];
  const cipherHex = parts[2];
  if (!tagHex || !cipherHex || cipherHex.length % 2 !== 0) return rawStr;

  try {
    const secret = getEncryptionSecret_();
    const cipherBytes = hexToBytes_(cipherHex);
    const plainBytes = [];
    let blockIdx = 0;
    let keystream = [];

    for (let i = 0; i < cipherBytes.length; i++) {
      if (i % 32 === 0) {
        keystream = Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          secret + ":" + tagHex + ":" + blockIdx,
          Utilities.Charset.UTF_8
        );
        blockIdx++;
      }
      let cByte = cipherBytes[i] < 0 ? cipherBytes[i] + 256 : cipherBytes[i];
      let kByte = keystream[i % 32] < 0 ? keystream[i % 32] + 256 : keystream[i % 32];
      let pByte = (cByte ^ kByte) & 0xFF;
      if (pByte > 127) pByte -= 256;
      plainBytes.push(pByte);
    }

    const plainText = Utilities.newBlob(plainBytes).getDataAsString('UTF-8');
    _decMemoryCache_[clean] = plainText;
    return plainText;
  } catch (e) {
    return rawStr;
  }
}

function encryptPasswordField_(passVal) {
  if (passVal === null || passVal === undefined) return '';
  const clean = String(passVal).replace(/^'+/, '').trim();
  if (clean === '' || clean === '-') return '';
  if (clean.startsWith('PBKDF2$') || clean.startsWith('SHA256$') || isEncryptedField_(clean)) return clean;
  return hashPassword_(clean);
}

/**
 * Pembaca Terpusat Sheet `user_data` (Dekripsi Transparan + Smart Auto-Encrypt Self-Healing)
 * Jika ditemukan data lama atau ketikan darurat manual di Sheet yang belum berformat ENC$,
 * fungsi ini otomatis mengenkripsinya di Google Sheet sekaligus mengembalikan teks asli ke memori aplikasi.
 */
function readUserSheetDecrypted_(sheetUser) {
  if (!sheetUser) return [];
  const data = sheetUser.getDataRange().getDisplayValues();
  if (!data || data.length <= 1) return data || [];

  const uHeaders = data[0].map(h => String(h || '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findColIdx = (name, fallback) => {
    const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const idx = uHeaders.indexOf(clean);
    return idx !== -1 ? idx : fallback;
  };

  const colNip = findColIdx('NIP', 0);
  const colHp = findColIdx('No_HP', 4);
  const colPass = findColIdx('Password', 5);
  const colAlamat = findColIdx('Alamat', 15);

  let dirtyNip = false, dirtyHp = false, dirtyPass = false, dirtyAlamat = false;
  const encNipCol = [], encHpCol = [], encPassCol = [], encAlamatCol = [];
  const numRows = data.length - 1;

  for (let i = 1; i < data.length; i++) {
    // 1. Kolom NIP
    const rawNip = String(data[i][colNip] || '').replace(/^'+/, '').trim();
    if (rawNip !== '' && rawNip !== '-' && !isEncryptedField_(rawNip)) {
      dirtyNip = true;
      encNipCol.push([encryptField_(rawNip)]);
      data[i][colNip] = rawNip;
    } else {
      encNipCol.push([rawNip]);
      data[i][colNip] = decryptField_(rawNip);
    }

    // 2. Kolom Nomor WA (No_HP)
    const rawHp = String(data[i][colHp] || '').replace(/^'+/, '').trim();
    if (rawHp !== '' && rawHp !== '-' && !isEncryptedField_(rawHp)) {
      dirtyHp = true;
      encHpCol.push([encryptField_(rawHp)]);
      data[i][colHp] = rawHp;
    } else {
      encHpCol.push([rawHp]);
      data[i][colHp] = decryptField_(rawHp);
    }

    // 3. Kolom Password (ketik manual darurat -> langsung di-hash satu arah PBKDF2$; tidak pernah didekripsi ke memori)
    const rawPass = String(data[i][colPass] || '').replace(/^'+/, '').trim();
    if (rawPass !== '' && rawPass !== '-' && !isEncryptedField_(rawPass) && !rawPass.startsWith('PBKDF2$') && !rawPass.startsWith('SHA256$')) {
      dirtyPass = true;
      const hashedPass = hashPassword_(rawPass);
      encPassCol.push([hashedPass]);
      data[i][colPass] = hashedPass;
    } else {
      encPassCol.push([rawPass]);
      data[i][colPass] = rawPass;
    }

    // 4. Kolom Alamat Pegawai
    const rawAlamat = String(data[i][colAlamat] || '').replace(/^'+/, '').trim();
    if (rawAlamat !== '' && rawAlamat !== '-' && !isEncryptedField_(rawAlamat)) {
      dirtyAlamat = true;
      encAlamatCol.push([encryptField_(rawAlamat)]);
      data[i][colAlamat] = rawAlamat;
    } else {
      encAlamatCol.push([rawAlamat]);
      data[i][colAlamat] = decryptField_(rawAlamat);
    }
  }

  // Self-Healing Batch Write ke Google Sheets jika ada sel yang belum terenkripsi
  try {
    if (dirtyNip) sheetUser.getRange(2, colNip + 1, numRows, 1).setNumberFormat('@').setValues(encNipCol);
    if (dirtyHp) sheetUser.getRange(2, colHp + 1, numRows, 1).setNumberFormat('@').setValues(encHpCol);
    if (dirtyPass) sheetUser.getRange(2, colPass + 1, numRows, 1).setNumberFormat('@').setValues(encPassCol);
    if (dirtyAlamat) sheetUser.getRange(2, colAlamat + 1, numRows, 1).setNumberFormat('@').setValues(encAlamatCol);
    if (dirtyNip || dirtyHp || dirtyPass || dirtyAlamat) {
      bumpDataVersion();
    }
  } catch (errHeal) {
    Logger.log("Auto-Encrypt user_data warning: " + errHeal.toString());
  }

  return data;
}

/**
 * Pembaca Terpusat Sheet `cuti_log` (Dekripsi Transparan + Smart Auto-Encrypt Self-Healing)
 * Mengenkripsi NIP Pemohon (Kolom C), Atasan_NIP (Kolom J), Pejabat_NIP (Kolom K), dan Alamat Cuti (Kolom P).
 */
function readCutiSheetDecrypted_(sheetCuti) {
  if (!sheetCuti) return [];
  const data = sheetCuti.getDataRange().getDisplayValues();
  if (!data || data.length <= 1) return data || [];

  const colNip = 2;
  const colAtasan = 9;
  const colPejabat = 10;
  const colAlamat = 15;

  let dirtyNip = false, dirtyAtasan = false, dirtyPejabat = false, dirtyAlamat = false;
  const encNipCol = [], encAtasanCol = [], encPejabatCol = [], encAlamatCol = [];
  const numRows = data.length - 1;

  for (let i = 1; i < data.length; i++) {
    // 1. NIP Pemohon Cuti
    const rawNip = String(data[i][colNip] || '').replace(/^'+/, '').trim();
    if (rawNip !== '' && rawNip !== '-' && !isEncryptedField_(rawNip)) {
      dirtyNip = true;
      encNipCol.push([encryptField_(rawNip)]);
      data[i][colNip] = rawNip;
    } else {
      encNipCol.push([rawNip]);
      data[i][colNip] = decryptField_(rawNip);
    }

    // 2. NIP Atasan Langsung
    const rawAtasan = String(data[i][colAtasan] || '').replace(/^'+/, '').trim();
    if (rawAtasan !== '' && rawAtasan !== '-' && !isEncryptedField_(rawAtasan)) {
      dirtyAtasan = true;
      encAtasanCol.push([encryptField_(rawAtasan)]);
      data[i][colAtasan] = rawAtasan;
    } else {
      encAtasanCol.push([rawAtasan]);
      data[i][colAtasan] = decryptField_(rawAtasan);
    }

    // 3. NIP Pejabat Berwenang
    const rawPejabat = String(data[i][colPejabat] || '').replace(/^'+/, '').trim();
    if (rawPejabat !== '' && rawPejabat !== '-' && !isEncryptedField_(rawPejabat)) {
      dirtyPejabat = true;
      encPejabatCol.push([encryptField_(rawPejabat)]);
      data[i][colPejabat] = rawPejabat;
    } else {
      encPejabatCol.push([rawPejabat]);
      data[i][colPejabat] = decryptField_(rawPejabat);
    }

    // 4. Alamat Selama Cuti
    const rawAlamat = String(data[i][colAlamat] || '').replace(/^'+/, '').trim();
    if (rawAlamat !== '' && rawAlamat !== '-' && !isEncryptedField_(rawAlamat)) {
      dirtyAlamat = true;
      encAlamatCol.push([encryptField_(rawAlamat)]);
      data[i][colAlamat] = rawAlamat;
    } else {
      encAlamatCol.push([rawAlamat]);
      data[i][colAlamat] = decryptField_(rawAlamat);
    }
  }

  // Self-Healing Batch Write ke Google Sheets jika ada sel yang belum terenkripsi
  try {
    if (dirtyNip) sheetCuti.getRange(2, colNip + 1, numRows, 1).setNumberFormat('@').setValues(encNipCol);
    if (dirtyAtasan) sheetCuti.getRange(2, colAtasan + 1, numRows, 1).setNumberFormat('@').setValues(encAtasanCol);
    if (dirtyPejabat) sheetCuti.getRange(2, colPejabat + 1, numRows, 1).setNumberFormat('@').setValues(encPejabatCol);
    if (dirtyAlamat) sheetCuti.getRange(2, colAlamat + 1, numRows, 1).setNumberFormat('@').setValues(encAlamatCol);
    if (dirtyNip || dirtyAtasan || dirtyPejabat || dirtyAlamat) {
      bumpDataVersion();
    }
  } catch (errHeal) {
    Logger.log("Auto-Encrypt cuti_log warning: " + errHeal.toString());
  }

  return data;
}

/**
 * Trigger & Migrasi Otomatis Enkripsi Seluruh Sheet PII (`user_data`, `cuti_log`, `log_reset_pass`)
 * Dapat dipanggil via API, saat pembukaan aplikasi, atau melalui Simple Trigger `onOpen`/`onEdit` di Google Sheets.
 */
function ensureAllPiiSheetsEncrypted_() {
  try {
    const ss = getDB();
    ensureAnnualCutiRollover_(ss);
    const sheetUser = ss.getSheetByName('user_data');
    const sheetCuti = ss.getSheetByName('cuti_log');
    const sheetReset = ss.getSheetByName('log_reset_pass');

    const uRows = sheetUser ? readUserSheetDecrypted_(sheetUser).length - 1 : 0;
    const cRows = sheetCuti ? readCutiSheetDecrypted_(sheetCuti).length - 1 : 0;

    if (sheetReset) {
      const rData = sheetReset.getDataRange().getDisplayValues();
      if (rData && rData.length > 1) {
        let dirtyR = false;
        for (let i = 1; i < rData.length; i++) {
          const rNip = String(rData[i][2] || '').replace(/^'+/, '').trim();
          const rWa = String(rData[i][4] || '').replace(/^'+/, '').trim();
          const rPass = String(rData[i][5] || '').replace(/^'+/, '').trim();
          if (rNip && !isEncryptedField_(rNip)) {
            sheetReset.getRange(i + 1, 3).setNumberFormat('@').setValue(encryptField_(rNip));
            dirtyR = true;
          }
          if (rWa && !isEncryptedField_(rWa)) {
            sheetReset.getRange(i + 1, 5).setNumberFormat('@').setValue(encryptField_(rWa));
            dirtyR = true;
          }
          if (rPass && !isEncryptedField_(rPass) && !rPass.startsWith('PBKDF2$') && !rPass.startsWith('SHA256$')) {
            sheetReset.getRange(i + 1, 6).setNumberFormat('@').setValue(encryptField_(rPass));
            dirtyR = true;
          }
        }
        if (dirtyR) bumpDataVersion();
      }
    }

    SpreadsheetApp.flush();
    return { status: 'encrypted', userRows: Math.max(0, uRows), cutiRows: Math.max(0, cRows) };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function onOpen(e) {
  try {
    ensureAllPiiSheetsEncrypted_();
  } catch (err) {}
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (!sheet) return;
    const name = sheet.getName();
    if (name === 'user_data') {
      readUserSheetDecrypted_(sheet);
    } else if (name === 'cuti_log') {
      readCutiSheetDecrypted_(sheet);
    }
    bumpDataVersion();
  } catch (err) {}
}

// =========================================================================
// 5C. MESIN KALENDER HARI KERJA SKB 3 MENTERI (2026 & 2027) & ROLLOVER CUTI
// Sesuai SE Sekretaris Mahkamah Agung RI No. 13 Tahun 2019 & SKB 1205/3/2 Tahun 2026
// =========================================================================
var TRANSKEP_HOLIDAYS_MAP_ = {
  // --- HARI LIBUR NASIONAL & CUTI BERSAMA TAHUN 2026 ---
  '2026-01-01': 'Tahun Baru 2026 Masehi',
  '2026-01-16': 'Isra Mikraj Nabi Muhammad S.A.W.',
  '2026-02-16': 'Cuti Bersama Tahun Baru Imlek 2577 Kongzili',
  '2026-02-17': 'Tahun Baru Imlek 2577 Kongzili',
  '2026-03-18': 'Cuti Bersama Hari Suci Nyepi',
  '2026-03-19': 'Hari Suci Nyepi (Tahun Baru Saka 1948)',
  '2026-03-20': 'Cuti Bersama Idul Fitri 1447 H',
  '2026-03-21': 'Idul Fitri 1447 Hijriah',
  '2026-03-22': 'Idul Fitri 1447 Hijriah',
  '2026-03-23': 'Cuti Bersama Idul Fitri 1447 H',
  '2026-03-24': 'Cuti Bersama Idul Fitri 1447 H',
  '2026-04-03': 'Wafat Yesus Kristus',
  '2026-04-05': 'Kebangkitan Yesus Kristus (Paskah)',
  '2026-05-01': 'Hari Buruh Internasional',
  '2026-05-14': 'Kenaikan Yesus Kristus',
  '2026-05-15': 'Cuti Bersama Kenaikan Yesus Kristus',
  '2026-05-27': 'Idul Adha 1447 Hijriah',
  '2026-05-28': 'Cuti Bersama Idul Adha 1447 H',
  '2026-05-31': 'Hari Raya Waisak 2570 BE',
  '2026-06-01': 'Hari Lahir Pancasila',
  '2026-06-16': 'Tahun Baru Islam 1448 Hijriah',
  '2026-08-17': 'Proklamasi Kemerdekaan RI',
  '2026-08-25': 'Maulid Nabi Muhammad S.A.W.',
  '2026-12-24': 'Cuti Bersama Kelahiran Yesus Kristus',
  '2026-12-25': 'Kelahiran Yesus Kristus',

  // --- HARI LIBUR NASIONAL & CUTI BERSAMA TAHUN 2027 (SKB Nomor 1205/3/2 Tahun 2026) ---
  '2027-01-01': 'Tahun Baru 2027 Masehi',
  '2027-01-05': 'Isra Mikraj Nabi Muhammad S.A.W. 1448 H',
  '2027-02-05': 'Cuti Bersama Tahun Baru Imlek 2578 Kongzili',
  '2027-02-06': 'Tahun Baru Imlek 2578 Kongzili',
  '2027-03-08': 'Hari Suci Nyepi (Tahun Baru Saka 1949)',
  '2027-03-09': 'Cuti Bersama Idul Fitri 1448 H',
  '2027-03-10': 'Idul Fitri 1448 Hijriah',
  '2027-03-11': 'Idul Fitri 1448 Hijriah',
  '2027-03-12': 'Cuti Bersama Idul Fitri 1448 H',
  '2027-03-15': 'Cuti Bersama Idul Fitri 1448 H',
  '2027-03-25': 'Cuti Bersama Wafat Yesus Kristus',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Kebangkitan Yesus Kristus (Paskah)',
  '2027-05-01': 'Hari Buruh Internasional',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-17': 'Idul Adha 1448 Hijriah',
  '2027-05-18': 'Cuti Bersama Idul Adha 1448 H',
  '2027-05-19': 'Cuti Bersama Hari Raya Waisak 2571 BE',
  '2027-05-20': 'Hari Raya Waisak 2571 BE',
  '2027-06-01': 'Hari Lahir Pancasila',
  '2027-06-06': '1 Muharam Tahun Baru Islam 1449 H',
  '2027-08-15': 'Maulid Nabi Muhammad S.A.W.',
  '2027-08-17': 'Proklamasi Kemerdekaan RI',
  '2027-12-24': 'Cuti Bersama Kelahiran Yesus Kristus',
  '2027-12-25': 'Kelahiran Yesus Kristus',
  '2027-12-26': 'Isra Mikraj Nabi Muhammad S.A.W. 1449 H'
};

function getActiveYearWIB_() {
  try {
    return parseInt(Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy'), 10);
  } catch (e) {
    return new Date().getFullYear();
  }
}

function parseYmdSafe_(dateStr) {
  if (!dateStr) return null;
  const norm = normalizeDateDB(String(dateStr).trim());
  const parts = norm.split('-');
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m - 1, d, 12, 0, 0);
    }
  }
  const fallback = new Date(dateStr);
  if (isNaN(fallback.getTime())) return null;
  return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate(), 12, 0, 0);
}

function hitungHariKerjaCuti_(tglMulaiStr, tglSelesaiStr) {
  const d1 = parseYmdSafe_(tglMulaiStr);
  const d2 = parseYmdSafe_(tglSelesaiStr);
  if (!d1 || !d2 || d2 < d1) {
    return { durasi: 0, holidayCount: 0, weekendCount: 0, skippedHolidays: [] };
  }

  let durasi = 0;
  let holidayCount = 0;
  let weekendCount = 0;
  const skippedHolidays = [];

  for (let d = new Date(d1.getTime()); d <= d2; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay();
    if (dow === 0 || dow === 6) {
      weekendCount++;
      continue;
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const ymd = y + '-' + m + '-' + day;

    if (TRANSKEP_HOLIDAYS_MAP_[ymd]) {
      holidayCount++;
      skippedHolidays.push({ date: ymd, name: TRANSKEP_HOLIDAYS_MAP_[ymd] });
    } else {
      durasi++;
    }
  }

  return {
    durasi: durasi,
    holidayCount: holidayCount,
    weekendCount: weekendCount,
    skippedHolidays: skippedHolidays
  };
}

var _cachedRolloverCheckedYear_ = 0;

/**
 * Mesin Auto-Rollover Saldo Cuti Tahunan 3 Tahun (N-2, N-1, N) Tepat Tengah Malam 1 Januari 00:00 WIB
 * Patuh penuh pada SE Sekretaris Mahkamah Agung RI No. 13 Tahun 2019 (Huruf F angka 1.d s.d. 1.h)
 */
function ensureAnnualCutiRollover_(ss) {
  const currentYear = getActiveYearWIB_();
  if (_cachedRolloverCheckedYear_ === currentYear) return currentYear;

  try {
    const props = PropertiesService.getScriptProperties();
    let lastRolloverYear = parseInt(props.getProperty('LAST_CUTI_ROLLOVER_YEAR') || '0', 10);

    if (!ss) ss = getDB();
    const sheetUser = ss.getSheetByName('user_data');
    if (!sheetUser || sheetUser.getLastRow() <= 1) {
      _cachedRolloverCheckedYear_ = currentYear;
      return currentYear;
    }

    // Jika properti belum pernah diinisialisasi, deteksi tahun aktif dari header Kolom I (indeks 9)
    if (!lastRolloverYear || isNaN(lastRolloverYear)) {
      const col9Header = String(sheetUser.getRange(1, 9).getDisplayValue() || '').trim();
      const matchYear = col9Header.match(/(\d{4})/);
      const detectedHeaderYear = matchYear ? parseInt(matchYear[1], 10) : 2026;
      lastRolloverYear = detectedHeaderYear;
      props.setProperty('LAST_CUTI_ROLLOVER_YEAR', String(lastRolloverYear));
    }

    if (lastRolloverYear >= currentYear) {
      _cachedRolloverCheckedYear_ = currentYear;
      return currentYear;
    }

    // Kunci eksekusi agar tidak terjadi race condition saat pergantian tahun baru tengah malam
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return currentYear;

    try {
      lastRolloverYear = parseInt(props.getProperty('LAST_CUTI_ROLLOVER_YEAR') || String(lastRolloverYear), 10);
      if (lastRolloverYear >= currentYear) {
        _cachedRolloverCheckedYear_ = currentYear;
        return currentYear;
      }

      const sheetCuti = ss.getSheetByName('cuti_log');
      const cData = sheetCuti ? readCutiSheetDecrypted_(sheetCuti) : [];

      let yearCursor = lastRolloverYear;
      while (yearCursor < currentYear) {
        const nextYear = yearCursor + 1; // Contoh: 2026 -> 2027
        const prevN1Year = yearCursor - 1; // Contoh: 2025

        // Petakan pemakaian Cuti Tahunan aktif/disetujui per tahun (prevN1Year & yearCursor)
        const usedPrevN1Map = {};
        const usedCurrMap = {};
        for (let c = 1; c < cData.length; c++) {
          const jenis = String(cData[c][3] || '').trim();
          const status = String(cData[c][7] || '').trim();
          if (jenis === 'Tahunan' && status !== 'Ditolak' && status !== 'DIBATALKAN') {
            const cNip = String(cData[c][2] || '').replace(/['"\s]/g, '');
            const dMulai = parseYmdSafe_(cData[c][4]);
            const yMulai = dMulai ? dMulai.getFullYear() : 0;
            if (cNip) {
              if (yMulai === prevN1Year) usedPrevN1Map[cNip] = true;
              if (yMulai === yearCursor) usedCurrMap[cNip] = true;
            }
          }
        }

        // Cek snapshot NIP yang utuh 12 hari pada prevN1Year (jika pernah disimpan saat rollover tahun sebelumnya)
        let prevN1UtuhSet = null;
        const rawPrevUtuh = props.getProperty('CUTI_UTUH_NIPS_' + prevN1Year);
        if (rawPrevUtuh) {
          try {
            const arr = JSON.parse(rawPrevUtuh);
            if (Array.isArray(arr)) {
              prevN1UtuhSet = {};
              for (let k = 0; k < arr.length; k++) prevN1UtuhSet[String(arr[k])] = true;
            }
          } catch (eJson) {}
        }

        const uData = readUserSheetDecrypted_(sheetUser);
        const numRows = uData.length - 1;
        const newQuotas = [];
        const currYearUtuhList = [];

        for (let i = 1; i < uData.length; i++) {
          const empNip = String(uData[i][0] || '').replace(/['"\s]/g, '');
          const oldN1 = Math.max(0, Number(uData[i][7]) || 0); // Contoh: saldo 2025
          const oldN  = Math.max(0, Number(uData[i][8]) || 0); // Contoh: saldo 2026

          const wasCurrUtuh = (oldN >= 12) && !usedCurrMap[empNip];
          if (wasCurrUtuh && empNip) {
            currYearUtuhList.push(empNip);
          }

          const wasPrevN1Utuh = prevN1UtuhSet
            ? (!!prevN1UtuhSet[empNip] && (oldN1 === 6 || oldN1 >= 12) && !usedPrevN1Map[empNip])
            : ((oldN1 === 6 || oldN1 >= 12) && !usedPrevN1Map[empNip]);

          // 1. Saldo N-2 baru (2025): Hanya bernilai 6 jika TIDAK DIGUNAKAN SAMA SEKALI selama 2 tahun berturut-turut (SE SEKMA F.1.e & F.1.f)
          const isUtuhDuaTahun = wasCurrUtuh && wasPrevN1Utuh;
          const newN2 = isUtuhDuaTahun ? 6 : 0;

          // 2. Saldo N-1 baru (2026): Jika 7..12 -> 6, jika 6 -> 6, jika 1..5 -> sesuai sisanya (SE SEKMA F.1.g)
          const newN1 = oldN > 6 ? 6 : oldN;

          // 3. Saldo N baru (2027): Otomatis diisi 12 hari
          const newN = 12;

          newQuotas.push([newN2, newN1, newN]);
        }

        if (numRows > 0) {
          sheetUser.getRange(2, 7, numRows, 3).setValues(newQuotas);
        }

        try {
          props.setProperty('CUTI_UTUH_NIPS_' + yearCursor, JSON.stringify(currYearUtuhList));
        } catch (eProp) {}

        // Perbarui judul kolom G, H, I di Google Sheet
        sheetUser.getRange(1, 7, 1, 3).setValues([[
          'Sisa_Tahunan_' + (nextYear - 2),
          'Sisa_Tahunan_' + (nextYear - 1),
          'Sisa_Tahunan_' + nextYear
        ]]);

        yearCursor = nextYear;
        props.setProperty('LAST_CUTI_ROLLOVER_YEAR', String(yearCursor));
      }

      bumpDataVersion();
      _cachedRolloverCheckedYear_ = currentYear;
    } finally {
      lock.releaseLock();
    }
  } catch (errRoll) {
    Logger.log("Auto-Rollover Cuti Tahunan warning: " + errRoll.toString());
  }

  return currentYear;
}

/**
 * Mesin Pemotongan Saldo Cuti Terpusat (SE SEKMA No. 13 Tahun 2019)
 * - Cuti Tahunan dengan N-2 > 0: Jika durasi <= (N-1 + N) maka N-2 otomatis hangus jadi 0 & potong mulai dari N-1.
 *   Jika durasi > (N-1 + N) [misal 19..24 hari], maka N-2 ikut dipakai penuh lalu N-1 lalu N.
 * - Cuti Besar: Selain memotong kuota Cuti Besar, otomatis mengenolkan Cuti Tahunan tahun berjalan (N = 0).
 */
function potongSaldoCutiServer_(sheetUser, rowIndex, jenis, durasi, activeYear) {
  const yr = activeYear || getActiveYearWIB_();
  const historyJson = {
    y24: 0,
    y25: 0,
    y26: 0,
    hangus_n2: 0,
    hangus_n_besar: 0,
    year_n: yr,
    dur: durasi
  };

  const rowVals = sheetUser.getRange(rowIndex, 7, 1, 7).getValues()[0]; // Kolom 7..13 (indeks 0..6)
  let sN2 = Math.max(0, Number(rowVals[0]) || 0);
  let sN1 = Math.max(0, Number(rowVals[1]) || 0);
  let sN  = Math.max(0, Number(rowVals[2]) || 0);
  historyJson.snap_awal = [sN2, sN1, sN];
  historyJson.snap_akhir = [sN2, sN1, sN];

  if (jenis === 'Dinas Luar') return historyJson;
  if (durasi <= 0) {
    throw new Error("Rentang tanggal yang dipilih seluruhnya merupakan akhir pekan atau Hari Libur Nasional / Cuti Bersama (0 hari kerja efektif).");
  }
  if (jenis === 'CLTN') return historyJson;

  if (jenis === 'Tahunan') {
    const totalTersedia = sN2 + sN1 + sN;
    if (totalTersedia < durasi) {
      throw new Error("Saldo cuti tahunan tidak mencukupi (Tersedia: " + totalTersedia + " hari, Pengajuan: " + durasi + " hari).");
    }

    const batasTanpaN2 = sN1 + sN; // Standar 6 + 12 = 18 hari
    let sisaPotong = durasi;

    if (sN2 > 0 && durasi <= batasTanpaN2) {
      // Pengajuan 1..18 hari: N-2 otomatis hangus menjadi 0, pemotongan dimulai dari N-1 lalu N
      historyJson.hangus_n2 = sN2;
      sheetUser.getRange(rowIndex, 7).setValue(0);

      if (sN1 >= sisaPotong) {
        historyJson.y25 = sisaPotong;
        sheetUser.getRange(rowIndex, 8).setValue(sN1 - sisaPotong);
        sisaPotong = 0;
      } else {
        historyJson.y25 = sN1;
        sisaPotong -= sN1;
        sheetUser.getRange(rowIndex, 8).setValue(0);
      }

      if (sisaPotong > 0) {
        historyJson.y26 = sisaPotong;
        sheetUser.getRange(rowIndex, 9).setValue(sN - sisaPotong);
      }
    } else {
      // Pengajuan 19..24 hari (atau N-2 memang 0): Potong urut N-2 -> N-1 -> N
      if (sN2 >= sisaPotong) {
        historyJson.y24 = sisaPotong;
        sheetUser.getRange(rowIndex, 7).setValue(sN2 - sisaPotong);
        sisaPotong = 0;
      } else {
        historyJson.y24 = sN2;
        sisaPotong -= sN2;
        sheetUser.getRange(rowIndex, 7).setValue(0);
      }

      if (sisaPotong > 0) {
        if (sN1 >= sisaPotong) {
          historyJson.y25 = sisaPotong;
          sheetUser.getRange(rowIndex, 8).setValue(sN1 - sisaPotong);
          sisaPotong = 0;
        } else {
          historyJson.y25 = sN1;
          sisaPotong -= sN1;
          sheetUser.getRange(rowIndex, 8).setValue(0);
        }
      }

      if (sisaPotong > 0) {
        if (sN >= sisaPotong) {
          historyJson.y26 = sisaPotong;
          sheetUser.getRange(rowIndex, 9).setValue(sN - sisaPotong);
          sisaPotong = 0;
        } else {
          throw new Error("Saldo cuti tahunan tidak mencukupi.");
        }
      }
    }
  } else {
    const mapCol = { 'Sakit': 10, 'Alasan Penting': 11, 'Penting': 11, 'Besar': 12, 'Melahirkan': 13 };
    const col = mapCol[jenis];
    if (col) {
      const sCuti = Math.max(0, Number(sheetUser.getRange(rowIndex, col).getValue()) || 0);
      if (sCuti < durasi) {
        throw new Error("Saldo cuti " + jenis + " Anda tidak mencukupi.");
      }
      sheetUser.getRange(rowIndex, col).setValue(sCuti - durasi);

      // SE SEKMA Hal. 10 angka 2.a.4: Mengambil Cuti Besar otomatis mengenolkan Cuti Tahunan tahun berjalan (N = 0)
      if (jenis === 'Besar' && sN > 0) {
        historyJson.hangus_n_besar = sN;
        sheetUser.getRange(rowIndex, 9).setValue(0);
      }
    }
  }

  historyJson.snap_akhir = [
    Math.max(0, sN2 - historyJson.y24 - historyJson.hangus_n2),
    Math.max(0, sN1 - historyJson.y25),
    Math.max(0, sN - historyJson.y26 - historyJson.hangus_n_besar)
  ];

  return historyJson;
}

/**
 * Mesin Pemulihan (Refund) Saldo Cuti Terpusat (Saat Ditolak / Diedit / Ditarik / Dibatalkan)
 * Mengembalikan potongan kuota sekaligus memulihkan N-2 yang sempat hangus atau N yang nol akibat Cuti Besar.
 */
function pulihkanSaldoCutiServer_(sheetUser, rowIndex, jenis, historyStr) {
  if (!sheetUser || rowIndex <= 1 || jenis === 'Dinas Luar') return;

  let h24 = 0, h25 = 0, h26 = 0, hangusN2 = 0, hangusNBesar = 0, hLain = 0, histYear = 0;
  if (historyStr) {
    try {
      const h = (typeof historyStr === 'string') ? JSON.parse(historyStr) : historyStr;
      h24 = Number(h.y24) || 0;
      h25 = Number(h.y25) || 0;
      h26 = Number(h.y26) || 0;
      hangusN2 = Number(h.hangus_n2) || 0;
      hangusNBesar = Number(h.hangus_n_besar) || 0;
      hLain = Number(h.dur) || 0;
      histYear = Number(h.year_n) || 0;
    } catch (e) {}
  }

  const currentYear = getActiveYearWIB_();
  const yearShift = (histYear > 0 && currentYear > histYear) ? (currentYear - histYear) : 0;

  if (jenis === 'Tahunan') {
    const c24 = Number(sheetUser.getRange(rowIndex, 7).getValue() || 0);
    const c25 = Number(sheetUser.getRange(rowIndex, 8).getValue() || 0);
    const c26 = Number(sheetUser.getRange(rowIndex, 9).getValue() || 0);

    if (yearShift === 0) {
      sheetUser.getRange(rowIndex, 7).setValue(c24 + h24 + hangusN2);
      sheetUser.getRange(rowIndex, 8).setValue(c25 + h25);
      sheetUser.getRange(rowIndex, 9).setValue(c26 + h26);
    } else if (yearShift === 1) {
      // Jika cuti akhir Desember tahun lalu ditolak/dibatalkan pada Januari tahun baru: pulihkan ke N-1 (maks 6)
      sheetUser.getRange(rowIndex, 8).setValue(Math.min(6, c25 + h26));
    }
  } else {
    const mapKolom = { 'Sakit': 10, 'Alasan Penting': 11, 'Penting': 11, 'Besar': 12, 'Melahirkan': 13, 'CLTN': 14 };
    const col = mapKolom[jenis];
    if (col) {
      const cVal = Number(sheetUser.getRange(rowIndex, col).getValue() || 0);
      sheetUser.getRange(rowIndex, col).setValue(cVal + hLain);
    }
    if (jenis === 'Besar' && hangusNBesar > 0 && yearShift === 0) {
      const c26 = Number(sheetUser.getRange(rowIndex, 9).getValue() || 0);
      sheetUser.getRange(rowIndex, 9).setValue(c26 + hangusNBesar);
    }
  }
}

// 6. Revokasi Sesi Server-Side (CWE-613)
function logoutSession(nip, clientToken) {
  try {
    let callerSess = null;
    if (clientToken) {
      callerSess = getVerifiedSession_(nip, clientToken);
      revokeSessionToken_(clientToken);
    }
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: (callerSess && callerSess.nip) || nip,
        actor_role: (callerSess && callerSess.role) || '',
        kategori: 'LOGIN',
        aksi: 'LOGOUT',
        target: normalizeNipKey_(nip),
        detail: 'Pengguna keluar dari sesi portal TRANSKEP.',
        severity: 'info'
      });
    }
    return { status: 'success' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// 7. Gateway Otomatisasi WhatsApp (n8n + WAHA Gateway) - TRANSKEP Enterprise Engine v3.0
function getGatewayConfig_() {
  const props = PropertiesService.getScriptProperties();
  const rawUrl = props.getProperty('N8N_WEBHOOK_URL') || props.getProperty('WAHA_BASE_URL') || '';

  let endpoint = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (endpoint && !endpoint.includes('/webhook') && !endpoint.includes('/api/')) {
    endpoint += '/webhook/transkep-gateway';
  }

  return {
    endpoint: endpoint,
    apiKey: String(props.getProperty('WAHA_API_KEY') || '').trim(),
    session: String(props.getProperty('WAHA_SESSION') || 'default').trim() || 'default'
  };
}

function getWahaConfig_() {
  return getGatewayConfig_();
}

function normalizePhone_(raw) {
  if (!raw) return '';
  let clean = String(raw).replace(/[^0-9]/g, '');
  if (clean.startsWith('0')) {
    clean = '62' + clean.substring(1);
  } else if (clean.startsWith('8')) {
    clean = '62' + clean;
  }
  return clean;
}

function sendWhatsAppMessage_(rawPhone, text, metaPayload) {
  try {
    if (!rawPhone) return { status: 'error', message: 'Nomor WhatsApp tidak boleh kosong.' };
    
    let phone = normalizePhone_(rawPhone);
    
    if (phone.length < 10) { // Minimal 10 digit (628...)
      return { status: 'error', message: 'Nomor WhatsApp tidak valid (minimal 10 digit).' };
    }
    
    const config = getGatewayConfig_();
    if (!config.endpoint) {
      return { status: 'error', message: 'Endpoint WA Gateway (N8N_WEBHOOK_URL) belum dikonfigurasi di Script Properties.' };
    }
    
    // Payload terpadu untuk n8n Gateway
    const payload = {
      jenis_pesan: (metaPayload && metaPayload.jenis_pesan) ? metaPayload.jenis_pesan : 'direct',
      nomor_wa: phone,
      pesan: String(text || '')
    };
    
    // Gabungkan meta data terstruktur tambahan jika ada
    if (metaPayload && typeof metaPayload === 'object') {
      for (let k in metaPayload) {
        payload[k] = metaPayload[k];
      }
    }
    
    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'X-Api-Key': config.apiKey
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };
    
    const response = UrlFetchApp.fetch(config.endpoint, options);
    const respCode = response.getResponseCode();
    const respText = response.getContentText();
    
    if (respCode >= 200 && respCode < 300) {
      return { status: 'success', data: respText };
    } else {
      Logger.log("n8n Gateway returned HTTP " + respCode + ": " + respText);
      return { status: 'error', code: respCode, message: respText };
    }
  } catch (err) {
    Logger.log("sendWhatsAppMessage_ exception: " + err.toString());
    return { status: 'error', message: err.toString() };
  }
}

/**
 * Mengirimkan notifikasi WhatsApp langsung (Direct Message Universal via n8n + WAHA)
 * khusus untuk Admin/Operator terotorisasi (modul SK, SOP, dll.).
 */
function sendDirectWaNotification(payload, actorNip, clientToken) {
  try {
    if (!cekOtorisasiAdminOrOperator(actorNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Pengiriman WA otomatis khusus Admin/Operator terotorisasi.' };
    }
    if (!payload || typeof payload !== 'object') {
      return { status: 'error', message: 'Payload pengiriman WA tidak valid.' };
    }

    const phone = normalizePhone_(payload.phone || payload.nomor_wa || '');
    const message = String(payload.message || payload.pesan || '').trim();
    if (!phone || phone.length < 10) {
      return { status: 'error', message: 'Nomor WhatsApp tujuan tidak valid (minimal 10 digit).' };
    }
    if (!message || message.length > 4000) {
      return { status: 'error', message: 'Isi pesan WhatsApp tidak valid (1–4000 karakter).' };
    }

    const rlKey = 'wa_direct_' + String(actorNip || '').trim();
    if (checkRateLimitBlocked_(rlKey, 30)) {
      return { status: 'error', message: 'Batas pengiriman WA sementara tercapai (maks 30 pesan/menit). Silakan coba lagi 1 menit lagi.' };
    }

    const res = sendWhatsAppMessage_(phone, message, {
      jenis_pesan: 'direct',
      kategori: String(payload.kategori || 'dokumen').trim(),
      target_nip: String(payload.target_nip || '').trim(),
      target_nama: String(payload.target_nama || '').trim()
    });

    if (res && res.status === 'success') {
      recordRateLimitHit_(rlKey, 30, 60, 60);
    }
    return res;
  } catch (err) {
    return { status: 'error', message: 'Gagal mengirim WA otomatis: ' + err.toString() };
  }
}

// ------------------------------------------
// 1. AUTENTIKASI & TARIK DATA (CORE)
// ------------------------------------------
function verifyLogin(nip, pass) {
  try {
    const cleanInputNip = normalizeNipKey_(nip);
    if (!cleanInputNip || !pass) {
      return { status: 'error', message: 'NIP atau Sandi tidak valid' };
    }

    const loginRlKey = 'login_' + cleanInputNip;
    if (checkRateLimitBlocked_(loginRlKey, 5)) {
      if (typeof logAuditEventServer_ === 'function') {
        logAuditEventServer_({
          actor_nip: cleanInputNip,
          kategori: 'KEAMANAN',
          aksi: 'LOGIN_TERKUNCI',
          target: cleanInputNip,
          detail: 'Percobaan login ditolak karena akun terkunci sementara (5x gagal).',
          severity: 'critical'
        });
      }
      return {
        status: 'error',
        message: 'Terlalu banyak percobaan login gagal. Akun dikunci sementara selama 10 menit demi keamanan.'
      };
    }

    // Memanggil koneksi database terpusat & cek pergantian tahun otomatis
    const ss = getDB();
    const activeYear = ensureAnnualCutiRollover_(ss);
    const cutiYears = [activeYear - 2, activeYear - 1, activeYear];
    
    const sheet = ss.getSheetByName('user_data');
    const data = readUserSheetDecrypted_(sheet);
    for (let i = 1; i < data.length; i++) {
      if (normalizeNipKey_(data[i][0]) === cleanInputNip) {
        const storedPass = String(data[i][5] || '');
        const isPrimaryMatch = verifyPasswordHash_(storedPass, pass);
        let isPendingResetMatch = false;
        if (!isPrimaryMatch) {
          isPendingResetMatch = verifyAndConsumePendingReset_(ss, sheet, i + 1, cleanInputNip, pass);
        }
        if (isPrimaryMatch || isPendingResetMatch) {
          clearRateLimit_(loginRlKey);
          // Auto-Upgrade ke Iterated PBKDF2-HMAC-SHA256 jika sandi masih format lama (SHA256$ / ENC$ / plaintext)
          if (isPrimaryMatch && !storedPass.startsWith("PBKDF2$")) {
            try {
              sheet.getRange(i + 1, 6).setNumberFormat('@').setValue(hashPassword_(pass));
            } catch (eUp) {}
          }
          if (isPendingResetMatch) {
            try {
              CacheService.getScriptCache().put("force_reset_" + cleanInputNip, "1", SESSION_CACHE_TTL_SEC_);
            } catch (eFr) {}
          }

          const user = {
            nip: data[i][0], nama: data[i][1], jabatan: data[i][2], role: data[i][3],
            no_hp: data[i][4], s_tahunan_2024: data[i][6], s_tahunan_2025: data[i][7],
            s_tahunan_2026: data[i][8], s_sakit: data[i][9], s_penting: data[i][10],
            s_besar: data[i][11], s_melahirkan: data[i][12], s_cltn: data[i][13],
            pangkat: data[i][14], alamat: data[i][15], cuti_years: cutiYears
          };

          const sess = signSessionToken_(user.nip, user.role);
          const cache = CacheService.getScriptCache();
          try {
            cache.put('sess_' + sess.jti, JSON.stringify({ nip: normalizeNipKey_(user.nip), role: String(user.role || '') }), SESSION_CACHE_TTL_SEC_);
          } catch (eSessCache) {}

          let cachedTemp = null;
          const cleanUserNip = normalizeNipKey_(user.nip);
          try {
            cachedTemp = cache.get("force_reset_" + cleanUserNip) || cache.get("force_reset_" + user.nip);
          } catch(e) {}

          const isTempPass = (typeof pass === 'string' && /^TR-[A-Z0-9]{6,12}$/.test(pass.trim())) || !!cachedTemp;
          if (typeof pass === 'string' && /^TR-[A-Z0-9]{6,12}$/.test(pass.trim())) {
            try {
              cache.put("force_reset_" + cleanUserNip, "1", SESSION_CACHE_TTL_SEC_);
            } catch(e) {}
          }
          const fbToken = (typeof mintFirebaseCustomToken_ === 'function') ? mintFirebaseCustomToken_(user.nip, user.role) : null;
          if (typeof logAuditEventServer_ === 'function') {
            logAuditEventServer_({
              actor_nip: cleanUserNip,
              actor_nama: String(user.nama || ''),
              actor_role: String(user.role || ''),
              kategori: 'LOGIN',
              aksi: 'LOGIN_BERHASIL',
              target: cleanUserNip,
              detail: isTempPass ? 'Berhasil masuk menggunakan kata sandi sementara.' : 'Berhasil masuk ke portal TRANSKEP.',
              severity: 'info'
            });
          }
          return { status: 'success', data: user, token: sess.token, must_change_password: isTempPass, firebase_custom_token: fbToken };
        }
      }
    }
    const failCnt = recordRateLimitHit_(loginRlKey, 5, 600, 600);
    if (typeof logAuditEventServer_ === 'function') {
      const isNowLocked = failCnt >= 5;
      logAuditEventServer_({
        actor_nip: cleanInputNip,
        kategori: 'KEAMANAN',
        aksi: isNowLocked ? 'LOGIN_TERKUNCI' : 'LOGIN_GAGAL',
        target: cleanInputNip,
        detail: isNowLocked
          ? 'Gagal login ke-5 berturut-turut; akun dikunci sementara 10 menit.'
          : ('Percobaan login gagal ke-' + failCnt + ' (NIP atau sandi salah).'),
        severity: isNowLocked ? 'critical' : 'warning'
      });
    }
    return { status: 'error', message: 'NIP atau Sandi tidak valid' };
  } catch (e) { return { status: 'error', message: e.toString() }; }
}

// ==========================================
// TAHAP 2: SERVER-SIDE CACHING & VERSIONING
// ==========================================

function getServerDataVersion_(ssOpt) {
  let v = null;
  try {
    v = PropertiesService.getScriptProperties().getProperty('TRANSKEP_DATA_VERSION');
  } catch(e) {}
  if (!v) {
    v = String(new Date().getTime());
    try {
      PropertiesService.getScriptProperties().setProperty('TRANSKEP_DATA_VERSION', v);
    } catch(e) {}
  }
  try {
    const ss = ssOpt || getDB();
    if (ss) {
      const shCuti = ss.getSheetByName('cuti_log');
      const shUser = ss.getSheetByName('user_data');
      const shIk = ss.getSheetByName('izin_keluar_log');
      const shIp = ss.getSheetByName('izin_pribadi_log');
      const shWfh = ss.getSheetByName('wfh_log');

      const cRow = shCuti ? shCuti.getLastRow() : 0;
      const cLastId = (shCuti && cRow > 1) ? String(shCuti.getRange(cRow, 1).getDisplayValue() || '').slice(-8) : '0';
      const uRow = shUser ? shUser.getLastRow() : 0;
      const ikRow = shIk ? shIk.getLastRow() : 0;
      const ipRow = shIp ? shIp.getLastRow() : 0;
      const wfhRow = shWfh ? shWfh.getLastRow() : 0;

      return v + '_' + cRow + '-' + cLastId + '_' + uRow + '_' + ikRow + '_' + ipRow + '_' + wfhRow;
    }
  } catch (errFp) {}
  return v;
}

function bumpDataVersion() {
  try {
    SpreadsheetApp.flush();
  } catch(e) {}
  const newVersion = String(new Date().getTime());
  try {
    PropertiesService.getScriptProperties().setProperty('TRANSKEP_DATA_VERSION', newVersion);
  } catch(e) {}
  invalidateServerCache_();
  return newVersion;
}
const bumpDataVersion_ = bumpDataVersion;

function invalidateServerCache_() {
  try {
    const cache = CacheService.getScriptCache();
    cache.remove('TRANSKEP_BG_DATA_COUNT');
    const props = PropertiesService.getScriptProperties();
    const curVer = props.getProperty('TRANSKEP_DATA_VERSION');
    if (curVer) {
      cache.remove('TRANSKEP_BG_RAW_' + curVer + '_COUNT');
      cache.remove('TRANSKEP_BG_DATA_' + curVer + '_COUNT');
    }
  } catch(e) {}
}

function setCacheChunked_(baseKey, dataObj, expirationInSeconds) {
  try {
    const jsonStr = JSON.stringify(dataObj);
    const chunkSize = 80000; // ~80KB per chunk aman dari limit 100KB Apps Script
    const totalChunks = Math.ceil(jsonStr.length / chunkSize);
    const cache = CacheService.getScriptCache();
    const exp = expirationInSeconds || 21600; // default 6 jam

    cache.put(baseKey + '_COUNT', String(totalChunks), exp);

    for (let i = 0; i < totalChunks; i++) {
      const chunk = jsonStr.substring(i * chunkSize, (i + 1) * chunkSize);
      cache.put(baseKey + '_' + i, chunk, exp);
    }
    return true;
  } catch(err) {
    console.warn("⚠️ Gagal setCacheChunked_:", err);
    return false;
  }
}

function getCacheChunked_(baseKey) {
  try {
    const cache = CacheService.getScriptCache();
    const countStr = cache.get(baseKey + '_COUNT');
    if (!countStr) return null;
    const totalChunks = parseInt(countStr, 10);
    if (isNaN(totalChunks) || totalChunks <= 0) return null;

    let fullStr = '';
    for (let i = 0; i < totalChunks; i++) {
      const chunk = cache.get(baseKey + '_' + i);
      if (chunk === null) return null;
      fullStr += chunk;
    }
    return JSON.parse(fullStr);
  } catch(err) {
    console.warn("⚠️ Gagal getCacheChunked_:", err);
    return null;
  }
}

function normalizeDateDB(dateStr) {
  if (!dateStr) return "";
  if (dateStr.includes('-') && dateStr.split('-')[0].length === 4) return dateStr;
  let parts = dateStr.includes('/') ? dateStr.split('/') : dateStr.split('-');
  if (parts.length === 3) {
      let d = parts[0].padStart(2, '0');
      let m = parts[1].padStart(2, '0');
      let y = parts[2];
      if (y.length === 2) y = "20" + y; 
      return `${y}-${m}-${d}`;
  }
  return dateStr;
}

function getBulkData(nip, clientToken, clientVersion) {
  try {
    // === VALIDASI KEAMANAN TERPUSAT ===
    const sess = resolveCallerSession_(nip, clientToken);
    if (!sess) {
        return { status: 'error', message: 'Akses Ditolak: Sesi kedaluwarsa atau manipulasi terdeteksi. Silakan login ulang.' };
    }
    const cleanReqNip = normalizeNipKey_(sess.nip || nip);

    // Memanggil koneksi database terpusat, auto-rollover tahun baru, & self-healing enkripsi sebelum short-circuit versi
    const ss = getDB();
    const activeYear = ensureAnnualCutiRollover_(ss);
    const cutiYears = [activeYear - 2, activeYear - 1, activeYear];
    const sheetUser = ss.getSheetByName('user_data');
    const uData = sheetUser ? readUserSheetDecrypted_(sheetUser) : [];

    const serverVersion = getServerDataVersion_(ss);

    // DELTA SYNC SHORT-CIRCUIT (TAHAP 2):
    if (clientVersion && String(clientVersion) === String(serverVersion)) {
      return { status: 'NOT_MODIFIED', version: serverVersion, cuti_years: cutiYears };
    }

    let cachedTempFlag = null;
    try {
      cachedTempFlag = CacheService.getScriptCache().get("force_reset_" + cleanReqNip) ||
        CacheService.getScriptCache().get("force_reset_" + nip);
    } catch(e) {}

    const data = { 
      user: null, 
      usersList: [], 
      pendingPkpCount: 0,
      must_change_password: !!cachedTempFlag,
      cuti_years: cutiYears
    };

    if(sheetUser && uData.length > 0) {

       const uHeaders = uData[0].map(h => String(h || '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
       const findColIdx = (name, fallback) => {
         const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '');
         const idx = uHeaders.indexOf(clean);
         return idx !== -1 ? idx : fallback;
       };

       const colNip = findColIdx('NIP', 0);
       const colNama = findColIdx('Nama', 1);
       const colJab = findColIdx('Jabatan', 2);
       const colRole = findColIdx('Role', 3);
       const colHp = findColIdx('No_HP', 4);
       const colPass = findColIdx('Password', 5);
       const colPangkat = findColIdx('Pangkat', 14);
       const colAlamat = findColIdx('Alamat', 15);
       const colTmtKgb = findColIdx('TMT_KGB', 16);
       const colTmtKnp = findColIdx('TMT_KNP', 17);
       const colBup = findColIdx('BUP', 18);
       const colStatusKgb = findColIdx('Status_KGB', 19);
       const colTglKgb = findColIdx('Tgl_Selesai_KGB', 20);
       const colStatusKnp = findColIdx('Status_KNP', 21);
       const colTglKnp = findColIdx('Tgl_Selesai_KNP', 22);
       const colStatusPensiun = findColIdx('Status_Pensiun', 23);
       const colTglPensiun = findColIdx('Tgl_Selesai_Pensiun', 24);
       const colJenisJab = findColIdx('Jenis_Jabatan', 25);

       let isRequesterAdmin = isAdminRole_(sess && sess.role);
       if (!isRequesterAdmin) {
         for (let i = 1; i < uData.length; i++) {
            if (normalizeNipKey_(uData[i][colNip]) === cleanReqNip && isAdminRole_(uData[i][colRole])) {
               isRequesterAdmin = true;
               break;
            }
         }
       }

       for(let i=1; i<uData.length; i++) {
          const isCurrentUser = (normalizeNipKey_(uData[i][colNip]) === cleanReqNip);
          const includePrivate = (isRequesterAdmin || isCurrentUser);
          const hasStoredPass = Boolean(String(uData[i][colPass] || '').trim());
          const userPassword = (includePrivate && hasStoredPass) ? '[Telah Dienkripsi]' : '';

          const u = {
            nip: uData[i][colNip], nama: uData[i][colNama], jabatan: uData[i][colJab], role: uData[i][colRole],
            no_hp: includePrivate ? uData[i][colHp] : '', pass: userPassword,
            s_tahunan_2024: includePrivate ? uData[i][6] : '', s_tahunan_2025: includePrivate ? uData[i][7] : '', s_tahunan_2026: includePrivate ? uData[i][8] : '',
            s_sakit: includePrivate ? uData[i][9] : '', s_penting: includePrivate ? uData[i][10] : '', s_besar: includePrivate ? uData[i][11] : '', s_melahirkan: includePrivate ? uData[i][12] : '', s_cltn: includePrivate ? uData[i][13] : '',
            pangkat: uData[i][colPangkat], alamat: includePrivate ? uData[i][colAlamat] : '', 
            tmt_kgb: includePrivate ? normalizeDateDB(uData[i][colTmtKgb]) : '',
            tmt_knp: includePrivate ? normalizeDateDB(uData[i][colTmtKnp]) : '',
            bup: includePrivate ? uData[i][colBup] : '', status_kgb: includePrivate ? (uData[i][colStatusKgb] || '') : '', tgl_selesai_kgb: includePrivate ? (uData[i][colTglKgb] || '') : '',
            status_knp: includePrivate ? (uData[i][colStatusKnp] || '') : '', tgl_selesai_knp: includePrivate ? (uData[i][colTglKnp] || '') : '',
            status_pensiun: includePrivate ? (uData[i][colStatusPensiun] || '') : '', tgl_selesai_pensiun: includePrivate ? (uData[i][colTglPensiun] || '') : '',
            jenis_jabatan: uData[i][colJenisJab] || 'Fungsional Umum',
            cuti_years: cutiYears
          };
          data.usersList.push(u);
          if (isCurrentUser) data.user = u;
       }
    }

    data.pendingPkpCount = 0;
    const sheetPkpDoc = ss.getSheetByName('pkp_dokumen');
    const sheetPckDoc = ss.getSheetByName('pck_dokumen');
    let pendingCount = 0;
    
    if (sheetPkpDoc) {
        const pkpData = sheetPkpDoc.getDataRange().getDisplayValues();
        const bawahanMap = {}; 
        
        for(let i=1; i<pkpData.length; i++) {
            bawahanMap[pkpData[i][1] + "-" + pkpData[i][3]] = pkpData[i][2]; 
            
            let dbPenilai = String(pkpData[i][2]).replace(/'/g, "").trim();
            let dbAtasan = String(pkpData[i][7] || "").replace(/'/g, "").trim();
            let status = pkpData[i][4];
            
            if ((dbPenilai === String(nip) && status === "Menunggu Penilai") || 
                (dbAtasan === String(nip) && status === "Menunggu Atasan Penilai")) {
                pendingCount++;
            }
        }
        
        if (sheetPckDoc) {
            const pckData = sheetPckDoc.getDataRange().getDisplayValues();
            for(let j=1; j<pckData.length; j++) {
                let nipPemilik = String(pckData[j][1]).replace(/'/g, "").trim();
                let tahun = pckData[j][3];
                let status = pckData[j][6];
                let penilai = String(bawahanMap[nipPemilik + "-" + tahun] || "").replace(/'/g, "").trim();
                
                if (penilai === String(nip) && status === "Menunggu Penilai") {
                    pendingCount++;
                }
            }
        }
    }
    data.pendingPkpCount = pendingCount;

    return { status: 'UPDATED', version: serverVersion, data: data };
  } catch (e) { return { status: 'error', message: e.toString() }; }
}

function getBackgroundData(nip, clientToken, clientVersion) {
  try {
    // === VALIDASI KEAMANAN TERPUSAT ===
    const sess = resolveCallerSession_(nip, clientToken);
    if (!sess) {
        return { status: 'error', message: 'Sesi kedaluwarsa atau tidak valid.' };
    }
    const cleanReqNip = normalizeNipKey_(sess.nip);
    const isRequesterAdmin = isAdminRole_(sess.role);
    
    // Memanggil koneksi database terpusat & menghitung sidik jari baris real-time
    const ss = getDB();
    const serverVersion = getServerDataVersion_(ss);

    // DELTA SYNC SHORT-CIRCUIT (TAHAP 2):
    if (clientVersion && String(clientVersion) === String(serverVersion)) {
      return { status: 'NOT_MODIFIED', version: serverVersion };
    }

    // Cek Server-Side Raw Cache (CacheService Chunked), lalu proyeksikan sesuai peran & NIP pemanggil
    let rawData = getCacheChunked_('TRANSKEP_BG_RAW_' + serverVersion);
    if (rawData) {
      return { status: 'UPDATED', version: serverVersion, data: scopeBackgroundDataForCaller_(rawData, cleanReqNip, isRequesterAdmin) };
    }

    const data = { cutiLogs: [], jobdesList: [], skList: [], skAckList: [], masterKinerjaList: [], ikLogs: [], ipLogs: [], wfhLogs: [], kinerjaList: [], stList: [], sopList: [], sopAckList: [] };

    // 7 tab legacy (st_log, jobdes_data, sk_data, sk_ack, sop_data, sop_ack, master_kinerja)
    // sudah bermigrasi ke Cloud Firestore; array dikembalikan kosong agar kompatibel dengan frontend & lebih ringan.

    const sheetCuti = ss.getSheetByName('cuti_log');
    if(sheetCuti) {
       const cData = readCutiSheetDecrypted_(sheetCuti);
       for(let i=1; i<cData.length; i++) {
          if (!cData[i][0]) continue;
          let parsedPlhNip = '';
          if (cData[i][16]) {
            try {
              const hObj = JSON.parse(String(cData[i][16]));
              if (hObj && hObj.plh_nip) parsedPlhNip = normalizeNipKey_(hObj.plh_nip);
            } catch (ePlh) {}
          }
          const rawCol13 = String(cData[i][12] || '').trim();
          const isLegacyPlhCol13 = (!parsedPlhNip && String(cData[i][14] || '').trim() === 'Menunggu' && /^'?\d{10,20}$/.test(rawCol13));
          if (isLegacyPlhCol13) parsedPlhNip = normalizeNipKey_(rawCol13);

          data.cutiLogs.push({
            id: cData[i][0],
            tgl_pengajuan: cData[i][1],
            nip: String(cData[i][2] || '').trim().replace(/'/g, ''),
            jenis: cData[i][3],
            tgl_mulai: cData[i][4],
            tgl_selesai: cData[i][5],
            alasan: cData[i][6],
            status: cData[i][7],
            catatan: cData[i][8],
            atasan_nip: String(cData[i][9] || '').trim().replace(/'/g, ''),
            pejabat_nip: String(cData[i][10] || '').trim().replace(/'/g, ''),
            sisa_cuti: cData[i][11],
            catatan_pejabat: isLegacyPlhCol13 ? '' : cData[i][12],
            plh_nip: parsedPlhNip,
            status_atasan: cData[i][13],
            status_pejabat: cData[i][14],
            alamat: cData[i][15],
            history: cData[i][16],
            bukti_url: cData[i][17],
            nomor_surat: String(cData[i][19] || '').trim()
          });
       }
    }

    const sheetKinerja = ss.getSheetByName('ekinerja_data');
    if(sheetKinerja) {
       const kData = sheetKinerja.getDataRange().getDisplayValues();
       for(let i=1; i<kData.length; i++) {
          data.kinerjaList.push({ id: String(kData[i][0]), nip: String(kData[i][1] || '').trim().replace(/'/g, ''), pejabat_nip: String(kData[i][2] || '').trim().replace(/'/g, ''), tahun: kData[i][3], periode: kData[i][4], predikat: kData[i][5], file_penilaian: kData[i][6], file_evaluasi: kData[i][7], status: kData[i][8], tgl_tte: kData[i][9], file_pengesahan: kData[i][10], tgl_input: kData[i][11] });
       }
    }

    const sheetIK = ss.getSheetByName('izin_keluar_log');
    if(sheetIK) {
       const ikData = sheetIK.getDataRange().getDisplayValues();
       for(let i=1; i<ikData.length; i++) {
          data.ikLogs.push({ id: ikData[i][0], tgl_pengajuan: ikData[i][1], nip: String(ikData[i][2] || '').trim().replace(/'/g, ''), tanggal: ikData[i][3], jam_keluar: ikData[i][4], jam_kembali: ikData[i][5], alasan: ikData[i][6], atasan_nip: String(ikData[i][7] || '').trim().replace(/'/g, ''), status: ikData[i][8], catatan: ikData[i][9] });
       }
    }

    const sheetIP = ss.getSheetByName('izin_pribadi_log');
    if(sheetIP) {
       const ipData = sheetIP.getDataRange().getDisplayValues();
       for(let i=1; i<ipData.length; i++) {
          data.ipLogs.push({ id: ipData[i][0], tgl_pengajuan: ipData[i][1], nip: String(ipData[i][2] || '').trim().replace(/'/g, ''), tgl_mulai: ipData[i][3], tgl_selesai: ipData[i][4], alasan: ipData[i][5], atasan_nip: String(ipData[i][6] || '').trim().replace(/'/g, ''), status: ipData[i][7], catatan: ipData[i][8], pejabat_nip: String(ipData[i][9] || '').trim().replace(/'/g, '') });
       }
    }

    const sheetWFH = ss.getSheetByName('wfh_log');
    if(sheetWFH) {
       const wfhData = sheetWFH.getDataRange().getDisplayValues();
       for(let i=1; i<wfhData.length; i++) {
          data.wfhLogs.push({ id: wfhData[i][0], tgl_pengajuan: wfhData[i][1], nip: String(wfhData[i][2] || '').trim().replace(/'/g, ''), tanggal: wfhData[i][3], rencana_json: wfhData[i][4], laporan_json: wfhData[i][5], atasan_nip: String(wfhData[i][6] || '').trim().replace(/'/g, ''), status_rencana: wfhData[i][7], status_laporan: wfhData[i][8], catatan: wfhData[i][9] });
       }
    }

    // Simpan snapshot mentah server ke CacheService (hanya di server, tidak dikirim mentah ke non-Admin)
    setCacheChunked_('TRANSKEP_BG_RAW_' + serverVersion, data, 21600);

    return { status: 'UPDATED', version: serverVersion, data: scopeBackgroundDataForCaller_(data, cleanReqNip, isRequesterAdmin) };
  } catch (e) { return { status: 'error', message: e.toString() }; }
}

// ==========================================
// BACKEND FITUR LUPA PASSWORD
// ==========================================
function initResetPasswordSheet_() {
  const ss = getDB(); // Menggunakan koneksi database terpusat
  let sheet = ss.getSheetByName('log_reset_pass');
  if (!sheet) {
    sheet = ss.insertSheet('log_reset_pass');
    sheet.appendRow(['ID', 'Waktu', 'NIP', 'Nama', 'No_WA', 'Password']);
    sheet.getRange("A1:F1").setFontWeight("bold").setBackground("#d9ead3");
    sheet.setFrozenRows(1);
  }
  return "Setup sheet log_reset_pass berhasil. Siap digunakan.";
}

function requestPasswordReset(no_wa) {
  try {
    let phone = normalizePhone_(no_wa);
    if (!phone || phone.length < 9) {
      return { status: 'error', message: 'Nomor WhatsApp tidak valid (minimal 9 digit).' };
    }

    const phoneTailKey = 'pwd_reset_' + phone.slice(-9);
    const phoneCdKey = 'pwd_reset_cd_' + phone.slice(-9);
    const globalResetKey = 'pwd_reset_global';

    if (checkRateLimitBlocked_(phoneCdKey, 1)) {
      return { status: 'error', message: 'Mohon tunggu 60 detik sebelum mengirim permintaan reset sandi berikutnya.' };
    }
    if (checkRateLimitBlocked_(phoneTailKey, 2)) {
      return { status: 'error', message: 'Batas permintaan reset sandi tercapai (maksimal 2 kali per 10 menit). Silakan tunggu sebelum mencoba lagi.' };
    }
    if (checkRateLimitBlocked_(globalResetKey, 20)) {
      return { status: 'error', message: 'Layanan reset sandi sedang sibuk. Silakan coba kembali beberapa menit lagi.' };
    }

    recordRateLimitHit_(phoneCdKey, 1, 60, 60);
    recordRateLimitHit_(phoneTailKey, 2, 600, 600);
    recordRateLimitHit_(globalResetKey, 20, 300, 300);

    const ss = getDB(); // Menggunakan koneksi database terpusat
    const userSheet = ss.getSheetByName('user_data');
    if(!userSheet) throw new Error("Database user tidak ditemukan");
    
    const userData = readUserSheetDecrypted_(userSheet); 

    let userFound = null;
    let userRowIndex = -1;
    for (let i = 1; i < userData.length; i++) {
      let userPhoneRaw = normalizePhone_(userData[i][4]);
      
      let isMatch = false;
      // Kecocokan penuh E.164 (tanpa fallback 9 digit terakhir yang lemah)
      if (userPhoneRaw === phone && phone.length >= 10) {
        isMatch = true;
      }
      
      if (isMatch) {
        userFound = {
          nip: userData[i][0], nama: userData[i][1], no_wa: phone, pass: userData[i][5] 
        };
        userRowIndex = i + 1;
        break;
      }
    }

    const neutralResetMsg = 'Permintaan pemulihan kata sandi telah diproses. Jika nomor WhatsApp tersebut terdaftar aktif di sistem, sandi sementara berdurasi 30 menit dikirimkan ke WhatsApp Anda (atau diteruskan ke antrean Admin) tanpa menonaktifkan kata sandi lama sebelum digunakan.';

    if (!userFound || userRowIndex === -1) {
      return { status: 'success', message: neutralResetMsg };
    }

    // 1. Generate Kata Sandi Sementara Kriptografis & Hash Salted SHA-256 di Cache (Tanpa Lockout DoS)
    const tempPass = generateSecureTempPass_();
    const pendingHash = hashPassword_(tempPass);

    try {
      CacheService.getScriptCache().put(
        "pending_reset_" + normalizeNipKey_(userFound.nip),
        JSON.stringify({ hash: pendingHash, issuedAt: new Date().getTime() }),
        1800
      );
    } catch(e) {}

    // 2. Kirim otomatis via WhatsApp Gateway WAHA
    const waText = "*TRANSKEP - RESET SANDI SEMENTARA* 🏢\n\n" +
      "Halo *" + userFound.nama + "*,\n\n" +
      "Permintaan reset kata sandi akun TRANSKEP Anda berhasil diproses.\n" +
      "Berikut kredensial masuk sementara Anda (berlaku 30 menit; kata sandi lama Anda tetap aktif hingga sandi sementara ini dipakai login):\n\n" +
      "👤 *NIP:* " + userFound.nip + "\n" +
      "🔑 *Sandi Sementara:* *" + tempPass + "*\n\n" +
      "⚠️ *Perhatian:* Segera login ke portal dan perbarui kata sandi Anda di menu profil demi keamanan akun.\n\n" +
      "🔗 *Link Login Portal:* https://sso.pa-indramayu.go.id/";

    let waResult = sendWhatsAppMessage_(userFound.no_wa, waText, {
      jenis_pesan: 'reset_password',
      nama: userFound.nama,
      nip: userFound.nip,
      password_baru: tempPass
    });

    const isWaDelivered = Boolean(waResult && waResult.status === 'success');
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: normalizeNipKey_(userFound.nip),
        actor_nama: String(userFound.nama || ''),
        kategori: 'KEAMANAN',
        aksi: 'RESET_SANDI_WA',
        target: normalizeNipKey_(userFound.nip),
        detail: isWaDelivered
          ? 'Permintaan lupa kata sandi diproses dan dikirim ke WhatsApp pegawai.'
          : 'Permintaan lupa kata sandi dicatat ke antrean Admin (WA gateway offline/gagal).',
        severity: 'warning'
      });
    }

    // 3. Evaluasi Hasil Kirim WAHA
    if (isWaDelivered) {
      // Jika berhasil kirim WA otomatis: bersihkan antrean lama di log_reset_pass untuk user ini
      try {
        let logSheet = ss.getSheetByName('log_reset_pass');
        if (logSheet) {
          const lData = logSheet.getDataRange().getDisplayValues();
          const targetNipKey = normalizeNipKey_(userFound.nip);
          for (let r = lData.length - 1; r >= 1; r--) {
            if (normalizeNipKey_(decryptField_(lData[r][2])) === targetNipKey) {
              logSheet.deleteRow(r + 1);
            }
          }
        }
      } catch(e) {}

      return {
        status: 'success',
        message: neutralResetMsg
      };
    } else {
      // 4. PLAN B (CADANGAN): Hanya jika WAHA GAGAL / OFFLINE, catat ke antrean manual Admin!
      let logSheet = ss.getSheetByName('log_reset_pass');
      if (!logSheet) {
        initResetPasswordSheet_();
        logSheet = ss.getSheetByName('log_reset_pass');
      }

      const uniqueId = 'REQ-' + new Date().getTime();
      const timestamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss');
      logSheet.appendRow(sanitizeRowArray([uniqueId, timestamp, encryptField_(userFound.nip), userFound.nama, encryptField_(userFound.no_wa), encryptField_(tempPass)]));
      bumpDataVersion();

      return {
        status: 'success',
        message: neutralResetMsg
      };
    }
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function getResetPasswordQueue(adminNip, clientToken) {
  try {
    // TRANSKEP HOTFIX KREDENSIAL: Proteksi RBAC wajib Admin
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      throw new Error("Akses Ditolak: Anda tidak memiliki izin Admin untuk mengakses antrean ini.");
    }
    const ss = getDB(); // Menggunakan koneksi database terpusat
    const sheet = ss.getSheetByName('log_reset_pass');
    if (!sheet) return [];
    
    const data = sheet.getDataRange().getDisplayValues();
    const queue = [];
    for(let i = 1; i < data.length; i++) {
      if(data[i][0] && String(data[i][0]).trim() !== '') { 
        const uNip = String(decryptField_(data[i][2]));
        const uNoWa = String(decryptField_(data[i][4]));
        // Hanya tampilkan sandi sementara (TR-XXXXXX) yang tercatat di antrean log_reset_pass
        let currentPass = data[i][5] ? String(decryptField_(data[i][5])) : '';
        if (!currentPass || currentPass === '-' || currentPass.startsWith("PBKDF2$") || currentPass.startsWith("SHA256$")) {
          currentPass = "[Telah Dienkripsi - Reset di Edit Pegawai]";
        }
        queue.push({
          id: data[i][0], waktu: data[i][1], nip: uNip,
          nama: data[i][3], no_wa: uNoWa, pass: currentPass
        });
      }
    }
    return queue;
  } catch (err) { throw new Error(err.toString()); }
}

// Fungsi Pengujian & Trigger Otorisasi Satu Kali (Wajib Tanpa Try-Catch agar Google memunculkan dialog Otorisasi)
function mintaIzinUrlFetch_() {
  const cfg = getGatewayConfig_();
  if (!cfg.endpoint) {
    throw new Error('Endpoint WA Gateway (N8N_WEBHOOK_URL) belum dikonfigurasi di Script Properties.');
  }
  const baseUrl = String(cfg.endpoint || '').replace(/\/webhook.*$/i, '').replace(/\/api.*$/i, '').replace(/\/+$/, '');
  const res = UrlFetchApp.fetch(baseUrl + "/api/sessions", {
    headers: {
      'X-Api-Key': cfg.apiKey
    }
  });
  Logger.log("Koneksi Berhasil: " + res.getContentText());
}

function testKoneksiWAHA(targetPhone, adminNip, clientToken) {
  if (!cekOtorisasiAdmin(adminNip, clientToken)) {
    return { status: 'error', message: 'Akses Ditolak: Hanya Admin yang dapat menjalankan diagnostik WAHA.' };
  }
  const dest = normalizePhone_(targetPhone || PropertiesService.getScriptProperties().getProperty('ADMIN_TEST_PHONE') || '');
  if (!dest) {
    return { status: 'error', message: 'Nomor tujuan tes WAHA belum disetel (kirim parameter targetPhone atau atur Script Property ADMIN_TEST_PHONE).' };
  }
  const result = sendWhatsAppMessage_(dest, 'TRANSKEP - Tes Koneksi n8n Gateway Berhasil Aktif! 🚀', {
    jenis_pesan: 'direct'
  });
  Logger.log("Hasil Uji n8n Gateway: " + JSON.stringify(result));
  return result;
}

function markResetAsDone(reqId, adminNip, clientToken) {
  try {
    // TRANSKEP HOTFIX KREDENSIAL: Proteksi RBAC wajib Admin
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin yang dapat memproses antrean ini.' };
    }
    const ss = getDB(); // Menggunakan koneksi database terpusat
    const sheet = ss.getSheetByName('log_reset_pass');
    if (!sheet) throw new Error("Sheet antrean tidak ditemukan.");
    const data = sheet.getDataRange().getValues();
    
    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(reqId)) {
        rowIndex = i + 1;
        break;
      }
    }
    
    if (rowIndex !== -1) {
      sheet.deleteRow(rowIndex);
      bumpDataVersion();
      return { status: 'success' };
    }
    throw new Error("Antrean dengan ID tersebut tidak ditemukan atau sudah diproses orang lain.");
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}


// ==========================================
// TRANSKEP FASE 2 + TAHAP 155: VALIDASI SANDI KUAT & GANTI SANDI AMAN
// ==========================================
var WEAK_PASSWORDS_MAP_ = {
  '12345678': true,
  '123456789': true,
  '1234567890': true,
  'password': true,
  'password1': true,
  'password123': true,
  'qwerty123': true,
  'admin123': true,
  'admin1234': true,
  'transkep': true,
  'transkep123': true,
  'pegawai123': true
};

function validateStrongPassword_(newPass, nip, oldPass) {
  if (typeof newPass !== 'string' || newPass.length < 8) {
    return { valid: false, message: 'Kata sandi baru minimal terdiri dari 8 karakter.' };
  }
  if (!/[A-Za-z]/.test(newPass) || !/[0-9]/.test(newPass)) {
    return { valid: false, message: 'Kata sandi baru wajib mengandung kombinasi huruf dan angka.' };
  }
  if (oldPass !== undefined && oldPass !== null && String(oldPass) !== '' && newPass === String(oldPass)) {
    return { valid: false, message: 'Kata sandi baru tidak boleh sama dengan kata sandi lama.' };
  }
  const cleanNip = normalizeNipKey_(nip);
  if (cleanNip.length >= 6 && newPass.toLowerCase().indexOf(cleanNip.toLowerCase()) !== -1) {
    return { valid: false, message: 'Kata sandi baru tidak boleh sama dengan atau memuat NIP Anda.' };
  }
  if (WEAK_PASSWORDS_MAP_[newPass.trim().toLowerCase()]) {
    return { valid: false, message: 'Kata sandi terlalu umum dan mudah ditebak. Gunakan kombinasi yang lebih unik.' };
  }
  return { valid: true };
}

function changeMyPassword(nip, oldPass, newPass, clientToken) {
  try {
    // 1. Validasi Token Sesi (Mencegah Bypass)
    const sess = getVerifiedSession_(nip, clientToken);
    if (!sess) {
      return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid atau kedaluwarsa. Silakan login ulang.' };
    }
    const cleanTargetNip = normalizeNipKey_(sess.nip || nip);

    const pwdCheck = validateStrongPassword_(newPass, cleanTargetNip, oldPass);
    if (!pwdCheck.valid) {
      return { status: 'error', message: pwdCheck.message };
    }

    // 2. Gunakan koneksi database terpusat
    const ss = getDB();
    const sheet = ss.getSheetByName('user_data');
    const data = readUserSheetDecrypted_(sheet);

    // 3. Cari pegawai dan verifikasi sandi lama
    for (let i = 1; i < data.length; i++) {
      if (normalizeNipKey_(data[i][0]) === cleanTargetNip) {
        if (!verifyPasswordHash_(data[i][5], oldPass)) {
          return { status: 'error', message: 'Kata sandi lama yang Anda masukkan salah.' };
        }
        
        // 4. Timpa dengan sandi baru berformat Hash Salted SHA-256 (One-Way)
        const hashedNewPass = hashPassword_(newPass);
        sheet.getRange(i + 1, 6).setNumberFormat('@').setValue(hashedNewPass);
        try {
          const cache = CacheService.getScriptCache();
          cache.remove("force_reset_" + cleanTargetNip);
          cache.remove("force_reset_" + nip);
        } catch(e) {}

        // 5. Cabut sesi saat ini + naikkan Session Epoch agar semua perangkat lain otomatis terputus
        revokeSessionToken_(clientToken);
        const epochSec = Math.floor(Date.now() / 1000) + 1;
        setUserSessionEpoch_(cleanTargetNip, epochSec);
        const liveRole = String(data[i][3] || sess.role || '');
        const newSess = signSessionToken_(cleanTargetNip, liveRole, epochSec);
        try {
          CacheService.getScriptCache().put(
            'sess_' + newSess.jti,
            JSON.stringify({ nip: cleanTargetNip, role: liveRole }),
            SESSION_CACHE_TTL_SEC_
          );
        } catch (eNewSess) {}

        bumpDataVersion();
        if (typeof logAuditEventServer_ === 'function') {
          logAuditEventServer_({
            actor_nip: cleanTargetNip,
            actor_nama: String(data[i][1] || ''),
            actor_role: liveRole,
            kategori: 'KEAMANAN',
            aksi: 'GANTI_SANDI',
            target: cleanTargetNip,
            detail: 'Pegawai berhasil memperbarui kata sandi & memutus semua sesi lama.',
            severity: 'info'
          });
        }
        return { status: 'success', token: newSess.token };
      }
    }
    return { status: 'error', message: 'Data pengguna tidak ditemukan di sistem.' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// ==========================================
// UNIVERSAL POST ENDPOINT (n8n / WA & HEADLESS API)
// ==========================================
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ status: 'error', message: "Tidak ada data JSON yang diterima." });
    }
    
    var payload = JSON.parse(e.postData.contents);
    
    // JALUR 1: Jika request memuat atribut 'action' -> Alihkan ke Router API Frontend Baru
    if (payload && payload.action) {
      return handleApiPost_(payload, e);
    }
    
    // JALUR 2: Webhook Legacy n8n / Bot WA Surat Tugas (TETAP 100% AMAN & UTUH)
    return handleWebhookST_(payload);

  } catch (error) {
    return jsonResponse_({
      status: "error",
      message: error.toString()
    });
  }
}

/**
 * Handler Webhook n8n / WA Surat Tugas (Preservasi Penuh)
 */
function handleWebhookST_(payload) {
  // 1. Validasi Keamanan Fail-Closed (Secret Key wajib dikonfigurasi di ScriptProperties)
  const scriptProps = PropertiesService.getScriptProperties();
  const configuredKey = String(scriptProps.getProperty("TRANSKEP_WEBHOOK_KEY") || '').trim();
  if (!configuredKey) {
    throw new Error("Konfigurasi keamanan belum lengkap: TRANSKEP_WEBHOOK_KEY wajib disetel di ScriptProperties.");
  }

  const incomingSecret = payload ? String(payload.secret_key || '').trim() : '';
  if (!incomingSecret || !constantTimeEquals_(incomingSecret, configuredKey)) {
    throw new Error("Akses ditolak: Secret Key tidak valid.");
  }

  // 2. Masukkan ke database st_log
  const ss = getDB();
  const sheetST = ss.getSheetByName('st_log');
  if (!sheetST) throw new Error("Sheet st_log tidak ditemukan.");

  // Generate ID & Waktu
  const idST = "ST-WA-" + new Date().getTime() + Math.floor(Math.random() * 1000);
  const waktuDibuat = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss');
  
  // Format JSON peserta dan data ekstra dari payload n8n
  var pesertaJson = JSON.stringify(payload.peserta || []);
  var dataEkstraJson = JSON.stringify(payload.data_ekstra || {});

  // Pastikan urutan kolom sesuai dengan setup sheet st_log (disanitasi dari formula injection)
  sheetST.appendRow(sanitizeRowArray([
    idST, 
    waktuDibuat, 
    payload.nomor_surat || '', 
    payload.menimbang || 'Bahwa untuk kepentingan dinas...', 
    payload.dasar || 'Berdasarkan surat undangan...',
    payload.tujuan || '', 
    payload.tempat || '', 
    payload.tgl_mulai || '', 
    payload.tgl_selesai || '', 
    payload.jam || '', 
    pesertaJson, 
    payload.pejabat_ttd || '', // NIP Pimpinan (Ketua/Wakil)
    'DISETUJUI', 
    dataEkstraJson 
  ]));
  
  bumpDataVersion();

  return jsonResponse_({
    status: "success",
    message: "Surat Tugas " + idST + " berhasil diterbitkan via WhatsApp.",
    id_st: idST
  });
}

// =========================================================================
// FASE 3B: PRIVATE DRIVE SHARING, AUTH DRIVE PROXY, FIREBASE CUSTOM TOKEN,
// PENCEGAHAN IDOR/PII LEAK & VALIDATOR KONFIGURASI INFRASTRUKTUR
// =========================================================================

function setPrivateDriveSharing_(file) {
  if (!file) return;
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {}
}

function registerDriveFileAcl_(fileId, allowedNips) {
  if (!fileId) return;
  try {
    const rawList = Array.isArray(allowedNips) ? allowedNips : [allowedNips];
    const cleanList = [];
    for (let i = 0; i < rawList.length; i++) {
      const n = normalizeNipKey_(rawList[i]);
      if (n && cleanList.indexOf(n) === -1) cleanList.push(n);
    }
    if (cleanList.length === 0) return;
    CacheService.getScriptCache().put('drive_acl_' + String(fileId).trim(), JSON.stringify(cleanList), SESSION_CACHE_TTL_SEC_);
  } catch (e) {}
}

function extractDriveFileId_(urlOrId) {
  const raw = String(urlOrId || '').trim();
  if (!raw || raw === '-' || raw === '#') return '';
  if (/^[a-zA-Z0-9_-]{25,60}$/.test(raw)) return raw;
  const mPath = raw.match(/\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d|d)\/([a-zA-Z0-9_-]{20,})/);
  if (mPath && mPath[1]) return mPath[1];
  const mQuery = raw.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (mQuery && mQuery[1]) return mQuery[1];
  return '';
}

function base64UrlEncodeObj_(obj) {
  return Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, '');
}

function parseFirebaseServiceAccount_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('FIREBASE_SERVICE_ACCOUNT_JSON');
    if (!raw || !String(raw).trim()) return null;
    const sa = JSON.parse(String(raw).trim());
    if (!sa || !sa.client_email || !sa.private_key) return null;
    const pem = String(sa.private_key).replace(/\\n/g, '\n').trim();
    if (pem.indexOf('BEGIN') === -1 || pem.indexOf('PRIVATE KEY') === -1) return null;
    return { client_email: String(sa.client_email).trim(), private_key: pem, project_id: String(sa.project_id || '').trim() };
  } catch (e) {
    return null;
  }
}

function mintFirebaseCustomToken_(nip, role) {
  const cleanNip = normalizeNipKey_(nip);
  if (!cleanNip) return null;
  const sa = parseFirebaseServiceAccount_();
  if (!sa) return null;
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const headerB64 = base64UrlEncodeObj_({ alg: 'RS256', typ: 'JWT' });
    const claimsObj = {
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: nowSec,
      exp: nowSec + 3600,
      uid: cleanNip,
      claims: {
        nip: cleanNip,
        role: String(role || 'Pegawai').trim() || 'Pegawai'
      }
    };
    const payloadB64 = base64UrlEncodeObj_(claimsObj);
    const signingInput = headerB64 + '.' + payloadB64;
    const sigBytes = Utilities.computeRsaSha256Signature(signingInput, sa.private_key);
    const sigB64 = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
    return signingInput + '.' + sigB64;
  } catch (e) {
    return null;
  }
}

/**
 * Helper: Mencabut sesi / Refresh Token Firebase Auth & memperbarui custom claims / status akun
 * melalui Firebase Identity Toolkit Admin REST API saat pegawai dihapus, didemosi, atau diganti sandinya.
 */
function revokeFirebaseUserSession_(nip, opts) {
  try {
    const cleanNip = normalizeNipKey_(nip);
    if (!cleanNip) return { status: 'skipped', reason: 'empty_nip' };
    const options = opts || {};
    const sa = parseFirebaseServiceAccount_();
    if (!sa || !sa.private_key || !sa.client_email) {
      return { status: 'skipped', reason: 'service_account_unconfigured' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const headerB64 = base64UrlEncodeObj_({ alg: 'RS256', typ: 'JWT' });
    const claimsObj = {
      iss: sa.client_email,
      sub: sa.client_email,
      scope: 'https://www.googleapis.com/auth/identitytoolkit',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    };
    const signingInput = headerB64 + '.' + base64UrlEncodeObj_(claimsObj);
    const sigBytes = Utilities.computeRsaSha256Signature(signingInput, sa.private_key);
    const jwtAssertion = signingInput + '.' + Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
    const tokResp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      contentType: 'application/x-www-form-urlencoded',
      payload: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(jwtAssertion),
      muteHttpExceptions: true
    });
    if (tokResp.getResponseCode() !== 200) {
      return { status: 'error', reason: 'oauth_failed' };
    }
    const tokJson = JSON.parse(tokResp.getContentText() || '{}');
    const accessToken = tokJson && tokJson.access_token ? String(tokJson.access_token) : '';
    if (!accessToken) return { status: 'error', reason: 'missing_access_token' };

    const projectId = String(sa.project_id || 'transkep-314c0').trim();
    const updateBody = {
      localId: cleanNip,
      validSince: String(nowSec)
    };
    if (options.disableUser === true) {
      updateBody.disableUser = true;
    } else if (options.disableUser === false) {
      updateBody.disableUser = false;
    }
    if (options.updatedRole !== undefined && options.updatedRole !== null) {
      updateBody.customAttributes = JSON.stringify({ nip: cleanNip, role: String(options.updatedRole || '').trim() });
    }
    const apiUrl = 'https://identitytoolkit.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/accounts:update';
    const updResp = UrlFetchApp.fetch(apiUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + accessToken },
      payload: JSON.stringify(updateBody),
      muteHttpExceptions: true
    });
    const code = updResp.getResponseCode();
    return { status: code >= 200 && code < 300 ? 'success' : 'error', code: code };
  } catch (e) {
    Logger.log('⚠️ [revokeFirebaseUserSession_] ' + e.toString());
    return { status: 'error', message: 'revoke_failed' };
  }
}

function getFirebaseCustomToken(nip, clientToken) {
  try {
    const sess = resolveCallerSession_(nip, clientToken);
    if (!sess) return { status: 'error', message: 'Sesi kedaluwarsa atau tidak valid.' };
    const customToken = mintFirebaseCustomToken_(sess.nip, sess.role);
    return {
      status: 'success',
      customToken: customToken,
      configured: Boolean(customToken)
    };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * Helper: Mendapatkan Google OAuth 2.0 Service Account Bearer Token (scope datastore)
 * Menggunakan FIREBASE_SERVICE_ACCOUNT_JSON untuk panggilan Firestore REST terotentikasi dari server GAS
 */
function getFirebaseServiceAccessToken_() {
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get('transkep_fs_sa_token_v1');
    if (cached) return cached;

    const sa = parseFirebaseServiceAccount_();
    if (!sa) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    const headerB64 = base64UrlEncodeObj_({ alg: 'RS256', typ: 'JWT' });
    const claimsObj = {
      iss: sa.client_email,
      sub: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    };
    const signingInput = headerB64 + '.' + base64UrlEncodeObj_(claimsObj);
    const sigBytes = Utilities.computeRsaSha256Signature(signingInput, sa.private_key);
    const jwtAssertion = signingInput + '.' + Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');

    const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      contentType: 'application/x-www-form-urlencoded',
      payload: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(jwtAssertion),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) return null;
    const tokenJson = JSON.parse(resp.getContentText() || '{}');
    if (tokenJson && tokenJson.access_token) {
      cache.put('transkep_fs_sa_token_v1', String(tokenJson.access_token), 3000);
      return String(tokenJson.access_token);
    }
    return null;
  } catch (e) {
    Logger.log('⚠️ [getFirebaseServiceAccessToken_] ' + e.toString());
    return null;
  }
}

function firestoreRestDocUrl_(collectionName, docId) {
  const sa = parseFirebaseServiceAccount_();
  const projectId = (sa && sa.project_id) || 'transkep-314c0';
  return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) +
    '/databases/(default)/documents/' + encodeURIComponent(String(collectionName)) + '/' + encodeURIComponent(String(docId || '').trim());
}

function firestoreFieldsToJs_(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  const keys = Object.keys(fields);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = fields[k];
    if (!v || typeof v !== 'object') continue;
    if (v.stringValue !== undefined) out[k] = String(v.stringValue);
    else if (v.booleanValue !== undefined) out[k] = Boolean(v.booleanValue);
    else if (v.integerValue !== undefined) out[k] = Number(v.integerValue);
    else if (v.doubleValue !== undefined) out[k] = Number(v.doubleValue);
    else if (v.timestampValue !== undefined) out[k] = String(v.timestampValue);
    else if (v.nullValue !== undefined) out[k] = null;
  }
  return out;
}

function getFirebaseWebApiKey_() {
  try {
    const prop = PropertiesService.getScriptProperties().getProperty('FIREBASE_WEB_API_KEY');
    if (prop && String(prop).trim()) return String(prop).trim();
  } catch (e) {}
  return 'AIzaSyBS64rl8AAwofd-tLfNTu_ibcFwHydiAgE';
}

function getFirebaseAdminIdToken_(forceRefresh) {
  try {
    const cache = CacheService.getScriptCache();
    const cacheKey = 'transkep_fs_admin_id_token_v1';
    if (!forceRefresh) {
      const cached = cache.get(cacheKey);
      if (cached) return cached;
    }

    const customToken = mintFirebaseCustomToken_('GAS_SYSTEM_SYNC', 'Admin');
    const apiKey = getFirebaseWebApiKey_();
    if (!customToken || !apiKey) return null;

    const exchangeUrl = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + encodeURIComponent(apiKey);
    const resp = UrlFetchApp.fetch(exchangeUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ token: customToken, returnSecureToken: true }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) return null;
    const json = JSON.parse(resp.getContentText() || '{}');
    if (json && json.idToken) {
      const idTok = String(json.idToken);
      cache.put(cacheKey, idTok, 3000);
      return idTok;
    }
    return null;
  } catch (e) {
    Logger.log('⚠️ [getFirebaseAdminIdToken_] ' + e.toString());
    return null;
  }
}

function fetchFirestoreRestWithDualAuth_(url, baseOpts) {
  const saToken = getFirebaseServiceAccessToken_();
  let lastResp = null;
  let lastCode = 0;
  let authMode = 'none';

  const doFetch = (bearerToken) => {
    const opts = Object.assign({ muteHttpExceptions: true }, baseOpts || {});
    if (bearerToken) {
      opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + bearerToken });
    }
    return UrlFetchApp.fetch(url, opts);
  };

  if (saToken) {
    authMode = 'service_account';
    lastResp = doFetch(saToken);
    lastCode = lastResp ? lastResp.getResponseCode() : 0;
    if (lastCode >= 200 && lastCode < 300) {
      return { resp: lastResp, code: lastCode, authMode: authMode, error: '' };
    }
  }

  // Fallback otomatis ke Firebase Admin ID Token (IdentityToolkit) jika token SA kosong atau ditolak IAM (401/403)
  if (!saToken || lastCode === 401 || lastCode === 403) {
    const adminIdToken = getFirebaseAdminIdToken_(false);
    if (adminIdToken) {
      authMode = 'admin_id_token';
      lastResp = doFetch(adminIdToken);
      lastCode = lastResp ? lastResp.getResponseCode() : 0;
      if (lastCode === 401) {
        const refreshed = getFirebaseAdminIdToken_(true);
        if (refreshed && refreshed !== adminIdToken) {
          lastResp = doFetch(refreshed);
          lastCode = lastResp ? lastResp.getResponseCode() : 0;
        }
      }
    }
  }

  if (!lastResp && authMode === 'none') {
    lastResp = doFetch('');
    lastCode = lastResp ? lastResp.getResponseCode() : 0;
  }

  let errText = '';
  if (lastCode < 200 || lastCode >= 300) {
    try {
      errText = String((lastResp && lastResp.getContentText()) || '').slice(0, 300);
    } catch (e) {}
  }
  return { resp: lastResp, code: lastCode, authMode: authMode, error: errText };
}

function firestoreRestGet_(collectionName, docId) {
  try {
    const url = firestoreRestDocUrl_(collectionName, docId);
    const res = fetchFirestoreRestWithDualAuth_(url, { method: 'get', muteHttpExceptions: true });
    if (!res || res.code !== 200 || !res.resp) return null;
    const doc = JSON.parse(res.resp.getContentText() || '{}');
    return firestoreFieldsToJs_(doc.fields || {});
  } catch (e) {
    return null;
  }
}

function firestoreRestListCollection_(collectionName) {
  const results = [];
  try {
    const sa = parseFirebaseServiceAccount_();
    const projectId = (sa && sa.project_id) || 'transkep-314c0';
    const baseUrl = 'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(projectId) +
      '/databases/(default)/documents/' +
      encodeURIComponent(String(collectionName));
    let pageToken = '';
    let pageCount = 0;

    while (pageCount < 50) {
      pageCount++;
      let url = baseUrl + '?pageSize=300';
      if (pageToken) url += '&pageToken=' + encodeURIComponent(pageToken);

      const res = fetchFirestoreRestWithDualAuth_(url, { method: 'get', muteHttpExceptions: true });
      if (!res) return { ok: false, documents: results, error: 'Empty REST response' };
      if (res.code === 404) return { ok: true, documents: results, error: '' };
      if (res.code < 200 || res.code >= 300) {
        return { ok: false, documents: results, error: res.error || ('HTTP ' + res.code) };
      }

      const json = JSON.parse((res.resp && res.resp.getContentText()) || '{}');
      const docs = (json && Array.isArray(json.documents)) ? json.documents : [];
      for (let i = 0; i < docs.length; i++) {
        const d = docs[i];
        if (!d || typeof d !== 'object') continue;
        const obj = firestoreFieldsToJs_(d.fields || {});
        if (!obj.id && d.name) {
          obj.id = String(d.name).split('/').pop();
        }
        results.push(obj);
      }

      if (json && json.nextPageToken) {
        pageToken = String(json.nextPageToken);
      } else {
        break;
      }
    }
    return { ok: true, documents: results, error: '' };
  } catch (e) {
    Logger.log('⚠️ [firestoreRestListCollection_] ' + e.toString());
    return { ok: false, documents: results, error: e.toString() };
  }
}

function firestoreRestPatch_(collectionName, docId, fieldMap) {
  try {
    if (!fieldMap || typeof fieldMap !== 'object') return { ok: false, statusCode: 0 };
    const keys = Object.keys(fieldMap);
    const masks = [];
    const fields = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const val = fieldMap[k];
      if (val === undefined) continue;
      masks.push('updateMask.fieldPaths=' + encodeURIComponent(k));
      if (val && typeof val === 'object' && val.__timestamp === true) {
        fields[k] = { timestampValue: new Date().toISOString() };
      } else if (typeof val === 'boolean') {
        fields[k] = { booleanValue: val };
      } else if (typeof val === 'number' && !isNaN(val)) {
        fields[k] = Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
      } else if (val === null) {
        fields[k] = { nullValue: null };
      } else {
        fields[k] = { stringValue: String(val) };
      }
    }
    if (masks.length === 0) return { ok: true, statusCode: 200, authMode: 'noop' };

    const patchUrl = firestoreRestDocUrl_(collectionName, docId) + '?' + masks.join('&');
    const res = fetchFirestoreRestWithDualAuth_(patchUrl, {
      method: 'patch',
      contentType: 'application/json',
      payload: JSON.stringify({ fields: fields }),
      muteHttpExceptions: true
    });
    return {
      ok: Boolean(res && res.code >= 200 && res.code < 300),
      statusCode: Number((res && res.code) || 0),
      authMode: (res && res.authMode) || 'none',
      error: (res && res.error) || ''
    };
  } catch (e) {
    Logger.log('⚠️ [firestoreRestPatch_] ' + e.toString());
    return { ok: false, statusCode: 0, error: e.toString() };
  }
}

/**
 * Pencatat Audit Aktivitas Server-Side (Non-Blocking & Fail-Safe -> Firestore audit_logs)
 * Hanya menulis ke Firestore REST apabila FIREBASE_SERVICE_ACCOUNT_JSON sudah terkonfigurasi.
 */
function logAuditEventServer_(entry) {
  try {
    if (!entry || typeof entry !== 'object') return false;
    if (typeof parseFirebaseServiceAccount_ !== 'function' || !parseFirebaseServiceAccount_()) {
      return false;
    }

    const allowedKat = { LOGIN: true, PEGAWAI: true, CUTI: true, DOKUMEN: true, KEAMANAN: true, SISTEM: true };
    const allowedSev = { info: true, warning: true, critical: true };
    const cleanStr = (v, maxLen, fb) => {
      const s = String(v === undefined || v === null ? (fb || '') : v).trim();
      return maxLen > 0 ? s.slice(0, maxLen) : s;
    };

    const kategoriRaw = cleanStr(entry.kategori, 20, 'SISTEM').toUpperCase();
    const kategori = allowedKat[kategoriRaw] ? kategoriRaw : 'SISTEM';
    const sevRaw = cleanStr(entry.severity, 20, 'info').toLowerCase();
    const severity = allowedSev[sevRaw] ? sevRaw : 'info';
    const actorNip = (typeof normalizeNipKey_ === 'function' ? normalizeNipKey_(entry.actor_nip) : cleanStr(entry.actor_nip, 50)) || 'SYSTEM';
    const aksi = cleanStr(entry.aksi, 100, 'AKSI_SISTEM');
    if (!aksi) return false;

    const now = new Date();
    let waktu = '';
    try {
      waktu = Utilities.formatDate(now, 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss');
    } catch (eFmt) {
      waktu = now.toISOString();
    }
    const uidPart = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    const docId = 'AUD-' + now.getTime() + '-' + uidPart;

    const res = firestoreRestPatch_('audit_logs', docId, {
      id: docId,
      waktu: cleanStr(waktu, 50),
      actor_nip: cleanStr(actorNip, 50),
      actor_nama: cleanStr(entry.actor_nama, 150),
      actor_role: cleanStr(entry.actor_role, 100),
      kategori: kategori,
      aksi: aksi,
      target: cleanStr(entry.target, 150),
      detail: cleanStr(entry.detail, 1000),
      sumber: 'server',
      severity: severity,
      timestamp: { __timestamp: true }
    });
    return Boolean(res && res.ok);
  } catch (e) {
    return false;
  }
}

function checkInfraSecrets(adminNip, clientToken) {
  try {
    const sess = resolveCallerSession_(adminNip, clientToken);
    if (!sess || !isAdminRole_(sess.role)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin/Operator yang dapat memeriksa kesiapan secret.' };
    }
    const props = PropertiesService.getScriptProperties();
    const hasProp = (k) => Boolean(String(props.getProperty(k) || '').trim());
    const sa = parseFirebaseServiceAccount_();

    const flags = {
      TRANSKEP_DB_ID: hasProp('TRANSKEP_DB_ID'),
      TRANSKEP_SESSION_SECRET: hasProp('TRANSKEP_SESSION_SECRET'),
      TRANSKEP_ENC_SECRET: hasProp('TRANSKEP_ENC_SECRET'),
      WAHA_API_KEY: hasProp('WAHA_API_KEY'),
      N8N_WEBHOOK_URL: hasProp('N8N_WEBHOOK_URL') || hasProp('WAHA_BASE_URL'),
      N8N_WEBHOOK_SURAT_KELUAR: hasProp('N8N_WEBHOOK_SURAT_KELUAR'),
      TRANSKEP_WEBHOOK_KEY: hasProp('TRANSKEP_WEBHOOK_KEY'),
      FIREBASE_SERVICE_ACCOUNT_JSON: Boolean(sa)
    };

    const keys = Object.keys(flags);
    let configuredCount = 0;
    for (let i = 0; i < keys.length; i++) {
      if (flags[keys[i]]) configuredCount++;
    }
    return {
      status: 'success',
      data: {
        flags: flags,
        configuredCount: configuredCount,
        totalCount: keys.length,
        readyForStrictCutover: configuredCount === keys.length
      }
    };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

function scopeBackgroundDataForCaller_(rawData, cleanReqNip, isAdmin) {
  if (!rawData) return rawData;
  if (isAdmin) return rawData;

  const isRelated = (row, fields) => {
    for (let i = 0; i < fields.length; i++) {
      if (normalizeNipKey_(row[fields[i]]) === cleanReqNip) return true;
    }
    return false;
  };

  const out = {
    cutiLogs: [],
    jobdesList: rawData.jobdesList || [],
    skList: rawData.skList || [],
    skAckList: rawData.skAckList || [],
    masterKinerjaList: rawData.masterKinerjaList || [],
    ikLogs: [],
    ipLogs: [],
    wfhLogs: [],
    kinerjaList: [],
    stList: rawData.stList || [],
    sopList: rawData.sopList || [],
    sopAckList: rawData.sopAckList || []
  };

  const srcCuti = rawData.cutiLogs || [];
  for (let i = 0; i < srcCuti.length; i++) {
    const r = srcCuti[i];
    if (isRelated(r, ['nip', 'atasan_nip', 'pejabat_nip'])) {
      out.cutiLogs.push(r);
    } else if (String(r.status || '').trim().toUpperCase() === 'DISETUJUI') {
      out.cutiLogs.push({ id: r.id, nip: r.nip, jenis: r.jenis, tgl_mulai: r.tgl_mulai, tgl_selesai: r.tgl_selesai, status: r.status, _redacted: true });
    }
  }

  const srcIp = rawData.ipLogs || [];
  for (let i = 0; i < srcIp.length; i++) {
    const r = srcIp[i];
    if (isRelated(r, ['nip', 'atasan_nip', 'pejabat_nip'])) {
      out.ipLogs.push(r);
    } else if (String(r.status || '').trim().toUpperCase() === 'DISETUJUI') {
      out.ipLogs.push({ id: r.id, nip: r.nip, tgl_mulai: r.tgl_mulai, tgl_selesai: r.tgl_selesai, status: r.status, _redacted: true });
    }
  }

  const srcIk = rawData.ikLogs || [];
  for (let i = 0; i < srcIk.length; i++) {
    const r = srcIk[i];
    if (isRelated(r, ['nip', 'atasan_nip'])) {
      out.ikLogs.push(r);
    } else if (String(r.status || '').trim().toUpperCase() === 'DISETUJUI') {
      out.ikLogs.push({ id: r.id, nip: r.nip, tanggal: r.tanggal, jam_keluar: r.jam_keluar, jam_kembali: r.jam_kembali, status: r.status, _redacted: true });
    }
  }

  const srcWfh = rawData.wfhLogs || [];
  for (let i = 0; i < srcWfh.length; i++) {
    const r = srcWfh[i];
    if (isRelated(r, ['nip', 'atasan_nip'])) {
      out.wfhLogs.push(r);
    } else if (String(r.status_rencana || '').trim().toUpperCase() === 'DISETUJUI') {
      out.wfhLogs.push({ id: r.id, nip: r.nip, tanggal: r.tanggal, status_rencana: r.status_rencana, status_laporan: r.status_laporan, _redacted: true });
    }
  }

  const srcKin = rawData.kinerjaList || [];
  for (let i = 0; i < srcKin.length; i++) {
    const r = srcKin[i];
    if (isRelated(r, ['nip', 'pejabat_nip'])) {
      out.kinerjaList.push(r);
    }
  }

  return out;
}

function collectDriveAncestorMeta_(file, maxDepth) {
  const names = [];
  const ids = [];
  try {
    let queue = [];
    const parents = file.getParents();
    while (parents.hasNext()) {
      queue.push({ folder: parents.next(), depth: 1 });
    }
    const visited = {};
    while (queue.length > 0) {
      const cur = queue.shift();
      const fid = cur.folder.getId();
      if (visited[fid]) continue;
      visited[fid] = true;
      ids.push(fid);
      names.push(String(cur.folder.getName() || '').trim());
      if (cur.depth < (maxDepth || 4)) {
        const up = cur.folder.getParents();
        while (up.hasNext()) {
          queue.push({ folder: up.next(), depth: cur.depth + 1 });
        }
      }
    }
  } catch (e) {}
  return { names: names, ids: ids };
}

function canUserAccessDriveFile_(file, fileId, callerSess, ss) {
  if (!callerSess || !callerSess.nip) return false;
  if (isAdminRole_(callerSess.role)) return true;

  const cleanNip = normalizeNipKey_(callerSess.nip);
  try {
    const cachedAcl = CacheService.getScriptCache().get('drive_acl_' + fileId);
    if (cachedAcl) {
      const list = JSON.parse(cachedAcl);
      if (Array.isArray(list) && list.indexOf(cleanNip) !== -1) return true;
    }
  } catch (e) {}

  // 1. Cek sheet sensitif secara eksplisit (tidak boleh fallthrough ke folder)
  if (ss) {
    const sheetCuti = ss.getSheetByName('cuti_log');
    if (sheetCuti) {
      const cData = readCutiSheetDecrypted_(sheetCuti);
      for (let i = 1; i < cData.length; i++) {
        if (String(cData[i][17] || '').indexOf(fileId) !== -1) {
          return normalizeNipKey_(cData[i][2]) === cleanNip ||
                 normalizeNipKey_(cData[i][9]) === cleanNip ||
                 normalizeNipKey_(cData[i][10]) === cleanNip;
        }
      }
    }

    const sheetWfh = ss.getSheetByName('wfh_log');
    if (sheetWfh) {
      const wData = sheetWfh.getDataRange().getDisplayValues();
      for (let i = 1; i < wData.length; i++) {
        if (wData[i].join('|').indexOf(fileId) !== -1) {
          return normalizeNipKey_(wData[i][2]) === cleanNip ||
                 normalizeNipKey_(wData[i][6]) === cleanNip;
        }
      }
    }

    const sheetKin = ss.getSheetByName('ekinerja_data');
    if (sheetKin) {
      const kData = sheetKin.getDataRange().getDisplayValues();
      for (let i = 1; i < kData.length; i++) {
        if ((String(kData[i][6] || '') + '|' + String(kData[i][7] || '') + '|' + String(kData[i][10] || '')).indexOf(fileId) !== -1) {
          return normalizeNipKey_(kData[i][1]) === cleanNip ||
                 normalizeNipKey_(kData[i][2]) === cleanNip;
        }
      }
    }

    // Rapat docs (dokumen dinas bersama internal)
    const sheetRapat = ss.getSheetByName('EofficeRapat');
    if (sheetRapat) {
      const rData = sheetRapat.getDataRange().getDisplayValues();
      for (let i = 1; i < rData.length; i++) {
        if (rData[i].join('|').indexOf(fileId) !== -1) return true;
      }
    }

    // KGB docs (hanya pemilik NIP / Admin)
    const sheetKgb = ss.getSheetByName('EofficeKGB');
    if (sheetKgb) {
      const kgbData = sheetKgb.getDataRange().getDisplayValues();
      for (let i = 1; i < kgbData.length; i++) {
        if (kgbData[i].join('|').indexOf(fileId) !== -1) {
          return normalizeNipKey_(kgbData[i][1]) === cleanNip;
        }
      }
    }
  }

  // 2. Cek folder brankas/arsip & dokumen PDF terbitan
  const meta = collectDriveAncestorMeta_(file, 5);
  // Brankas TTD Basah Pegawai & Arsip Audio Rapat bersifat rahasia mutlak (non-admin dilarang via getDriveFileBlob)
  if (meta.names.indexOf('Brankas TTD Pegawai TRANSKEP') !== -1 || meta.names.indexOf('Arsip Audio Rapat TRANSKEP') !== -1) {
    return false;
  }
  const publicInternalFolders = ['TRANSKEP SK', 'TRANSKEP SOP', 'Arsip SK TRANSKEP', 'Arsip SOP TRANSKEP', 'Arsip Dokumen Jobdes TRANSKEP', 'Arsip Foto Rapat TRANSKEP'];
  for (let i = 0; i < publicInternalFolders.length; i++) {
    if (meta.names.indexOf(publicInternalFolders[i]) !== -1) return true;
  }

  // Folder output PKP, PCK, WFH, KGB: hanya kecocokan NIP eksak (bukan substring nama / akses penilai blanket)
  const pkpFolderId = '1dpHLuhnsn8Q6OS3mCjyrgyEcnKebnpmG';
  const pckFolderId = '1wVS9MVbOiATy7u9iap7aWLE_za4K-wNg';
  const wfhFolderId = '1sl7QmtA-sOl02bO20ycxmNPaI83e164J';
  const kgbFolderId = String(PropertiesService.getScriptProperties().getProperty('FOLDER_KGB_DRIVE_ID') || '1IwQ96D4dY6HrPCqoXY2opX8FHWaMjAHQ').trim();

  const fileNameLower = String(file.getName() || '').toLowerCase();

  if (meta.ids.indexOf(pkpFolderId) !== -1 || meta.ids.indexOf(pckFolderId) !== -1) {
    if (fileNameLower.indexOf(cleanNip) !== -1) {
      return true;
    }
    if (ss) {
      const shPkp = ss.getSheetByName('pkp_dokumen');
      if (shPkp) {
        const pData = shPkp.getDataRange().getDisplayValues();
        for (let i = 1; i < pData.length; i++) {
          const ownerNipRow = normalizeNipKey_(pData[i][1]);
          const isCallerApproverForOwner = normalizeNipKey_(pData[i][2]) === cleanNip || normalizeNipKey_(pData[i][7]) === cleanNip;
          // Hanya boleh mengakses berkas milik bawahan spesifik (NIP bawahan harus ada di nama file)
          if (ownerNipRow && isCallerApproverForOwner && fileNameLower.indexOf(ownerNipRow) !== -1) {
            return true;
          }
        }
      }
    }
    return false;
  }

  if (meta.ids.indexOf(wfhFolderId) !== -1 || meta.ids.indexOf(kgbFolderId) !== -1) {
    return fileNameLower.indexOf(cleanNip) !== -1;
  }

  return false;
}

// =========================================================================
// VERIFIKASI QR KRIPTOGRAFIS SERVER-SIDE (Gelombang 3C - C7)
// =========================================================================
function signDocumentVerifyToken_(docType, docId, contentHash) {
  const payload = {
    t: String(docType || 'CUTI').trim().toUpperCase(),
    i: String(docId || '').trim(),
    h: String(contentHash || '').trim(),
    ts: Math.floor(Date.now() / 1000)
  };
  const b64 = Utilities.base64EncodeWebSafe(JSON.stringify(payload)).replace(/=+$/, '');
  const input = 'vdoc.' + b64;
  const sigHex = bytesToHex_(Utilities.computeHmacSha256Signature(input, getSessionSecret_()));
  return input + '.' + sigHex;
}

function verifyDocument(token) {
  try {
    const raw = String(token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'vdoc' || !parts[1] || !parts[2]) {
      return { status: 'error', valid: false, message: 'Token verifikasi dokumen tidak valid.' };
    }
    const signingInput = parts[0] + '.' + parts[1];
    const expectedHex = bytesToHex_(Utilities.computeHmacSha256Signature(signingInput, getSessionSecret_()));
    if (!constantTimeEquals_(parts[2].toLowerCase(), expectedHex.toLowerCase())) {
      return { status: 'error', valid: false, message: 'Tanda tangan digital dokumen tidak sah atau telah dimodifikasi.' };
    }
    const mod = parts[1].length % 4;
    if (mod === 1) return { status: 'error', valid: false, message: 'Format token rusak.' };
    const padded = mod === 0 ? parts[1] : parts[1] + '==='.slice(0, 4 - mod);
    const parsed = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8'));
    if (!parsed || !parsed.t || !parsed.i) {
      return { status: 'error', valid: false, message: 'Metadata dokumen tidak lengkap.' };
    }
    let liveStatus = 'TERCATAT';
    if (String(parsed.t).toUpperCase() === 'CUTI') {
      const ss = getDB();
      const sheetCuti = ss ? ss.getSheetByName('cuti_log') : null;
      if (sheetCuti) {
        const cData = sheetCuti.getDataRange().getDisplayValues();
        let found = false;
        for (let i = 1; i < cData.length; i++) {
          if (String(cData[i][0] || '').trim() === String(parsed.i).trim()) {
            liveStatus = String(cData[i][7] || 'Menunggu').trim();
            found = true;
            break;
          }
        }
        if (!found) {
          return { status: 'error', valid: false, message: 'Dokumen tidak ditemukan di arsip resmi.' };
        }
      }
    }
    return {
      status: 'success',
      valid: true,
      doc_type: String(parsed.t).toUpperCase(),
      doc_id: String(parsed.i),
      doc_status: liveStatus,
      issued_at: new Date(Number(parsed.ts || 0) * 1000).toISOString(),
      verified_at: new Date().toISOString()
    };
  } catch (e) {
    return { status: 'error', valid: false, message: 'Gagal memverifikasi dokumen.' };
  }
}

function fetchDriveFileAsBase64_(file) {
  if (!file) return { status: 'error', message: 'Berkas Drive tidak ditemukan.' };
  const MAX_BYTES = 20 * 1024 * 1024;
  const rawSize = Number(file.getSize() || 0);
  if (rawSize > MAX_BYTES) {
    return { status: 'error', message: 'Ukuran berkas melebihi batas maksimal 20 MB.' };
  }

  const origMime = String(file.getMimeType() || '').trim();
  let blob;
  if (origMime === 'application/vnd.google-apps.document' || origMime === 'application/vnd.google-apps.presentation') {
    blob = file.getAs(MimeType.PDF);
  } else if (origMime === 'application/vnd.google-apps.spreadsheet') {
    blob = file.getAs(MimeType.MICROSOFT_EXCEL);
  } else {
    blob = file.getBlob();
  }

  const bytes = blob.getBytes();
  if (bytes.length > MAX_BYTES) {
    return { status: 'error', message: 'Ukuran berkas hasil konversi melebihi batas maksimal 20 MB.' };
  }

  return {
    status: 'success',
    base64: Utilities.base64Encode(bytes),
    mimeType: String(blob.getContentType() || origMime || 'application/pdf'),
    fileName: String(blob.getName() || file.getName() || 'dokumen.pdf')
  };
}

function getDriveFileBlob(fileUrlOrId, nip, clientToken) {
  try {
    const sess = resolveCallerSession_(nip, clientToken);
    if (!sess) {
      return { status: 'error', message: 'Akses Ditolak: Sesi kedaluwarsa atau tidak valid.' };
    }
    const fileId = extractDriveFileId_(fileUrlOrId);
    if (!fileId) {
      return { status: 'error', message: 'ID atau URL berkas Google Drive tidak valid.' };
    }

    let file;
    try {
      file = DriveApp.getFileById(fileId);
    } catch (eDrive) {
      return { status: 'error', message: 'Berkas Google Drive tidak ditemukan atau tidak dapat diakses server.' };
    }

    const ss = getDB();
    if (!canUserAccessDriveFile_(file, fileId, sess, ss)) {
      return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki otorisasi untuk membuka berkas ini.' };
    }

    return fetchDriveFileAsBase64_(file);
  } catch (e) {
    return { status: 'error', message: 'Gagal mengunduh berkas Drive: ' + e.toString() };
  }
}