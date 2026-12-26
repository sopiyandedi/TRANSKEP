// =========================================================
// DUAL-ENVIRONMENT BRIDGE (ANTIGRAVITY & HEADLESS PWA BRIDGE - TAHAP 5)
// =========================================================
if (typeof window.google === 'undefined' || !window.google.script) {
  window.google = window.google || {};
  window.google.script = {
    run: new Proxy({}, {
      get: function(target, propKey) {
        if (propKey === 'withSuccessHandler') {
          return function(successCallback) {
            return new Proxy({}, {
              get: function(t, methodKey) {
                if (methodKey === 'withFailureHandler') {
                  return function(failureCallback) {
                    return new Proxy({}, {
                      get: function(tt, actionKey) {
                        return function(...args) {
                          if (typeof window.TranskepAPI !== 'undefined' && typeof window.TranskepAPI.call === 'function') {
                            window.TranskepAPI.call(actionKey, ...args)
                              .then(res => { if (typeof successCallback === 'function') successCallback(res); })
                              .catch(err => { if (typeof failureCallback === 'function') failureCallback(err); });
                          } else {
                            console.log('[PreviewBridge] google.script.run.' + actionKey + ' fallback invoked:', args);
                            setTimeout(() => {
                              if (typeof successCallback === 'function') {
                                successCallback({ status: 'success', message: '[Simulasi Preview] Aksi ' + actionKey + ' berhasil.', data: {} });
                              }
                            }, 50);
                          }
                        };
                      }
                    });
                  };
                }
                return function(...args) {
                  if (typeof window.TranskepAPI !== 'undefined' && typeof window.TranskepAPI.call === 'function') {
                    window.TranskepAPI.call(methodKey, ...args)
                      .then(res => { if (typeof successCallback === 'function') successCallback(res); })
                      .catch(err => console.warn('[PreviewBridge] Error:', err));
                  } else {
                    console.log('[PreviewBridge] google.script.run.' + methodKey + ' fallback invoked:', args);
                    setTimeout(() => {
                      if (typeof successCallback === 'function') {
                        successCallback({ status: 'success', message: '[Simulasi Preview] Aksi ' + methodKey + ' berhasil.', data: {} });
                      }
                    }, 50);
                  }
                };
              }
            });
          };
        }
        if (propKey === 'withFailureHandler') {
          return function(failureCallback) {
            return new Proxy({}, {
              get: function(t, methodKey) {
                return function(...args) {
                  if (typeof window.TranskepAPI !== 'undefined' && typeof window.TranskepAPI.call === 'function') {
                    window.TranskepAPI.call(methodKey, ...args)
                      .catch(err => { if (typeof failureCallback === 'function') failureCallback(err); });
                  } else {
                    console.log('[PreviewBridge] google.script.run.' + methodKey + ' invoked without success handler:', args);
                  }
                };
              }
            });
          };
        }
        return function(...args) {
          if (typeof window.TranskepAPI !== 'undefined' && typeof window.TranskepAPI.call === 'function') {
            return window.TranskepAPI.call(propKey, ...args);
          }
          console.log('[PreviewBridge] Direct google.script.run.' + propKey + ' invoked:', args);
        };
      }
    }),
    host: {
      close: function() { console.log('[PreviewBridge] google.script.host.close() called.'); },
      setHeight: function(h) {},
      setWidth: function(w) {}
    }
  };
}

// =========================================================================
// DOMAIN LOCK & HOSTNAME INTEGRITY GUARD (TAHAP 59)
// =========================================================================
(function verifyDomainIntegrity() {
  try {
    const currentHost = (window.location.hostname || '').toLowerCase();
    if (!currentHost) return; // Local file preview / embedded webview

    const allowedHosts = [
      'sso.pa-indramayu.go.id',
      'pa-indramayu.go.id',
      'transkep.github.io',
      'sopiyandedi.github.io',
      'localhost',
      '127.0.0.1'
    ];

    const isGoogleSandbox = currentHost === 'google.com' ||
                            currentHost.endsWith('.google.com') ||
                            currentHost === 'googleusercontent.com' ||
                            currentHost.endsWith('.googleusercontent.com');

    const isAllowed = allowedHosts.includes(currentHost) || isGoogleSandbox;

    if (!isAllowed) {
      console.error("🚨 [SECURITY VIOLATION] Upaya akses domain tidak sah (Anti-Cloning Lockdown):", currentHost);
      const lockOverlay = () => {
        const safeHost = (typeof window.escHtml === 'function')
          ? window.escHtml(currentHost)
          : String(currentHost || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); });
        document.body.innerHTML = `
          <div style="position:fixed;inset:0;background:#090d16;color:#f87171;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;z-index:9999999;">
            <div style="font-size:52px;margin-bottom:16px;">🛑</div>
            <h2 style="font-size:22px;font-weight:800;color:#ffffff;margin-bottom:8px;letter-spacing:0.025em;">AKSES DITOLAK: DOMAIN TIDAK SAH</h2>
            <p style="font-size:13px;color:#94a3b8;max-width:440px;line-height:1.6;margin-bottom:24px;">
              Sistem Informasi TRANSKEP Pengadilan Agama Indramayu dilindungi Domain Lock. Sistem mendeteksi upaya peniruan / kloning situs pada host: <code>${safeHost}</code>.
            </p>
            <a href="https://sso.pa-indramayu.go.id" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:12px;font-size:13px;font-weight:700;box-shadow:0 10px 15px -3px rgba(79,70,229,0.3);">
              Buka Domain Resmi sso.pa-indramayu.go.id
            </a>
          </div>
        `;
      };
      if (document.body) {
        lockOverlay();
      } else {
        document.addEventListener("DOMContentLoaded", lockOverlay);
      }
      throw new Error("UNAUTHORIZED_DOMAIN_ACCESS");
    }
  } catch (e) {
    if (e.message === "UNAUTHORIZED_DOMAIN_ACCESS") throw e;
  }
})();

// =========================================================================
// SECURITY CONSOLE GUARD: Peringatan Keamanan Siber Resmi Pengadilan Agama Indramayu
// =========================================================================
(function renderCyberWatchBanner() {
  if (typeof window === 'undefined' || window.__TRANSKEP_DEBUG__ !== true) return;
  const headerStyle = "color: #ffffff; background: #dc2626; font-size: 14px; font-weight: 800; padding: 8px 16px; border-radius: 4px; text-shadow: 0 1px 2px rgba(0,0,0,0.5);";
  const bodyStyle = "color: #fca5a5; background: #0f172a; font-size: 11px; font-weight: 600; line-height: 1.6; padding: 10px 14px; border-left: 4px solid #ef4444; border-radius: 0 4px 4px 0; margin-top: 4px; font-family: monospace;";

  console.log("%c🚨 PERINGATAN KEAMANAN SIBER RESMI - PENGADILAN AGAMA INDRAMAYU 🚨", headerStyle);
  console.log(
    "%cPERHATIAN: Sistem Informasi Manajemen & Transparansi Kepegawaian (TRANSKEP) dilindungi secara aktif oleh:\n" +
    "• Google Cloud Fraud Defense / reCAPTCHA Enterprise (Firebase App Check Attestation)\n" +
    "• Google Cloud Platform IAM & Enterprise Perimeter Guard\n" +
    "• Cloud Firestore Immutable Security Rules (Zero-Trust Data Protection)\n" +
    "• Enkripsi Data Transit TLS 1.3 & Anti-Tamper Session Guard\n" +
    "• Domain Lock & Hostname Integrity (sso.pa-indramayu.go.id)\n\n" +
    "DILARANG KERAS melakukan manipulasi memori, injeksi skrip, perubahan LocalStorage (tampering), atau reverse-engineering tanpa izin.\n" +
    "Setiap akses ilegal dan manipulasi sesi dicatat ke Audit Trail dan dapat diproses pidana sesuai UU ITE No. 11 Tahun 2008 Pasal 30, 31, dan 32.",
    bodyStyle
  );
})();

// =========================================================================
// CRYPTOGRAPHIC CHECKSUM & SESSION INTEGRITY GUARD (ANTI-TAMPER LOCALSTORAGE)
// =========================================================================
function computeSecureChecksum(str) {
  const SALT = 'TRANSKEP_PA_INDRAMAYU_SECURE_SALT_2026_#9981';
  const combined = SALT + '::' + str + '::' + SALT;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x811c9dc5, h4 = 0x9e3779b9;
  for (let i = 0; i < combined.length; i++) {
    const ch = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822519);
    h4 = Math.imul(h4 ^ ch, 3266489917);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822519) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489917);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2654435761) ^ Math.imul(h3 ^ (h3 >>> 13), 1597334677);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 1597334677) ^ Math.imul(h4 ^ (h4 >>> 13), 2246822519);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 3266489917) ^ Math.imul(h1 ^ (h1 >>> 13), 2654435761);
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h3 >>> 0).toString(16).padStart(8, '0') +
    (h4 >>> 0).toString(16).padStart(8, '0')
  );
}

// Low-level storage methods referensi murni
const _rawStorageSet = Storage.prototype.setItem;
const _rawStorageRemove = Storage.prototype.removeItem;
const _rawStorageClear = Storage.prototype.clear;

let _isInternalAuthAction = false;
let _activeMemorySession = null;
let _isTamperHandling = false;

const PROTECTED_SESSION_KEYS = [
  'transkep_active_nip',
  'transkep_session_token',
  'transkep_user_role',
  'transkep_session_sig'
];

const SessionIntegrityGuard = {
  SALT: 'TRANSKEP_PA_INDRAMAYU_SECURE_SALT_2026_#9981',

  generateSignature(nip, role, token) {
    if (!nip || !token) return '';
    const cleanNip = String(nip).trim();
    const cleanRole = String(role || 'Pegawai').trim().toLowerCase();
    const cleanToken = String(token).trim();
    const raw = `${cleanNip}:${cleanRole}:${cleanToken}:${this.SALT}`;
    return computeSecureChecksum(raw);
  },

  runInternal(fn) {
    _isInternalAuthAction = true;
    try {
      if (typeof fn === 'function') return fn();
    } finally {
      setTimeout(() => {
        _isInternalAuthAction = false;
      }, 100);
    }
  },

  sealSession(nip, role, token) {
    const prevInternal = _isInternalAuthAction;
    _isInternalAuthAction = true;
    try {
      const cleanNip = String(nip || '').trim();
      const cleanRole = String(role || 'Pegawai').trim();
      const cleanToken = String(token || '').trim();
      const sig = this.generateSignature(cleanNip, cleanRole, cleanToken);

      _activeMemorySession = {
        nip: cleanNip,
        role: cleanRole,
        token: cleanToken,
        sig: sig
      };

      if (sig) {
        _rawStorageSet.call(localStorage, 'transkep_active_nip', cleanNip);
        _rawStorageSet.call(localStorage, 'transkep_user_role', cleanRole);
        _rawStorageSet.call(localStorage, 'transkep_session_token', cleanToken);
        _rawStorageSet.call(localStorage, 'transkep_session_sig', sig);
      }
      return sig;
    } finally {
      _isInternalAuthAction = prevInternal;
    }
  },

  resetSession() {
    _isInternalAuthAction = true;
    _activeMemorySession = null;
    try {
      _rawStorageRemove.call(localStorage, 'transkep_active_nip');
      _rawStorageRemove.call(localStorage, 'transkep_session_token');
      _rawStorageRemove.call(localStorage, 'transkep_user_role');
      _rawStorageRemove.call(localStorage, 'transkep_session_sig');
    } finally {
      setTimeout(() => { _isInternalAuthAction = false; }, 300);
    }
  },

  verify() {
    if (_isTamperHandling || _isInternalAuthAction) return true;

    const nip = localStorage.getItem('transkep_active_nip');
    const token = localStorage.getItem('transkep_session_token');
    const role = localStorage.getItem('transkep_user_role') || '';
    const expectedSig = localStorage.getItem('transkep_session_sig');

    // Jika belum ada sesi aktif sama sekali, lolos verifikasi
    if (!nip && !token && !expectedSig) {
      _activeMemorySession = null;
      return true;
    }

    // Sesi baru dimuat dari tab/refresh: inisialisasi memori sesi jika valid
    if (!_activeMemorySession) {
      // Jika data sesi belum lengkap, jangan picu tampering violation
      if (!nip || !token || !expectedSig) {
        return true;
      }
      const calcSig = this.generateSignature(nip, role, token);
      if (expectedSig !== calcSig) {
        console.warn('[SECURITY] Sesi lokal tidak valid atau signature usang. Membersihkan sesi...');
        this.resetSession();
        return false;
      }
      _activeMemorySession = {
        nip: String(nip).trim(),
        role: String(role).trim(),
        token: String(token).trim(),
        sig: expectedSig
      };
      return true;
    }

    // Jika salah satu kunci utama hilang saat memori sesi sedang aktif
    if (!nip || !token || !expectedSig) {
      this.handleTamperingViolation('Kunci sesi LocalStorage tidak lengkap atau tanda tangan dihapus.');
      return false;
    }

    // Bandingkan secara absolut dengan snapshot memori aktif (toleran case-insensitive pada role)
    const curNip = String(nip).trim();
    const curRole = String(role).trim();
    const curToken = String(token).trim();
    const curSig = String(expectedSig).trim();

    if (curNip !== _activeMemorySession.nip ||
        curRole.toLowerCase() !== _activeMemorySession.role.toLowerCase() ||
        curToken !== _activeMemorySession.token ||
        curSig !== _activeMemorySession.sig) {

      // AUTO-REVERT INSTANT SNAP-BACK: Paksa kembalikan nilai di LocalStorage seketika (0ms)
      _rawStorageSet.call(localStorage, 'transkep_active_nip', _activeMemorySession.nip);
      _rawStorageSet.call(localStorage, 'transkep_user_role', _activeMemorySession.role);
      _rawStorageSet.call(localStorage, 'transkep_session_token', _activeMemorySession.token);
      _rawStorageSet.call(localStorage, 'transkep_session_sig', _activeMemorySession.sig);

      this.handleTamperingViolation('Manipulasi data sesi LocalStorage terdeteksi! (Role/NIP dimodifikasi)');
      return false;
    }

    return true;
  },

  handleTamperingViolation(detail = 'Manipulasi Sesi Terdeteksi!') {
    if (_isTamperHandling) return;
    _isTamperHandling = true;

    console.warn(`%c🚨 [SECURITY VIOLATION] ${detail} Memaksa logout & membersihkan storage...`, 'color: #ef4444; font-weight: bold;');

    // Tampilkan Modal Peringatan Siber Keras & Un-dismissable
    try {
      const overlay = document.createElement('div');
      overlay.id = 'security-violation-overlay';
      overlay.setAttribute('style', 'position:fixed;inset:0;z-index:999999999;background:rgba(15,23,42,0.95);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;font-family:ui-sans-serif,system-ui,sans-serif;padding:20px;');
      overlay.innerHTML = `
        <div style="background:#0f172a;border:2px solid #ef4444;border-radius:24px;padding:32px;max-width:440px;width:100%;text-align:center;color:#ffffff;box-shadow:0 25px 50px -12px rgba(239,68,68,0.5);">
          <div style="font-size:48px;line-height:1;margin-bottom:16px;">🚨</div>
          <h2 style="font-size:20px;font-weight:800;color:#f87171;letter-spacing:0.025em;margin-bottom:8px;">PELANGGARAN KEAMANAN SIBER</h2>
          <p style="font-size:13px;color:#cbd5e1;line-height:1.6;margin-bottom:20px;">Manipulasi sesi LocalStorage terdeteksi! Sistem mendeteksi upaya pengubahan hak akses secara tidak sah.</p>
          <div style="font-size:11px;font-family:monospace;color:#fca5a5;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);padding:10px;border-radius:12px;margin-bottom:20px;">
            Audit Log dicatat • Sesi Anda Dibatalkan
          </div>
          <div style="font-size:12px;color:#94a3b8;">Mengalihkan kembali ke layar login...</div>
        </div>
      `;
      (document.body || document.documentElement).appendChild(overlay);
    } catch(e) {}

    // Catat insiden ke Firestore secara non-blocking (Fire-and-Forget)
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0) {
        firebase.firestore().collection('security_incidents').add({
          waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
          url: String(window.location.href || '').slice(0, 1500),
          userAgent: String(navigator.userAgent || '').slice(0, 480),
          jenis_pelanggaran: 'LOCALSTORAGE_TAMPERING_DETECTED',
          nip: 'SECURITY_SYSTEM',
          detail: String(detail || '').slice(0, 950),
          timestamp: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {});
      }
    } catch(e) {}

    // Hapus seluruh penyimpanan storage
    _isInternalAuthAction = true;
    try {
      _rawStorageClear.call(localStorage);
      _rawStorageClear.call(sessionStorage);
    } catch(e) {}

    setTimeout(() => {
      window.location.reload();
    }, 1500);
  },

  init() {
    // 1. Storage event listener (mendeteksi perubahan antar-tab/jendela)
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.startsWith('transkep_')) {
        this.verify();
      }
    });

    // 2. Interceptor Storage API (Mencegah modifikasi langsung via Console F12 / script injection)
    try {
      Storage.prototype.setItem = function(key, val) {
        if (this === localStorage && PROTECTED_SESSION_KEYS.includes(key)) {
          if (_isInternalAuthAction) {
            return _rawStorageSet.apply(this, arguments);
          }
          if (_activeMemorySession) {
            const sKey = key.replace('transkep_', '');
            // Toleransi jika nilai sama persis dengan memori sesi aktif
            if (sKey === 'user_role' && _activeMemorySession.role && String(val).trim().toLowerCase() === _activeMemorySession.role.toLowerCase()) {
              return _rawStorageSet.apply(this, arguments);
            }
            if (sKey === 'active_nip' && _activeMemorySession.nip && String(val).trim() === _activeMemorySession.nip) {
              return _rawStorageSet.apply(this, arguments);
            }
            if (sKey === 'session_token' && _activeMemorySession.token && String(val).trim() === _activeMemorySession.token) {
              return _rawStorageSet.apply(this, arguments);
            }
            if (sKey === 'session_sig' && _activeMemorySession.sig && String(val).trim() === _activeMemorySession.sig) {
              return _rawStorageSet.apply(this, arguments);
            }

            console.warn(`%c🚨 [SECURITY VIOLATION] Upaya modifikasi console pada '${key}' ditolak!`, 'color: #ef4444; font-weight: bold;');
            const fallbackVal = sKey === 'user_role' ? _activeMemorySession.role :
                                sKey === 'active_nip' ? _activeMemorySession.nip :
                                sKey === 'session_token' ? _activeMemorySession.token :
                                _activeMemorySession.sig;
            if (fallbackVal) {
              _rawStorageSet.call(localStorage, key, fallbackVal);
            }
            SessionIntegrityGuard.handleTamperingViolation(`Injeksi script pada kunci ${key}`);
            return;
          }
        }
        return _rawStorageSet.apply(this, arguments);
      };

      Storage.prototype.removeItem = function(key) {
        if (this === localStorage && PROTECTED_SESSION_KEYS.includes(key)) {
          if (_isInternalAuthAction) {
            return _rawStorageRemove.apply(this, arguments);
          }
          if (_activeMemorySession) {
            console.warn(`%c🚨 [SECURITY VIOLATION] Upaya penghapusan console pada '${key}' ditolak!`, 'color: #ef4444; font-weight: bold;');
            SessionIntegrityGuard.handleTamperingViolation(`Penghapusan kunci ${key}`);
            return;
          }
        }
        return _rawStorageRemove.apply(this, arguments);
      };
    } catch(e) {}

    // 3. Fallback Verification Watchdog (2000ms) - interceptor Storage.prototype & event tetap real-time 0ms
    setInterval(() => {
      this.verify();
    }, 2000);

    // 4. Verifikasi instan saat jendela aktif atau diklik
    window.addEventListener('focus', () => this.verify());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.verify();
    });
    window.addEventListener('click', () => this.verify(), true);
  }
};
window.SessionIntegrityGuard = SessionIntegrityGuard;
window._setInternalAuthAction = function(val) { _isInternalAuthAction = !!val; };

// Jalankan inisialisasi integritas sesi seketika
try {
  SessionIntegrityGuard.verify();
  SessionIntegrityGuard.init();
} catch(e) {}

// =========================================================================
// ANTI-XSS & GLOBAL INPUT SANITIZATION ENGINE
// =========================================================================
window.sanitizeInput = function(val) {
  if (typeof val !== 'string') return val;
  return val
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/data\s*:\s*text\/html/gi, '')
    .trim();
};
window.sanitizeTranskepInput = window.sanitizeInput;

window.escapeHtml = function(str) {
  if (typeof str !== 'string') return str;
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return str.replace(/[&<>"']/g, m => map[m]);
};

window.escHtml = function(val) {
  if (val === null || val === undefined) return '';
  return window.escapeHtml(String(val));
};

window.sanitizeUiHtml = function(str) {
  if (str === null || str === undefined) return '';
  const escaped = window.escapeHtml(String(str));
  return escaped
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/&lt;(\/?(b|strong|i|em|u))&gt;/gi, (_, tag) => '<' + tag.toLowerCase() + '>')
    .replace(/&lt;span\s+class=(?:&#039;|&quot;)([a-zA-Z0-9\s\-_:/\[\]\.]+)(?:&#039;|&quot;)&gt;/gi, (_, cls) => '<span class="' + cls + '">')
    .replace(/&lt;span&gt;/gi, '<span>')
    .replace(/&lt;\/span&gt;/gi, '</span>');
};

// =========================================================================
// FILE: core.js (TRANSKEP Web Core Controller)
// DESKRIPSI: State Management, Autentikasi Login, Routing Menu, Notifikasi & Modals
// ENGINE: TRANSKEP Core v1.0.0 
// =========================================================================

console.log("🚀 TRANSKEP: Menginisialisasi sistem TRANSKEP core.js...");

let savedProfile = null;
try {
  const rawProfile = localStorage.getItem('transkep_user_profile') || localStorage.getItem('transkep_user');
  if (rawProfile) savedProfile = JSON.parse(rawProfile);
} catch(e) {}

let state = (typeof Vue !== 'undefined' && Vue.reactive) ? Vue.reactive({
  user: savedProfile,
  usersList: [],
  cutiLogs: [],
  jobdesList: [],
  skList: [],
  skAckList: [],
  kinerjaList: [],
  sopList: [],
  sopAckList: [],
  stList: [],
  masterKinerjaList: [],
  ikLogs: [],
  ipLogs: [],
  wfhLogs: [],
  currentMenu: 'dashboard',
  rendered: {},
  pendingPkpCount: 0,
  isBgSyncDone: false
}) : {
  user: savedProfile,
  usersList: [],
  cutiLogs: [],
  jobdesList: [],
  skList: [],
  skAckList: [],
  kinerjaList: [],
  sopList: [],
  sopAckList: [],
  stList: [],
  masterKinerjaList: [],
  ikLogs: [],
  ipLogs: [],
  wfhLogs: [],
  currentMenu: 'dashboard',
  rendered: {},
  pendingPkpCount: 0,
  isBgSyncDone: false
};

// Mengekspos state ke window global
window.state = state;
window.vueState = state;

const isGoogleEnv = (typeof google !== 'undefined' && google.script);

document.addEventListener("DOMContentLoaded", () => {
  console.log("🚀 TRANSKEP: Halaman berhasil dimuat (DOMContentLoaded).");

  document.body.style.display = '';
  document.body.classList.remove('hidden');
  try {
    const activeNip = localStorage.getItem('transkep_active_nip');
    const sessionToken = localStorage.getItem('transkep_session_token');
    if (activeNip && sessionToken) {
      if (!state.user) {
        try {
          const rawProfile = localStorage.getItem('transkep_user_profile') || localStorage.getItem('transkep_user');
          if (rawProfile) {
            state.user = JSON.parse(rawProfile);
            if (window.vueState) window.vueState.user = state.user;
          }
        } catch(e) {}
      }

      // TRANSKEP: Rehidrasi instan 0ms cache data absensi & peringatan
      try {
        const rawUsers = localStorage.getItem('transkep_users_cache');
        if (rawUsers) {
          state.usersList = JSON.parse(rawUsers);
          if (window.vueState) window.vueState.usersList = state.usersList;
        }
        const rawDash = localStorage.getItem('transkep_dashboard_cache');
        if (rawDash) {
          const cached = JSON.parse(rawDash);
          state.cutiLogs = cached.cutiLogs || [];
          state.stList = cached.stList || [];
          state.ipLogs = cached.ipLogs || [];
          state.ikLogs = cached.ikLogs || [];
          state.wfhLogs = cached.wfhLogs || [];
          state.isBgSyncDone = true;
          if (window.vueState) {
            window.vueState.cutiLogs = state.cutiLogs;
            window.vueState.stList = state.stList;
            window.vueState.ipLogs = state.ipLogs;
            window.vueState.ikLogs = state.ikLogs;
            window.vueState.wfhLogs = state.wfhLogs;
            window.vueState.isBgSyncDone = true;
          }
      if (typeof updateSyncStatus === 'function') updateSyncStatus('live');
        }
      } catch(e) {}
      toggleAppVisibility(true);

      if (state.user && typeof renderGlobalHeader === 'function') {
        renderGlobalHeader();
      }
      initNavigationAccess();

      const lastMenu = localStorage.getItem('transkep_last_menu') || 'dashboard';
      if (typeof switchMenu === 'function') {
        switchMenu(lastMenu);
      }
      // Pulihkan Firebase Custom Token Auth sebelum sync listener Realtime aktif
      if (typeof restoreFirebaseAuthSession_ === 'function') {
        restoreFirebaseAuthSession_(activeNip, sessionToken);
      }
      // Zero-Flicker Refresh: Langsung render dari cache lokal, background revalidation tanpa blocking spinner
      syncAllServerData(true);
    } else {
      toggleAppVisibility(false);
    }
  } catch (e) {
    console.error("❌ TRANSKEP Error Inisialisasi:", e);
    toggleAppVisibility(false);
  }
});

function toggleAppVisibility(isLoggedIn, animate) {
  const rootEl = document.documentElement;
  let loginSec = document.getElementById('login-section');
  let appCont = document.getElementById('app-container');
  const loader = document.getElementById('global-loader');

  const mobTop = document.getElementById('mobile-top-bar');
  const mobBottom = document.getElementById('mobile-bottom-nav');

  if (loader) {
    loader.classList.add('loader-hidden', 'hidden', 'opacity-0', 'pointer-events-none');
    loader.style.setProperty('display', 'none', 'important');
    rootEl.classList.add('app-loaded');
  }

  if (!loginSec) {
    const passInput = document.querySelector('input[type="password"]');
    if (passInput) loginSec = passInput.closest('div.min-h-screen') || (passInput.closest('form') && passInput.closest('form').parentElement && passInput.closest('form').parentElement.parentElement);
  }
  if (!appCont) {
    appCont = document.getElementById('main-content') || document.querySelector('main');
    if (appCont && appCont.tagName === 'MAIN') appCont = appCont.parentElement;
  }

  if (isLoggedIn) {
    rootEl.classList.add('app-authenticated');
    rootEl.classList.remove('app-unauthenticated');
    if (typeof window.setParticlesPaused === 'function') window.setParticlesPaused(false);

    if (typeof IdleTimeoutGuard !== 'undefined') {
      IdleTimeoutGuard.start();
    }

    if (animate && loginSec && appCont) {
      loginSec.classList.add('auth-fade-out');
      appCont.classList.remove('hidden');
      appCont.style.display = '';
      appCont.classList.add('app-fade-in');
      if (mobTop) { 
        mobTop.classList.remove('hidden'); 
        mobTop.removeAttribute('v-cloak');
        mobTop.classList.add('app-fade-in'); 
      }
      if (mobBottom) { 
        mobBottom.classList.remove('hidden'); 
        mobBottom.classList.add('app-fade-in'); 
      }
      if (typeof updateMobileProfileUI === 'function') updateMobileProfileUI();

      setTimeout(() => {
        loginSec.classList.add('hidden');
        loginSec.style.display = 'none';
        loginSec.classList.remove('auth-fade-out');
        appCont.classList.remove('app-fade-in');
        if (mobTop) mobTop.classList.remove('app-fade-in');
        if (mobBottom) mobBottom.classList.remove('app-fade-in');
      }, 350);
    } else {
      if (loginSec) { loginSec.classList.add('hidden'); loginSec.style.display = 'none'; }
      if (appCont) { appCont.classList.remove('hidden'); appCont.style.display = ''; }
      if (mobTop) { 
        mobTop.classList.remove('hidden'); 
        mobTop.removeAttribute('v-cloak');
      }
      if (mobBottom) { mobBottom.classList.remove('hidden'); }
      if (typeof updateMobileProfileUI === 'function') updateMobileProfileUI();
    }
  } else {
    rootEl.classList.remove('app-authenticated');
    rootEl.classList.add('app-unauthenticated');
    if (typeof window.setParticlesPaused === 'function') window.setParticlesPaused(false);

    if (typeof IdleTimeoutGuard !== 'undefined') {
      IdleTimeoutGuard.stop();
    }

    if (typeof resetLoginFormUI === 'function') {
      resetLoginFormUI({ clearValues: false });
    }

    if (animate && loginSec && appCont) {
      appCont.classList.add('auth-fade-out');
      setTimeout(() => {
        if (appCont) { appCont.classList.add('hidden'); appCont.style.display = 'none'; appCont.classList.remove('auth-fade-out'); }
        if (mobTop) { mobTop.classList.add('hidden'); }
        if (mobBottom) { mobBottom.classList.add('hidden'); }
        if (loginSec) {
          loginSec.classList.remove('hidden');
          loginSec.style.display = '';
          loginSec.classList.add('app-fade-in');
          setTimeout(() => loginSec.classList.remove('app-fade-in'), 350);
        }
      }, 250);
    } else {
      if (loginSec) { loginSec.classList.remove('hidden'); loginSec.style.display = ''; }
      if (appCont) { appCont.classList.add('hidden'); appCont.style.display = 'none'; }
      if (mobTop) { mobTop.classList.add('hidden'); }
      if (mobBottom) { mobBottom.classList.add('hidden'); }
    }
  }
}

// =========================================================================
// SESSION IDLE TIMEOUT GUARD (TAHAP 58)
// Auto-Logout 13 Menit saat Inaktif + Modal Peringatan 120 Detik (TAHAP 76)
// =========================================================================
const IdleTimeoutGuard = {
  IDLE_LIMIT_MS: 13 * 60 * 1000,    // 13 Menit (780.000 ms)
  WARNING_BEFORE_MS: 2 * 60 * 1000, // Peringatan 2 Menit (120.000 ms) sebelum logout
  STORAGE_KEY_LAST_ACTIVE: 'transkep_last_active_time',

  _checkInterval: null,
  _isWarningShown: false,
  _listenersAttached: false,
  _lastThrottledUpdate: 0,
  _boundActivityHandler: null,

  isUserLoggedIn() {
    try {
      const nip = localStorage.getItem('transkep_active_nip');
      const token = localStorage.getItem('transkep_session_token');
      return !!(nip && token);
    } catch (e) {
      return false;
    }
  },

  getLastActiveTime() {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY_LAST_ACTIVE);
      const val = stored ? parseInt(stored, 10) : 0;
      return val > 0 ? val : Date.now();
    } catch (e) {
      return Date.now();
    }
  },

  recordActivity() {
    if (!this.isUserLoggedIn()) return;
    const now = Date.now();
    // Throttle pembaruan timestamp agar tidak membebani browser (maksimal sekali per 1 detik)
    if (now - this._lastThrottledUpdate < 1000) return;
    this._lastThrottledUpdate = now;

    try {
      localStorage.setItem(this.STORAGE_KEY_LAST_ACTIVE, String(now));
    } catch (e) {}

    // Jika peringatan belum muncul dan ada aktivitas biasa, pastikan modal tertutup
    if (!this._isWarningShown) {
      this.hideWarningModal();
    }
  },

  resetTimer() {
    const now = Date.now();
    this._lastThrottledUpdate = now;
    try {
      localStorage.setItem(this.STORAGE_KEY_LAST_ACTIVE, String(now));
    } catch (e) {}
    this.hideWarningModal();
  },

  ensureModalInDOM() {
    let modal = document.getElementById('modalIdleWarning');
    if (!modal) {
      const wrapper = document.createElement('div');
      wrapper.id = 'modalIdleWarning';
      wrapper.className = 'fixed inset-0 z-[99999] hidden items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-fade-in';
      wrapper.style.display = 'none';
      wrapper.innerHTML = `
        <div class="glass border border-amber-500/30 bg-slate-900/95 rounded-2xl w-full max-w-sm flex flex-col shadow-2xl overflow-hidden text-center p-6 relative">
          <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-2xl shadow-lg shadow-amber-500/10">
            <i class="fa-solid fa-hourglass-half fa-spin-pulse"></i>
          </div>
          <h3 class="text-base font-bold text-white mb-1 tracking-wide">Sesi Segera Berakhir</h3>
          <p class="text-xs text-slate-400 leading-relaxed mb-4">
            Tidak ada aktivitas terdeteksi. Demi keamanan data kepegawaian, akun Anda akan keluar otomatis dalam:
          </p>
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl py-3 px-4 mb-5 shadow-inner flex items-center justify-center gap-2">
            <span id="idleCountdownSeconds" class="text-2xl font-black text-amber-400 font-mono tracking-tight">120</span>
            <span class="text-xs font-semibold text-slate-400 uppercase tracking-wider">Detik</span>
          </div>
          <div class="flex flex-col sm:flex-row gap-2.5">
            <button type="button" id="btnIdleKeepActive" class="flex-1 py-2.5 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2">
              <i class="fa-solid fa-rotate-right"></i> Tetap Masuk
            </button>
            <button type="button" id="btnIdleImmediateLogout" class="py-2.5 px-4 bg-slate-800/80 hover:bg-rose-500/20 hover:text-rose-400 text-slate-400 font-semibold text-xs rounded-xl border border-slate-700/50 hover:border-rose-500/30 transition-all">
              Keluar Sekarang
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(wrapper);
      this.bindModalButtons();
    } else {
      this.bindModalButtons();
    }
  },

  bindModalButtons() {
    const btnKeep = document.getElementById('btnIdleKeepActive');
    const btnLogout = document.getElementById('btnIdleImmediateLogout');

    if (btnKeep && !btnKeep.dataset.idleBound) {
      btnKeep.dataset.idleBound = 'true';
      btnKeep.addEventListener('click', (e) => {
        e.preventDefault();
        this.resetTimer();
        if (typeof showNotify === 'function') {
          showNotify("Sesi Diperpanjang", "Aktivitas Anda telah dikonfirmasi.", "info");
        }
      });
    }

    if (btnLogout && !btnLogout.dataset.idleBound) {
      btnLogout.dataset.idleBound = 'true';
      btnLogout.addEventListener('click', (e) => {
        e.preventDefault();
        this.stop();
        if (typeof handleLogout === 'function') {
          handleLogout();
        }
      });
    }
  },

  showWarningModal(remainingSeconds) {
    this._isWarningShown = true;
    this.ensureModalInDOM();
    const modal = document.getElementById('modalIdleWarning');
    const countdownEl = document.getElementById('idleCountdownSeconds');
    
    if (modal) {
      modal.classList.remove('hidden');
      modal.style.display = 'flex';
    }
    if (countdownEl) {
      countdownEl.textContent = String(remainingSeconds);
    }
  },

  hideWarningModal() {
    this._isWarningShown = false;
    const modal = document.getElementById('modalIdleWarning');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
  },

  isExemptRole() {
    try {
      const storedRole = localStorage.getItem('transkep_user_role') || '';
      const stateRole = (typeof state !== 'undefined' && state.user && state.user.role) ? state.user.role : '';
      const r = (storedRole || stateRole || '').toLowerCase().trim();
      // TAHAP 76: Seluruh role (Admin, Operator, Pegawai) diproteksi idle timeout 13 menit
      return false;
    } catch (e) {
      return false;
    }
  },

  checkIdleStatus() {
    if (!this.isUserLoggedIn() || this.isExemptRole()) {
      this.stop();
      return;
    }

    const now = Date.now();
    const lastActive = this.getLastActiveTime();
    const elapsed = now - lastActive;
    const warningThreshold = this.IDLE_LIMIT_MS - this.WARNING_BEFORE_MS; // 11 Menit (Peringatan muncul di menit ke-11)

    if (elapsed >= this.IDLE_LIMIT_MS) {
      // Waktu habis -> Paksa logout
      this.handleTimeoutLogout();
    } else if (elapsed >= warningThreshold) {
      // Sisa waktu hitung mundur (2 menit terakhir)
      const remainingSeconds = Math.max(0, Math.ceil((this.IDLE_LIMIT_MS - elapsed) / 1000));
      this.showWarningModal(remainingSeconds);
    } else {
      if (this._isWarningShown) {
        this.hideWarningModal();
      }
    }
  },

  handleTimeoutLogout() {
    this.stop();
    if (typeof handleLogout === 'function') {
      handleLogout();
    }
    setTimeout(() => {
      if (typeof showNotify === 'function') {
        showNotify(
          "Sesi Berakhir",
          "Anda telah keluar otomatis demi keamanan karena tidak ada aktivitas selama 13 menit.",
          "warning"
        );
      }
    }, 400);
  },

  start() {
    if (!this.isUserLoggedIn()) return;
    if (this.isExemptRole()) {
      // Role Admin & Operator bebas inaktif tanpa pemutusan sesi
      this.stop();
      return;
    }
    this.stop(); // Bersihkan instance timer sebelumnya jika ada

    // WAJIB: Selalu segarkan waktu aktivitas ke waktu saat ini (Date.now())
    // saat sesi dimulai untuk mencegah kick instan dari residu waktu lama
    const now = Date.now();
    this._lastThrottledUpdate = now;
    try {
      localStorage.setItem(this.STORAGE_KEY_LAST_ACTIVE, String(now));
    } catch (e) {}

    this.attachEventListeners();
    this.ensureModalInDOM();

    // Loop interval 1 detik untuk memantau waktu inaktif & update detik hitung mundur
    this._checkInterval = setInterval(() => {
      this.checkIdleStatus();
    }, 1000);
  },

  stop() {
    if (this._checkInterval) {
      clearInterval(this._checkInterval);
      this._checkInterval = null;
    }
    this.hideWarningModal();
    this.detachEventListeners();
    try {
      localStorage.removeItem(this.STORAGE_KEY_LAST_ACTIVE);
    } catch (e) {}
  },

  attachEventListeners() {
    if (this._listenersAttached) return;
    this._boundActivityHandler = () => this.recordActivity();

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach(evt => {
      window.addEventListener(evt, this._boundActivityHandler, { passive: true });
    });
    this._listenersAttached = true;
  },

  detachEventListeners() {
    if (!this._listenersAttached || !this._boundActivityHandler) return;
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach(evt => {
      window.removeEventListener(evt, this._boundActivityHandler);
    });
    this._listenersAttached = false;
  },

  init() {
    if (this.isUserLoggedIn() && !this.isExemptRole()) {
      this.start();
    }
  }
};
window.IdleTimeoutGuard = IdleTimeoutGuard;
try {
  IdleTimeoutGuard.init();
} catch (e) {}

// =========================================================================
// ANTI-BRUTE FORCE & LOGIN RATE LIMITER (TAHAP 56)
// =========================================================================
const LoginRateLimiter = {
  MAX_ATTEMPTS: 3,
  LOCKOUT_DURATION_MS: 60 * 1000, // 60 Detik
  STORAGE_KEY_ATTEMPTS: 'transkep_login_fail_count',
  STORAGE_KEY_LOCKED_UNTIL: 'transkep_login_lock_until',
  _tickerTimer: null,

  getFailedAttempts() {
    try {
      return parseInt(localStorage.getItem(this.STORAGE_KEY_ATTEMPTS) || '0', 10);
    } catch (e) {
      return 0;
    }
  },

  getLockedUntil() {
    try {
      return parseInt(localStorage.getItem(this.STORAGE_KEY_LOCKED_UNTIL) || '0', 10);
    } catch (e) {
      return 0;
    }
  },

  isLocked() {
    return this.getLockedUntil() > Date.now();
  },

  getRemainingSeconds() {
    const lockedUntil = this.getLockedUntil();
    const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  },

  recordFailedAttempt() {
    let attempts = this.getFailedAttempts() + 1;
    localStorage.setItem(this.STORAGE_KEY_ATTEMPTS, String(attempts));

    if (attempts >= this.MAX_ATTEMPTS) {
      const lockUntil = Date.now() + this.LOCKOUT_DURATION_MS;
      localStorage.setItem(this.STORAGE_KEY_LOCKED_UNTIL, String(lockUntil));
      this.startCountdown();
      showNotify(
        "Akses Terkunci",
        "Terlalu banyak percobaan. Silakan tunggu 60 detik.",
        "error"
      );

      // Audit Log Otomatis ke Firestore
      try {
        if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0) {
          firebase.firestore().collection('security_incidents').add({
            waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
            url: String(window.location.href || '').slice(0, 1500),
            userAgent: String(navigator.userAgent || '').slice(0, 480),
            jenis_pelanggaran: 'RATE_LIMIT_LOCKOUT',
            nip: 'SECURITY_SYSTEM',
            detail: 'Login gagal 3 kali. Cooldown 60 detik.',
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
          }).catch(() => {});
        }
      } catch (e) {}
      return true;
    } else {
      showNotify(
        "Login Gagal",
        "NIP atau kata sandi salah. Sisa " + (this.MAX_ATTEMPTS - attempts) + " kesempatan.",
        "warning"
      );
      return false;
    }
  },

  reset() {
    try {
      localStorage.removeItem(this.STORAGE_KEY_ATTEMPTS);
      localStorage.removeItem(this.STORAGE_KEY_LOCKED_UNTIL);
    } catch (e) {}
    if (this._tickerTimer) {
      clearInterval(this._tickerTimer);
      this._tickerTimer = null;
    }
  },

  startCountdown() {
    if (this._tickerTimer) clearInterval(this._tickerTimer);

    const updateUI = () => {
      const remaining = this.getRemainingSeconds();
      const btn = document.getElementById('btnLoginSubmit');
      const passInput = document.getElementById('loginPass');

      if (remaining > 0) {
        if (btn) {
          btn.disabled = true;
          btn.classList.add('opacity-60', 'cursor-not-allowed');
          btn.innerHTML = `<i class="fa-solid fa-clock mr-2 text-rose-400"></i><span>Tunggu (${remaining}s)</span>`;
        }
        if (passInput) passInput.disabled = true;
      } else {
        // Cooldown selesai, buka kembali form login
        this.reset();
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('opacity-60', 'cursor-not-allowed');
          btn.innerHTML = `Masuk Aplikasi <i class="fa-solid fa-arrow-right-to-bracket transition-transform duration-300 group-hover:translate-x-1"></i>`;
        }
        if (passInput) {
          passInput.disabled = false;
          passInput.focus();
        }
        showNotify("Info", "Silakan coba masuk kembali.", "info");
      }
    };

    updateUI();
    this._tickerTimer = setInterval(updateUI, 1000);
  },

  init() {
    if (this.isLocked()) {
      this.startCountdown();
    }
  }
};
window.LoginRateLimiter = LoginRateLimiter;
try {
  LoginRateLimiter.init();
} catch (e) {}

function resetLoginFormUI(options) {
  const shouldClear = Boolean(options && options.clearValues);
  window._isLoggingIn = false;
  if (typeof LoginRateLimiter !== 'undefined' && LoginRateLimiter.isLocked()) {
    LoginRateLimiter.startCountdown();
    return;
  }

  const btnSubmit = document.getElementById('btnLoginSubmit') || (document.getElementById('loginForm') && document.getElementById('loginForm').querySelector('button[type="submit"]'));
  if (btnSubmit) {
    btnSubmit.disabled = false;
    btnSubmit.classList.remove('opacity-60', 'cursor-not-allowed');
    btnSubmit.innerHTML = 'Masuk Aplikasi <i class="fa-solid fa-arrow-right-to-bracket transition-transform duration-300 group-hover:translate-x-1"></i>';
  }
  const passInput = document.getElementById('loginPass');
  if (passInput) {
    passInput.disabled = false;
    if (shouldClear) {
      passInput.value = '';
    }
  }
  const nipInput = document.getElementById('loginNip');
  const rememberCheckbox = document.getElementById('rememberMe');
  const isRemembered = localStorage.getItem('transkep_remember_me') === 'true';
  const rememberedNip = localStorage.getItem('transkep_remember_nip') || '';

  if (rememberCheckbox) {
    rememberCheckbox.checked = isRemembered;
  }

  if (nipInput) {
    if (shouldClear) {
      if (isRemembered && rememberedNip) {
        nipInput.value = rememberedNip;
        if (passInput) setTimeout(() => passInput.focus(), 150);
      } else {
        nipInput.value = '';
        setTimeout(() => nipInput.focus(), 150);
      }
    } else if (isRemembered && rememberedNip && !nipInput.value) {
      nipInput.value = rememberedNip;
    }
  }
}
window.resetLoginFormUI = resetLoginFormUI;

function handleLogin(event) {
  if (event) {
    event.preventDefault();
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }

  if (window._isLoggingIn) return;

  if (typeof LoginRateLimiter !== 'undefined' && LoginRateLimiter.isLocked()) {
    const sec = LoginRateLimiter.getRemainingSeconds();
    showNotify("Akses Terkunci", `Silakan tunggu ${sec} detik lagi.`, "warning");
    LoginRateLimiter.startCountdown();
    return;
  }

  let nipInput = document.getElementById('loginNip');
  let passInput = document.getElementById('loginPass');
  if (!nipInput || !passInput) {
    nipInput = document.querySelector('input[type="text"], input[type="number"]');
    passInput = document.querySelector('input[type="password"]');
  }
  if (!nipInput || !passInput) return;

  const nip = nipInput.value.trim();
  const pass = passInput.value.trim();

  if (!nip || !pass) {
    showNotify("Perhatian", "NIP dan Kata Sandi wajib diisi!", "error");
    return;
  }

  const btnSubmit = document.getElementById('btnLoginSubmit') || (document.getElementById('loginForm') && document.getElementById('loginForm').querySelector('button[type="submit"]'));
  const originalBtnHtml = btnSubmit ? btnSubmit.innerHTML : '';

  window._isLoggingIn = true;
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i><span>Memverifikasi...</span>';
  }

  const resetBtn = () => {
    window._isLoggingIn = false;
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = originalBtnHtml;
    }
  };

  // Timeout Pengaman (Anti-Stuck): Pulihkan tombol jika koneksi jaringan tertunda > 20 detik
  let loginTimeout = setTimeout(() => {
    resetBtn();
    showNotify("Koneksi Lambat", "Respon server membutuhkan waktu lebih lama. Silakan periksa jaringan dan coba lagi.", "warning");
  }, 20000);

  const handleSuccess = function (response) {
    if (loginTimeout) clearTimeout(loginTimeout);
    if (response && (response.status === 'success' || response.status === 'UPDATED')) {
      const applyLoginSuccess = () => {
        if (typeof LoginRateLimiter !== 'undefined') {
          LoginRateLimiter.reset();
        }
        if (response.version) {
          localStorage.setItem('TRANSKEP_DATA_VERSION', response.version);
        }
        if (btnSubmit) {
          btnSubmit.innerHTML = '<i class="fa-solid fa-circle-check mr-2 text-emerald-400"></i><span>Berhasil!</span>';
        }
        // Kunci & Segel Sesi Terlebih Dahulu (Atomic Sealing via Raw Storage)
        if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.sealSession === 'function') {
          SessionIntegrityGuard.sealSession(response.data.nip, response.data.role || '', response.token);
        } else {
          localStorage.setItem('transkep_active_nip', response.data.nip);
          localStorage.setItem('transkep_session_token', response.token);
          localStorage.setItem('transkep_user_role', response.data.role || '');
        }

        // Simpan Data Profil Pengguna
        localStorage.setItem('transkep_user_nama', response.data.nama || '');
        try {
          localStorage.setItem('transkep_user_profile', JSON.stringify(response.data));
          localStorage.setItem('transkep_user', JSON.stringify(response.data));
        } catch (e) {
          console.warn("Gagal menyimpan transkep_user_profile ke localStorage:", e);
        }
        // Zero-Leakage: Bersihkan input kata sandi dari memori DOM
        if (passInput) passInput.value = '';

        window.vueState.user = response.data;
        if (typeof state !== 'undefined') state.user = response.data;
        if (typeof window.TranskepFirebase !== 'undefined' && typeof window.TranskepFirebase.authenticateWithCustomToken === 'function') {
          window.TranskepFirebase.authenticateWithCustomToken(response.firebase_custom_token || null, {
            nip: response.data.nip,
            role: response.data.role || '',
            authError: response.firebase_custom_token ? '' : 'Server verifyLogin tidak mengembalikan firebase_custom_token (periksa FIREBASE_SERVICE_ACCOUNT_JSON & versi deploy Apps Script).'
          });
        }
        if (typeof renderGlobalHeader === 'function') {
          renderGlobalHeader();
        }
        initNavigationAccess();

        const isTemporary = !!(response.must_change_password || (typeof pass === 'string' && /^TR-[A-Z0-9]{6,12}$/.test(pass.trim())));
        if (isTemporary) {
          // H4: Simpan password sementara HANYA di memori (tidak pernah di localStorage)
          window._memForceChangePassword = pass.trim();
          setTimeout(() => {
            if (typeof window.openChangePasswordModal === 'function') {
              window.openChangePasswordModal(window._memForceChangePassword, true);
            }
          }, 300);
        }

        // Tangani status Ingatkan Saya (Remember Me - Simpan NIP saja secara aman)
        const rememberCheckbox = document.getElementById('rememberMe');
        if (rememberCheckbox && rememberCheckbox.checked) {
          localStorage.setItem('transkep_remember_me', 'true');
          localStorage.setItem('transkep_remember_nip', response.data.nip);
        } else {
          localStorage.removeItem('transkep_remember_me');
          localStorage.removeItem('transkep_remember_nip');
        }

        // TAHAP 78: Rehidrasi Instan Memori dari Cache Lokal (0ms UI Response)
        try {
          const rawUsers = localStorage.getItem('transkep_users_cache');
          if (rawUsers && (!state.usersList || state.usersList.length === 0)) {
            state.usersList = JSON.parse(rawUsers);
            if (window.vueState) window.vueState.usersList = state.usersList;
          }
          const rawDash = localStorage.getItem('transkep_dashboard_cache');
          if (rawDash) {
            const cached = JSON.parse(rawDash);
            if (!state.cutiLogs || state.cutiLogs.length === 0) state.cutiLogs = cached.cutiLogs || [];
            if (!state.stList || state.stList.length === 0) state.stList = cached.stList || [];
            if (!state.ipLogs || state.ipLogs.length === 0) state.ipLogs = cached.ipLogs || [];
            if (!state.ikLogs || state.ikLogs.length === 0) state.ikLogs = cached.ikLogs || [];
            if (!state.wfhLogs || state.wfhLogs.length === 0) state.wfhLogs = cached.wfhLogs || [];
            state.isBgSyncDone = true;
            if (window.vueState) {
              window.vueState.cutiLogs = state.cutiLogs;
              window.vueState.stList = state.stList;
              window.vueState.ipLogs = state.ipLogs;
              window.vueState.ikLogs = state.ikLogs;
              window.vueState.wfhLogs = state.wfhLogs;
              window.vueState.isBgSyncDone = true;
            }
          }
        } catch(e) {
          console.warn("Rehidrasi cache saat login gagal:", e);
        }

        // TAHAP 78: Segera set currentUser pada instance Vue Dashboard dan render view
        if (window.vmDashboard) {
          window.vmDashboard.currentUser = response.data;
          if (typeof window.vmDashboard.syncFromGlobal === 'function') {
            window.vmDashboard.syncFromGlobal(state);
          }
        }
        if (typeof renderDashboardView === 'function') {
          renderDashboardView();
        }

        // Transisi sinematik halus & Force Fresh Sync dari server saat login pertama kali
        toggleAppVisibility(true, true);
        const hasCache = !!(state.usersList && state.usersList.length > 0);
        syncAllServerData(hasCache ? true : false, true);
        window._isLoggingIn = false;
        showNotify("Login Berhasil", `Selamat datang kembali, ${response.data.nama}`, "success");
      };

      if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.runInternal === 'function') {
        SessionIntegrityGuard.runInternal(applyLoginSuccess);
      } else {
        applyLoginSuccess();
      }
    } else {
      resetBtn();
      if (typeof LoginRateLimiter !== 'undefined') {
        LoginRateLimiter.recordFailedAttempt();
      }
      showNotify("Akses Ditolak", response ? response.message : "Tidak ada respon server", "error");
    }
  };

  const handleFailure = function (error) {
    if (loginTimeout) clearTimeout(loginTimeout);
    resetBtn();
    // Gangguan jaringan/server tidak dihitung sebagai percobaan salah sandi (anti false-lockout)
    showNotify("Error Server", (error && error.message) ? error.message : "Gagal menghubungi server", "error");
  };

  if (typeof TranskepAPI !== 'undefined' && typeof TranskepAPI.call === 'function') {
    TranskepAPI.call('verifyLogin', nip, pass)
      .then(handleSuccess)
      .catch(handleFailure);
  } else if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(handleSuccess)
      .withFailureHandler(handleFailure)
      .verifyLogin(nip, pass);
  } else {
    resetBtn();
    showNotify("Error", "Koneksi server tidak terdeteksi", "error");
  }
}

function handleLogout() {
  if (typeof IdleTimeoutGuard !== 'undefined') {
    IdleTimeoutGuard.stop();
  }

  const activeNip = localStorage.getItem('transkep_active_nip');
  const sessionToken = localStorage.getItem('transkep_session_token');

  if (activeNip && sessionToken) {
    try {
      google.script.run.logoutSession(activeNip, sessionToken);
    } catch (err) {
      console.warn("Server logout trigger error:", err);
    }
  }

  const _purgeAllTranskepStorage = () => {
    window._memForceChangePassword = '';
    const keepKeys = { transkep_theme: true, transkep_active_build: true };
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && !keepKeys[k] && (/^transkep_/i.test(k) || /^TRANSKEP_/i.test(k))) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => {
      try { localStorage.removeItem(k); } catch (e) {}
    });
  };

  if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.runInternal === 'function') {
    SessionIntegrityGuard.runInternal(() => {
      if (typeof SessionIntegrityGuard.resetSession === 'function') {
        SessionIntegrityGuard.resetSession();
      }
      _purgeAllTranskepStorage();
    });
  } else {
    if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.resetSession === 'function') {
      SessionIntegrityGuard.resetSession();
    }
    _purgeAllTranskepStorage();
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ action: 'clearDynamicCaches' });
    }
  } catch (eSw) {}

  if (typeof window.TranskepFirebase !== 'undefined' && typeof window.TranskepFirebase.signOutFirebase === 'function') {
    window.TranskepFirebase.signOutFirebase();
  }

  window.vueState.currentMenu = 'dashboard';
  window.vueState.user = null;
  if (typeof state !== 'undefined') state.user = null;
  window._syncedAvatarNipInSession = '';
  if (window.vmGlobalHeader) window.vmGlobalHeader.userAvatar = '';
  if (window.vmMobileNav) window.vmMobileNav.userAvatar = '';
  window.vueState.rendered = {};
  window.vueState.isBgSyncDone = false;
  initNavigationAccess();

  // Reset status tombol login ke 'Masuk Aplikasi' & pulihkan NIP jika Ingatkan Saya aktif
  if (typeof resetLoginFormUI === 'function') {
    resetLoginFormUI({ clearValues: true });
  }

  toggleAppVisibility(false);
  showNotify("Sesi Berakhir", "Anda telah berhasil keluar dari sistem.", "success");
}

// =========================================================
// NON-BLOCKING SYNC STATUS BADGE (TAHAP 1)
// =========================================================
// =========================================================
// SMART DOM DIFFING & TABLE PATCHING HELPER (TAHAP 3)
// =========================================================
// =========================================================
// OPTIMISTIC UI MUTATION RUNNER (TAHAP 4)
// =========================================================
window._transkepPendingMutations = window._transkepPendingMutations || 0;
window._transkepMutationEpoch = window._transkepMutationEpoch || 0;

window.beginOptimisticMutation = function() {
  window._transkepPendingMutations = (window._transkepPendingMutations || 0) + 1;
  window._transkepMutationEpoch = (window._transkepMutationEpoch || 0) + 1;
  return window._transkepMutationEpoch;
};

window.endOptimisticMutation = function(didMutate) {
  window._transkepPendingMutations = Math.max(0, (window._transkepPendingMutations || 1) - 1);
  if (didMutate !== false) {
    window._transkepMutationEpoch = (window._transkepMutationEpoch || 0) + 1;
  }
};

window.persistPermohonanLocalCache = function() {
  try {
    const s = window.vueState || window.state;
    if (!s) return;
    localStorage.setItem('transkep_dashboard_cache', JSON.stringify({
      cutiLogs: s.cutiLogs || [],
      stList: s.stList || [],
      ikLogs: s.ikLogs || [],
      ipLogs: s.ipLogs || [],
      wfhLogs: s.wfhLogs || [],
      timestamp: Date.now()
    }));
    if (s.usersList) localStorage.setItem('transkep_users_cache', JSON.stringify(s.usersList));
    if (s.user) localStorage.setItem('transkep_user_profile', JSON.stringify(s.user));
  } catch (e) {}
};

window.runOptimisticMutation = function(options) {
  const {
    applyLocal,
    rollbackLocal,
    remoteCall,
    successToast,
    onSuccess,
    onError
  } = options || {};

  try {
    if (typeof applyLocal === 'function') applyLocal();
  } catch (err) {
    console.error("❌ [OptimisticUI] Error executing applyLocal:", err);
  }

  try {
    const s = window.vueState || window.state;
    if (s) {
      localStorage.setItem('transkep_dashboard_cache', JSON.stringify({
        cutiLogs: s.cutiLogs,
        stList: s.stList,
        ipLogs: s.ipLogs,
        ikLogs: s.ikLogs,
        wfhLogs: s.wfhLogs
      }));
      if (s.usersList) localStorage.setItem('transkep_users_cache', JSON.stringify(s.usersList));
      if (s.user) localStorage.setItem('transkep_user_profile', JSON.stringify(s.user));
    }
  } catch(e) {}

  if (successToast && typeof window.showNotify === 'function') {
    if (typeof successToast === 'string') {
      window.showNotify("Tersimpan (0ms)", successToast, "success");
    } else {
      window.showNotify(successToast.title || "Tersimpan (0ms)", successToast.msg || "Perubahan diterapkan.", "success");
    }
  }

  const p = (typeof remoteCall === 'function') ? remoteCall() : remoteCall;
  if (p && typeof p.then === 'function') {
    return p
      .then((res) => {
        if (res && res.status === 'error') {
          throw new Error(res.message || 'Server mengembalikan error');
        }
        if (typeof onSuccess === 'function') onSuccess(res);
        try {
          const s = window.vueState || window.state;
          if (s) {
            localStorage.setItem('transkep_dashboard_cache', JSON.stringify({
              cutiLogs: s.cutiLogs,
              stList: s.stList,
              ipLogs: s.ipLogs,
              ikLogs: s.ikLogs,
              wfhLogs: s.wfhLogs
            }));
          }
        } catch(e) {}
        return res;
      })
      .catch((err) => {
        console.warn("⚠️ [OptimisticUI] Server call failed, performing rollback:", err);
        try {
          if (typeof rollbackLocal === 'function') rollbackLocal();
        } catch(rbErr) {
          console.error("❌ [OptimisticUI] Rollback failed:", rbErr);
        }
        try {
          const s = window.vueState || window.state;
          if (s) {
            localStorage.setItem('transkep_dashboard_cache', JSON.stringify({
              cutiLogs: s.cutiLogs,
              stList: s.stList,
              ipLogs: s.ipLogs,
              ikLogs: s.ikLogs,
              wfhLogs: s.wfhLogs
            }));
          }
        } catch(e) {}
        if (typeof onError === 'function') onError(err);
        if (typeof window.showNotify === 'function') {
          window.showNotify("Sinkronisasi Gagal", (err.message || err.toString()) + " (Perubahan dikembalikan)", "error");
        }
      });
  }
};

window.smartPatchTable = function(tbodyOrId, newItems, rowRendererFn, idKey = 'id') {
  const tbody = typeof tbodyOrId === 'string' ? document.getElementById(tbodyOrId) : tbodyOrId;
  if (!tbody) return;

  window.requestAnimationFrame(() => {
    const existingRows = Array.from(tbody.querySelectorAll('tr[data-id]'));
    const existingMap = new Map();
    existingRows.forEach(tr => existingMap.set(String(tr.dataset.id), tr));

    const container = tbody.closest('.overflow-y-auto') || tbody.closest('.overflow-auto');
    const prevScrollTop = container ? container.scrollTop : null;

    if (existingRows.length === 0) {
      let fullHtml = '';
      newItems.forEach(item => { fullHtml += rowRendererFn(item); });
      tbody.innerHTML = fullHtml;
      return;
    }

    const processedIds = new Set();
    newItems.forEach((item, index) => {
      const idVal = String(item[idKey] || item.nip || item.id_tugas || index);
      processedIds.add(idVal);

      if (existingMap.has(idVal)) {
        const existingRow = existingMap.get(idVal);
        const tempDiv = document.createElement('tbody');
        tempDiv.innerHTML = rowRendererFn(item);
        const newRow = tempDiv.firstElementChild;
        if (newRow && existingRow.innerHTML !== newRow.innerHTML) {
          existingRow.innerHTML = newRow.innerHTML;
          existingRow.classList.add('row-highlight-new');
          setTimeout(() => existingRow.classList.remove('row-highlight-new'), 2000);
        }
      } else {
        const tempDiv = document.createElement('tbody');
        tempDiv.innerHTML = rowRendererFn(item);
        const newRow = tempDiv.firstElementChild;
        if (newRow) {
          newRow.classList.add('row-highlight-new');
          if (index === 0 && tbody.firstElementChild) {
            tbody.insertBefore(newRow, tbody.firstElementChild);
          } else {
            tbody.appendChild(newRow);
          }
          setTimeout(() => newRow.classList.remove('row-highlight-new'), 2000);
        }
      }
    });

    existingRows.forEach(tr => {
      if (!processedIds.has(String(tr.dataset.id))) {
        tr.remove();
      }
    });

    if (prevScrollTop !== null && container) {
      container.scrollTop = prevScrollTop;
    }
  });
};

window.updateSyncStatus = function(status) {
  const badgeDesktop = document.getElementById('sync-status-badge');
  const badgeMobile = document.getElementById('mobile-sync-badge');

  let htmlDesktop = '';
  let htmlMobile = '';

  if (status === 'syncing') {
    // SILENT BACKGROUND SYNC: Berjalan murni di latar belakang tanpa badge kuning
    htmlDesktop = '';
    htmlMobile = '';
  } else if (status === 'live') {
    // Sinkronisasi selesai senyap & tenang
    htmlDesktop = '';
    htmlMobile = '';
  } else if (status === 'offline') {
    htmlDesktop = '<span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium bg-rose-500/10 text-rose-300 border border-rose-500/20 shadow-sm shadow-rose-500/5 transition-all duration-300"><i class="fa-solid fa-triangle-exclamation text-[10px]"></i> Offline (Cache)</span>';
    htmlMobile = '<span class="inline-flex items-center gap-1 text-[9px] text-rose-300"><i class="fa-solid fa-wifi text-[8px]"></i> Offline</span>';
  }

  if (badgeDesktop) badgeDesktop.innerHTML = htmlDesktop;
  if (badgeMobile) badgeMobile.innerHTML = htmlMobile;
};

let gSyncWatchdog = null;

function syncAllServerData(silent, forceRefresh, retryAttempt) {
  const attempt = Number(retryAttempt) || 0;
  if (gSyncWatchdog) clearTimeout(gSyncWatchdog);
  // Safe Fallback Watchdog Timer (8 detik): menjamin layar tidak pernah terjebak loading
  gSyncWatchdog = setTimeout(() => {
    console.warn("⚠️ Watchdog: Menutup paksa loader setelah 8 detik.");
    if (typeof hideLoading === 'function') hideLoading();
  }, 8000);

  const isSilent = (silent === true);
  if (!isSilent && attempt === 0) showLoading("Menyelaraskan data sistem kepegawaian...");
  if (typeof updateSyncStatus === 'function') updateSyncStatus('syncing');
  const loginNip = localStorage.getItem('transkep_active_nip');
  const sessionToken = localStorage.getItem('transkep_session_token');

  // TAHAP 78: Jika forceRefresh true atau state.usersList masih kosong di memori,
  // kirimkan string kosong agar server Apps Script selalu mengembalikan paket data lengkap (bukan NOT_MODIFIED)
  let clientVersion = localStorage.getItem('TRANSKEP_DATA_VERSION') || '';
  if (forceRefresh === true || !state.usersList || state.usersList.length === 0) {
    clientVersion = '';
  }

  if (!loginNip || !sessionToken) {
    if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
    if (typeof hideLoading === 'function') hideLoading();
    handleLogout();
    return;
  }

  const handleSuccess = function (response) {
    if (response && response.status === 'NOT_MODIFIED') {
      console.log(`⚡ [Delta Sync] Bulk data sama dengan server (v${response.version}). Short-circuit 0ms.`);
      // TAHAP 78: Self-Healing jika memori runtime masih kosong
      if (!state.usersList || state.usersList.length === 0) {
        try {
          const rawUsers = localStorage.getItem('transkep_users_cache');
          if (rawUsers) {
            state.usersList = JSON.parse(rawUsers);
            if (window.vueState) window.vueState.usersList = state.usersList;
          }
        } catch(e) {}
      }
      initNavigationAccess();
      if (typeof renderDashboardView === 'function') {
        renderDashboardView();
      }
      syncBackgroundData(forceRefresh);
      return;
    }

    // JANGAN panggil hideLoading() di sini agar overlay menahan layar sampai syncBackgroundData selesai
    if (response && (response.status === 'success' || response.status === 'UPDATED') && response.data) {
      const applySyncData = () => {
        state.user = response.data.user;
        if (state.user) {
          if (state.user.role && typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.sealSession === 'function') {
            const nip = localStorage.getItem('transkep_active_nip') || state.user.nip;
            const token = localStorage.getItem('transkep_session_token');
            if (nip && token) {
              SessionIntegrityGuard.sealSession(nip, state.user.role, token);
            }
          }
          try {
            localStorage.setItem('transkep_user_profile', JSON.stringify(state.user));
            localStorage.setItem('transkep_user', JSON.stringify(state.user));
          } catch (e) {
            console.warn("Gagal menyimpan transkep_user_profile ke localStorage:", e);
          }
        }
        state.usersList = response.data.usersList;
        try {
          localStorage.setItem('transkep_users_cache', JSON.stringify(state.usersList));
        } catch(e) {}
      };

      if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.runInternal === 'function') {
        SessionIntegrityGuard.runInternal(applySyncData);
      } else {
        applySyncData();
      }
      state.pendingPkpCount = response.data.pendingPkpCount || 0;
      state.isBgSyncDone = false;

      if (window.vueState) {
        window.vueState.user = state.user;
        window.vueState.usersList = state.usersList;
        window.vueState.pendingPkpCount = state.pendingPkpCount;
        window.vueState.isBgSyncDone = false;
      }

      if (typeof renderGlobalHeader === 'function') {
        renderGlobalHeader();
      }

      initNavigationAccess();

      const currentActiveMenu = (window.vueState && window.vueState.currentMenu) || localStorage.getItem('transkep_last_menu') || 'dashboard';
      if (typeof switchMenu === 'function') {
        switchMenu(currentActiveMenu);
      }
      if (currentActiveMenu === 'dashboard' && typeof renderDashboardView === 'function') {
        renderDashboardView();
      }

      updateSidebarBadges();
      syncBackgroundData(forceRefresh);

      // Mandat ganti sandi sementara jika terdeteksi dari server atau memori (tanpa localStorage)
      const tempPass = (response.data && response.data.temp_pass) || window._memForceChangePassword || '';
      const isMustChange = !!((response.data && response.data.must_change_password) || tempPass);
      if (isMustChange) {
        if (tempPass) window._memForceChangePassword = tempPass;
        setTimeout(() => {
          if (typeof window.openChangePasswordModal === 'function') {
            window.openChangePasswordModal(tempPass, true);
          }
        }, 500);
      }

    } else {
      const errMsgLow = String((response && response.message) || '').toLowerCase();
      const isExpiredSess = Boolean(
        response && (
          response.message === 'Invalid session' ||
          response.status === 'unauthorized' ||
          response.code === 401 ||
          errMsgLow.includes('sesi kedaluwarsa') ||
          errMsgLow.includes('sesi tidak valid') ||
          errMsgLow.includes('silakan login ulang')
        )
      );
      if (isExpiredSess) {
        if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
        hideLoading();
        if (typeof showNotify === 'function') {
          showNotify("Sesi Berakhir", response.message || "Sesi login Anda telah kedaluwarsa. Silakan login ulang.", "warning");
        }
        handleLogout();
      } else if (attempt < 1) {
        console.warn('⚠️ [Sync] Respon awal server bermasalah, mencoba sinkronisasi ulang 1x...', response && response.message);
        setTimeout(() => {
          syncAllServerData(isSilent, forceRefresh, attempt + 1);
        }, 1200);
        return;
      } else {
        if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
        hideLoading();
        if (typeof updateSyncStatus === 'function') updateSyncStatus('offline');
        if (!isSilent && typeof showNotify === 'function') {
          showNotify("Gagal Sinkronisasi", (response && response.message) ? response.message : "Data bermasalah. Silakan muat ulang halaman.", "error");
        }
      }
    }
  };

  const handleFailure = function (error) {
    if (attempt < 1) {
      console.warn('⚠️ [Sync] Koneksi awal ke server gagal, mencoba sinkronisasi ulang 1x...', error && error.message);
      setTimeout(() => {
        syncAllServerData(isSilent, forceRefresh, attempt + 1);
      }, 1200);
      return;
    }
    if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
    hideLoading();
    if (typeof updateSyncStatus === 'function') updateSyncStatus('offline');
    if (!isSilent && typeof showNotify === 'function') {
      showNotify("Terputus dari Server", ((error && error.message) ? error.message : "Gagal sinkronisasi") + ". Silakan muat ulang halaman.", "error");
    }
  };

  if (typeof TranskepAPI !== 'undefined' && typeof TranskepAPI.call === 'function') {
    TranskepAPI.call('getBulkData', loginNip, sessionToken, clientVersion)
      .then(handleSuccess)
      .catch(handleFailure);
  } else if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(handleSuccess)
      .withFailureHandler(handleFailure)
      .getBulkData(loginNip, sessionToken, clientVersion);
  }
}

function syncBackgroundData(forceRefresh) {
  if ((window._transkepPendingMutations || 0) > 0) {
    console.log("⏭️ [Sync] Melewati getBackgroundData karena masih ada mutasi lokal berjalan.");
    hideLoading();
    return;
  }
  const syncStartEpoch = window._transkepMutationEpoch || 0;
  const loginNip = localStorage.getItem('transkep_active_nip');
  const sessionToken = localStorage.getItem('transkep_session_token');
  let clientVersion = localStorage.getItem('TRANSKEP_DATA_VERSION') || '';
  if (forceRefresh === true || !state.cutiLogs || state.cutiLogs.length === 0) {
    clientVersion = '';
  }
  if (!loginNip || !sessionToken) {
    if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
    hideLoading();
    return;
  }

  const handleSuccess = function (res) {
    if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }

    // SHORT-CIRCUIT DELTA SYNC:
    if (res && res.status === 'NOT_MODIFIED') {
      console.log(`⚡ [Delta Sync] Background data sama dengan server (v${res.version}). Zero DOM redraw.`);
      // TAHAP 78: Self-Healing jika memori runtime masih kosong
      if (!state.cutiLogs || state.cutiLogs.length === 0) {
        try {
          const rawDash = localStorage.getItem('transkep_dashboard_cache');
          if (rawDash) {
            const cached = JSON.parse(rawDash);
            state.cutiLogs = cached.cutiLogs || [];
            state.stList = cached.stList || [];
            state.ipLogs = cached.ipLogs || [];
            state.ikLogs = cached.ikLogs || [];
            state.wfhLogs = cached.wfhLogs || [];
            if (window.vueState) {
              window.vueState.cutiLogs = state.cutiLogs;
              window.vueState.stList = state.stList;
              window.vueState.ipLogs = state.ipLogs;
              window.vueState.ikLogs = state.ikLogs;
              window.vueState.wfhLogs = state.wfhLogs;
            }
          }
        } catch(e) {}
      }
      state.isBgSyncDone = true;
      if (window.vueState) window.vueState.isBgSyncDone = true;
      if (typeof updateSyncStatus === 'function') updateSyncStatus('live');

      if (window.vmDashboard && typeof window.vmDashboard.syncFromGlobal === 'function') {
        window.vmDashboard.syncFromGlobal(state);
      }
      try {
        window.dispatchEvent(new CustomEvent('transkep:sync-complete', { detail: state }));
      } catch(e) {}
      if (typeof renderDashboardView === 'function') {
        renderDashboardView();
      }
      hideLoading();
      return;
    }
    if (res && (res.status === 'success' || res.status === 'UPDATED') && res.data) {
      const isStaleAgainstMutation =
        ((window._transkepPendingMutations || 0) > 0) ||
        ((window._transkepMutationEpoch || 0) !== syncStartEpoch);
      const d = res.data;
      if (!isStaleAgainstMutation) {
        if (res.version) {
          localStorage.setItem('TRANSKEP_DATA_VERSION', res.version);
        }
        state.cutiLogs = d.cutiLogs || [];
        state.ikLogs = d.ikLogs || [];
        state.ipLogs = d.ipLogs || [];
        state.wfhLogs = d.wfhLogs || [];
      } else {
        console.log("⏭️ [Sync] Melewati overwrite log permohonan karena ada mutasi lokal yang lebih baru.");
      }
      // TAHAP 79: Proteksi anti-overwrite state.stList dari Sheets jika data Firestore sudah aktif
      if (!state.stList || state.stList.length === 0 || !state.stList.some(x => x && x.is_firebase)) {
        state.stList = d.stList || [];
      } else {
        console.log("🔥 [Sync] state.stList dipertahankan dari Cloud Firestore.");
      }
      const normLegacySkBaseId = (rawId) => {
        const s = String(rawId || '').replace(/'/g, '').trim();
        return /^(SK-\d{10,})-\d{1,3}$/.test(s) ? s.replace(/-\d{1,3}$/, '') : s;
      };
      // TAHAP 80: Merge non-destruktif state.jobdesList (pertahankan Firestore + sisipkan Sheets yang belum dimigrasi)
      if (!state.jobdesList || state.jobdesList.length === 0 || !state.jobdesList.some(x => x && x.is_firebase)) {
        state.jobdesList = d.jobdesList || [];
      } else {
        const fJdList = state.jobdesList.filter(x => x && x.is_firebase);
        const fJdKeys = new Set(fJdList.map(x => String(x.nip || x.id || '').replace(/'/g, '').trim()).filter(Boolean));
        const legacyJd = (d.jobdesList || []).filter(item => {
          if (!item) return false;
          const k = String(item.nip || item.id || '').replace(/'/g, '').trim();
          return k && !fJdKeys.has(k);
        });
        state.jobdesList = [...fJdList, ...legacyJd];
        console.log(`🔥 [Sync] state.jobdesList merged (${fJdList.length} Firestore + ${legacyJd.length} legacy Sheets).`);
      }
      // TAHAP 81: Merge non-destruktif state.skList (pertahankan Firestore + sisipkan SK Sheets yang belum dimigrasi)
      if (!state.skList || state.skList.length === 0 || !state.skList.some(x => x && x.is_firebase)) {
        state.skList = d.skList || [];
        state.skAckList = d.skAckList || [];
      } else {
        const fSkList = state.skList.filter(x => x && x.is_firebase);
        const fSkBaseIds = new Set(fSkList.map(x => normLegacySkBaseId(x.id)).filter(Boolean));
        const legacySk = (d.skList || []).filter(item => {
          if (!item || !item.id) return false;
          const bId = normLegacySkBaseId(item.id);
          return bId && !fSkBaseIds.has(bId);
        });
        state.skList = [...fSkList, ...legacySk];
        console.log(`🔥 [Sync] state.skList merged (${fSkList.length} Firestore + ${legacySk.length} baris legacy Sheets).`);

        const mergedAckSk = [];
        const seenAckSk = new Set();
        const pushAckSk = (rec) => {
          if (!rec) return;
          const bId = normLegacySkBaseId(rec.sk_id);
          const nipClean = String(rec.nip || '').replace(/['"\s]/g, '').trim();
          if (!bId || !nipClean) return;
          const key = bId + '|' + nipClean;
          if (seenAckSk.has(key)) return;
          seenAckSk.add(key);
          mergedAckSk.push({
            id: rec.id || ('ACK-' + bId + '-' + nipClean),
            sk_id: rec.sk_id || bId,
            nip: nipClean,
            tanggal_baca: rec.tanggal_baca || ''
          });
        };
        fSkList.forEach(sk => {
          const combined = [];
          if (sk.acknowledgments && Array.isArray(sk.acknowledgments)) combined.push(...sk.acknowledgments);
          if (sk.acknowledgments_map && typeof sk.acknowledgments_map === 'object') combined.push(...Object.values(sk.acknowledgments_map));
          combined.forEach(ack => {
            if (!ack || !ack.nip) return;
            pushAckSk({
              id: 'ACK-' + sk.id + '-' + ack.nip,
              sk_id: sk.id,
              nip: ack.nip,
              tanggal_baca: ack.tanggal_baca || ''
            });
          });
        });
        (state.skAckList || []).forEach(pushAckSk);
        (d.skAckList || []).forEach(pushAckSk);
        state.skAckList = mergedAckSk;
      }
      state.kinerjaList = d.kinerjaList || [];
      // TAHAP 82: Merge non-destruktif state.sopList (pertahankan Firestore + sisipkan SOP Sheets yang belum dimigrasi)
      if (!state.sopList || state.sopList.length === 0 || !state.sopList.some(x => x && x.is_firebase)) {
        state.sopList = d.sopList || [];
        state.sopAckList = d.sopAckList || [];
      } else {
        const fSopList = state.sopList.filter(x => x && x.is_firebase);
        const fSopIds = new Set(fSopList.map(x => String(x.id || '').replace(/'/g, '').trim()).filter(Boolean));
        const legacySop = (d.sopList || []).filter(item => {
          if (!item || !item.id) return false;
          const sId = String(item.id).replace(/'/g, '').trim();
          return sId && !fSopIds.has(sId);
        });
        state.sopList = [...fSopList, ...legacySop];
        console.log(`🔥 [Sync] state.sopList merged (${fSopList.length} Firestore + ${legacySop.length} legacy Sheets).`);

        const mergedAckSop = [];
        const seenAckSop = new Set();
        const pushAckSop = (rec) => {
          if (!rec) return;
          const sId = String(rec.sop_id || '').replace(/'/g, '').trim();
          const nipClean = String(rec.nip || '').replace(/['"\s]/g, '').trim();
          if (!sId || !nipClean) return;
          const key = sId + '|' + nipClean;
          if (seenAckSop.has(key)) return;
          seenAckSop.add(key);
          mergedAckSop.push({
            id: rec.id || ('ACK-' + sId + '-' + nipClean),
            sop_id: sId,
            nip: nipClean,
            tanggal_baca: rec.tanggal_baca || ''
          });
        };
        fSopList.forEach(sop => {
          const combined = [];
          if (sop.acknowledgments && Array.isArray(sop.acknowledgments)) combined.push(...sop.acknowledgments);
          if (sop.acknowledgments_map && typeof sop.acknowledgments_map === 'object') combined.push(...Object.values(sop.acknowledgments_map));
          combined.forEach(ack => {
            if (!ack || !ack.nip) return;
            pushAckSop({
              id: 'ACK-' + sop.id + '-' + ack.nip,
              sop_id: sop.id,
              nip: ack.nip,
              tanggal_baca: ack.tanggal_baca || ''
            });
          });
        });
        (state.sopAckList || []).forEach(pushAckSop);
        (d.sopAckList || []).forEach(pushAckSop);
        state.sopAckList = mergedAckSop;
      }
      // TAHAP 83: Proteksi anti-overwrite state.masterKinerjaList dari Sheets jika data Firestore sudah aktif
      if (!state.masterKinerjaList || state.masterKinerjaList.length === 0 || !state.masterKinerjaList.some(x => x && x.is_firebase)) {
        state.masterKinerjaList = d.masterKinerjaList || [];
      } else {
        console.log("🔥 [Sync] state.masterKinerjaList dipertahankan dari Cloud Firestore.");
      }
      state.isBgSyncDone = true;

      if (window.vueState) {
        window.vueState.cutiLogs = state.cutiLogs;
        window.vueState.stList = state.stList;
        window.vueState.ikLogs = state.ikLogs;
        window.vueState.ipLogs = state.ipLogs;
        window.vueState.wfhLogs = state.wfhLogs;
        window.vueState.jobdesList = state.jobdesList;
        window.vueState.skList = state.skList;
        window.vueState.skAckList = state.skAckList;
        window.vueState.kinerjaList = state.kinerjaList;
        window.vueState.sopList = state.sopList;
        window.vueState.sopAckList = state.sopAckList;
        window.vueState.masterKinerjaList = state.masterKinerjaList;
        window.vueState.isBgSyncDone = true;
      }

      // Simpan snapshot offline-first ke local storage
      if (!isStaleAgainstMutation) {
        try {
          localStorage.setItem('transkep_dashboard_cache', JSON.stringify({
            cutiLogs: state.cutiLogs,
            stList: state.stList,
            ikLogs: state.ikLogs,
            ipLogs: state.ipLogs,
            wfhLogs: state.wfhLogs,
            timestamp: Date.now()
          }));
        } catch(e) {}
      }

      // Sinkronisasi data ke instance vmDashboard sebelum loader ditutup
      if (window.vmDashboard && typeof window.vmDashboard.syncFromGlobal === 'function') {
        window.vmDashboard.syncFromGlobal(state);
      }

      try {
        window.dispatchEvent(new CustomEvent('transkep:sync-complete', { detail: state }));
      } catch(e) {}

      updateSidebarBadges();
      if (typeof updateBadgePermohonan === 'function') updateBadgePermohonan();
      if (typeof fetchNonAdminBadgeOneShot_ === 'function') fetchNonAdminBadgeOneShot_();

      // SMART RAF BATCH RENDERING (TAHAP 3)
      window.requestAnimationFrame(() => {
        const cm = (window.vueState && window.vueState.currentMenu) || state.currentMenu || 'dashboard';
        if (cm === 'dashboard' && typeof renderDashboardView === 'function') renderDashboardView();
        if (cm === 'permohonan' && typeof renderPermohonanView === 'function') renderPermohonanView();
        if (cm === 'persetujuan' && typeof renderPersetujuanView === 'function') renderPersetujuanView();
        if (cm === 'rekapitulasi' && typeof renderRekapitulasiView === 'function') renderRekapitulasiView();
        if (cm === 'sk' && typeof renderSkView === 'function') renderSkView();
        if (cm === 'sop' && typeof renderSopView === 'function') renderSopView();
        if (cm === 'jobdes' && typeof renderJobdesView === 'function') renderJobdesView();
        if (cm === 'kinerja' && typeof renderKinerjaView === 'function') renderKinerjaView();
        if (cm === 'pkp' && typeof initPkpModule === 'function') initPkpModule();
        if (cm === 'eoffice' && typeof renderEofficeView === 'function') renderEofficeView();
        if (cm === 'manajemen' && window.vmPegawai && typeof window.vmPegawai.fetchResetQueue === 'function') window.vmPegawai.fetchResetQueue();
      });
    }
    // TRANSKEP: Pastikan hideLoading() SELALU dipanggil saat background sync selesai!
    hideLoading();
  };

  const handleFailure = function (err) {
    if (gSyncWatchdog) { clearTimeout(gSyncWatchdog); gSyncWatchdog = null; }
    console.warn("Background Sync Gagal: " + (err ? err.message : ""));
    state.isBgSyncDone = true;
    if (window.vueState) window.vueState.isBgSyncDone = true;
    if (window.vmDashboard && typeof window.vmDashboard.syncFromGlobal === 'function') {
      window.vmDashboard.syncFromGlobal(state);
    }
    try {
      window.dispatchEvent(new CustomEvent('transkep:sync-complete', { detail: state }));
    } catch(e) {}
    const cm = (window.vueState && window.vueState.currentMenu) || state.currentMenu || 'dashboard';
    if (cm === 'dashboard' && typeof renderDashboardView === 'function') renderDashboardView();
    hideLoading();
  };

  if (typeof TranskepAPI !== 'undefined' && typeof TranskepAPI.call === 'function') {
    TranskepAPI.call('getBackgroundData', loginNip, sessionToken, clientVersion)
      .then(handleSuccess)
      .catch(handleFailure);
  } else if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(handleSuccess)
      .withFailureHandler(handleFailure)
      .getBackgroundData(loginNip, sessionToken, clientVersion);
  }
}

function switchMenu(menuId) {
  try {
    initNavigationAccess();
    const normRole = resolveCurrentUserRole_();
    if (normRole) {
      const isAdminRole = (normRole === 'admin' || normRole === 'super admin' || normRole === 'administrator');
      const isApproverRole = isAdminRole || normRole === 'atasan langsung' || normRole === 'pejabat berwenang';
      if (menuId === 'persetujuan' && !isApproverRole) {
        menuId = 'dashboard';
      }
      if (menuId === 'manajemen' && !isAdminRole) {
        menuId = 'dashboard';
      }
      if (menuId === 'eoffice' && !isAdminRole) {
        if (typeof showNotify === 'function') {
          showNotify("Akses Ditolak", "Menu E-Office hanya dapat diakses oleh Administrator.", "warning");
        }
        menuId = 'dashboard';
      }
    }

    window.vueState.currentMenu = menuId;
    localStorage.setItem('transkep_last_menu', menuId);

    document.querySelectorAll('.menu-section').forEach(function (el) {
      el.classList.add('hidden');
      el.classList.remove('block');
      el.classList.remove('flex');
    });

    var activeSection = document.getElementById('section-' + menuId);
    if (activeSection) {
      activeSection.classList.remove('hidden');
      if (menuId === 'permohonan' || menuId === 'pkp' || menuId === 'eoffice') {
        activeSection.classList.add('flex');
      } else {
        activeSection.classList.add('block');
      }
    }

    var skel = document.getElementById('app-skeleton') || document.getElementById('dashboard-skeleton');
    if (skel && activeSection) {
      skel.style.setProperty('display', 'none', 'important');
    }

    const navButtons = document.querySelectorAll('button[id^="nav-"]');
    navButtons.forEach(btn => {
      btn.classList.remove('w-[calc(100%+1rem)]', 'rounded-r-none', 'bg-gradient-to-r', 'from-transparent', 'to-cyan-500/10', 'text-white', 'border-r-4', 'border-cyan-400', 'border-r-cyan-400', 'shadow-[-8px_0_20px_rgba(34,211,238,0.15)]');
      btn.classList.remove('-mr-4', 'to-cyan-500/20', 'shadow-[-8px_0_20px_rgba(34,211,238,0.2)]');
      btn.classList.add('w-full', 'text-slate-400', 'hover:bg-slate-800/50', 'hover:text-slate-200', 'border-transparent', 'transition-all', 'duration-300', 'ease-out');

      const icon = btn.querySelector('i');
      if (icon) icon.classList.remove('drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]', 'text-cyan-400');
    });

    const activeNav = document.getElementById('nav-' + menuId);
    if (activeNav) {
      activeNav.classList.remove('w-full', 'text-slate-400', 'hover:bg-slate-800/50', 'hover:text-slate-200');
      activeNav.classList.add('w-[calc(100%+1rem)]', 'rounded-r-none', 'bg-gradient-to-r', 'from-transparent', 'to-cyan-500/10', 'text-white', 'border-r-4', 'border-r-cyan-400', 'shadow-[-8px_0_20px_rgba(34,211,238,0.15)]');

      const activeIcon = activeNav.querySelector('i');
      if (activeIcon) activeIcon.classList.add('drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]', 'text-cyan-400');
    }

    if (!window.vueState.rendered[menuId]) {
      if (menuId === 'dashboard' && typeof renderDashboardView === 'function') renderDashboardView();
      else if (menuId === 'permohonan' && typeof renderPermohonanView === 'function') renderPermohonanView();
      else if (menuId === 'persetujuan' && typeof renderPersetujuanView === 'function') renderPersetujuanView();
      else if (menuId === 'rekapitulasi' && typeof renderRekapitulasiView === 'function') renderRekapitulasiView();
      else if (menuId === 'jobdes' && typeof renderJobdesView === 'function') renderJobdesView();
      else if (menuId === 'pkp' && typeof initPkpModule === 'function') initPkpModule();
      else if (menuId === 'sk' && typeof renderSkView === 'function') renderSkView();
      else if (menuId === 'sop' && typeof renderSopView === 'function') renderSopView();
      else if (menuId === 'kinerja' && typeof renderKinerjaView === 'function') renderKinerjaView();
      else if (menuId === 'eoffice' && typeof renderEofficeView === 'function') renderEofficeView();
      else if (menuId === 'manajemen' && window.vmPegawai) {
        if (typeof window.vmPegawai.fetchResetQueue === 'function') window.vmPegawai.fetchResetQueue();
        if (typeof window.vmPegawai.loadAvatarsFromFirestore === 'function') window.vmPegawai.loadAvatarsFromFirestore();
        if (typeof window.vmPegawai.loadTtdStatusFromServer === 'function') window.vmPegawai.loadTtdStatusFromServer();
      }
      window.vueState.rendered[menuId] = true;
    } else {
      if (menuId === 'dashboard' && typeof renderDashboardView === 'function') {
        renderDashboardView();
      } else if (menuId === 'eoffice' && typeof window.refreshEofficeData === 'function') {
        window.refreshEofficeData();
      } else if (menuId === 'manajemen' && window.vmPegawai) {
        if (typeof window.vmPegawai.fetchResetQueue === 'function') window.vmPegawai.fetchResetQueue();
        if (typeof window.vmPegawai.loadAvatarsFromFirestore === 'function') window.vmPegawai.loadAvatarsFromFirestore();
        if (typeof window.vmPegawai.loadTtdStatusFromServer === 'function') window.vmPegawai.loadTtdStatusFromServer();
      }
    }

    if (typeof closeMobileSidebar === 'function' && window.innerWidth < 1024) {
      closeMobileSidebar();
    }

    if (typeof updateMobileNavIndicator === 'function') {
      updateMobileNavIndicator(menuId);
    }
    if (menuId === 'sop' && typeof window.bindTkHorizontalScrollTracks === 'function') {
      setTimeout(window.bindTkHorizontalScrollTracks, 50);
    }

  } catch (e) {
    console.error("Routing Error: ", e);
  }
}

function fetchNonAdminBadgeOneShot_() {
  try {
    if (!state || !state.user || state.user.role === 'Admin') return;
    if (typeof window === 'undefined' || !window.TranskepFirebase || typeof window.TranskepFirebase.isReady !== 'function' || !window.TranskepFirebase.isReady()) return;
    const curEpoch = (typeof window.TranskepFirebase._authEpoch === 'number') ? window.TranskepFirebase._authEpoch : 0;
    if (window._nonAdminBadgeOneShotEpoch === curEpoch) return;
    window._nonAdminBadgeOneShotEpoch = curEpoch;

    const tasks = [];
    const normSkBase = (rawId) => {
      const s = String(rawId || '').replace(/'/g, '').trim();
      return /^(SK-\d{10,})-\d{1,3}$/.test(s) ? s.replace(/-\d{1,3}$/, '') : s;
    };

    if ((!Array.isArray(state.skList) || !state.skList.some(x => x && x.is_firebase)) && typeof window.TranskepFirebase.getFirestoreSks === 'function') {
      tasks.push(
        window.TranskepFirebase.getFirestoreSks().then((list) => {
          if (!Array.isArray(list) || list.length === 0) return;
          const fList = list.map(f => ({ ...f, is_firebase: true }));
          const fIds = new Set(fList.map(x => normSkBase(x && x.id)).filter(Boolean));
          const legacy = (state.skList || []).filter(item => item && item.id && !item.is_firebase && !fIds.has(normSkBase(item.id)));
          const merged = [...fList, ...legacy];
          state.skList = merged;
          if (window.vueState) window.vueState.skList = merged;
          const acks = [...(state.skAckList || [])];
          fList.forEach(sk => {
            const combined = [];
            if (Array.isArray(sk.acknowledgments)) combined.push(...sk.acknowledgments);
            if (sk.acknowledgments_map && typeof sk.acknowledgments_map === 'object') combined.push(...Object.values(sk.acknowledgments_map));
            combined.forEach(ack => {
              if (!ack || !ack.nip) return;
              if (!acks.some(a => normSkBase(a.sk_id) === normSkBase(sk.id) && String(a.nip).replace(/['"\s]/g, '').trim() === String(ack.nip).replace(/['"\s]/g, '').trim())) {
                acks.push({ id: 'ACK-' + sk.id + '-' + ack.nip, sk_id: sk.id, nip: ack.nip, tanggal_baca: ack.tanggal_baca || '' });
              }
            });
          });
          state.skAckList = acks;
          if (window.vueState) window.vueState.skAckList = acks;
        }).catch(() => {})
      );
    }

    if ((!Array.isArray(state.sopList) || !state.sopList.some(x => x && x.is_firebase)) && typeof window.TranskepFirebase.getFirestoreSops === 'function') {
      tasks.push(
        window.TranskepFirebase.getFirestoreSops().then((list) => {
          if (!Array.isArray(list) || list.length === 0) return;
          const fList = list.map(f => ({ ...f, is_firebase: true }));
          const fIds = new Set(fList.map(x => String(x && x.id || '').trim()).filter(Boolean));
          const legacy = (state.sopList || []).filter(item => item && item.id && !item.is_firebase && !fIds.has(String(item.id).trim()));
          const merged = [...fList, ...legacy];
          state.sopList = merged;
          if (window.vueState) window.vueState.sopList = merged;
          const acks = [...(state.sopAckList || [])];
          fList.forEach(sop => {
            const combined = [];
            if (Array.isArray(sop.acknowledgments)) combined.push(...sop.acknowledgments);
            if (sop.acknowledgments_map && typeof sop.acknowledgments_map === 'object') combined.push(...Object.values(sop.acknowledgments_map));
            combined.forEach(ack => {
              if (!ack || !ack.nip) return;
              if (!acks.some(a => String(a.sop_id).replace(/['"\s]/g, '').trim() === String(sop.id).replace(/['"\s]/g, '').trim() && String(a.nip).replace(/['"\s]/g, '').trim() === String(ack.nip).replace(/['"\s]/g, '').trim())) {
                acks.push({ id: 'ACK-' + sop.id + '-' + ack.nip, sop_id: sop.id, nip: ack.nip, tanggal_baca: ack.tanggal_baca || '' });
              }
            });
          });
          state.sopAckList = acks;
          if (window.vueState) window.vueState.sopAckList = acks;
        }).catch(() => {})
      );
    }

    if (tasks.length > 0) {
      Promise.all(tasks).then(() => {
        if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
      });
    }
  } catch (e) {}
}

function updateSidebarBadges() {
  try {
    if (!state.user) return;

    const userNip = String(state.user.nip).replace(/'/g, "").trim();
    const isNotSuperAdmin = state.user.role !== 'Admin';
    let unreadSopCount = 0;

    const ackSop = state.sopAckList || [];
    if (state.sopList && isNotSuperAdmin) {
      const involvedSops = state.sopList.filter(sop => {
        try {
          const arr = JSON.parse(sop.pelaksana_json || '[]');
          if (typeof cekKeterlibatanPegawai === 'function') {
            return cekKeterlibatanPegawai(arr, userNip).terlibat;
          }
          return arr.some(p => String(p.nip).replace(/'/g, "").trim() === userNip);
        } catch (e) { return false; }
      });

      involvedSops.forEach(sop => {
        const isAck = ackSop.some(a => String(a.sop_id).replace(/'/g, "").trim() === String(sop.id).replace(/'/g, "").trim() && String(a.nip).replace(/'/g, "").trim() === userNip);
        if (!isAck) unreadSopCount++;
      });
    }

    const badgeSop = document.getElementById('badge-sop-nav');
    if (badgeSop) {
      if (unreadSopCount > 0) {
        badgeSop.innerText = unreadSopCount > 99 ? '99+' : unreadSopCount;
        badgeSop.classList.remove('hidden');
      } else {
        badgeSop.classList.add('hidden');
      }
    }

    let unreadSkCount = 0;
    const ackSk = state.skAckList || [];

    if (state.skList && isNotSuperAdmin) {
      const normBadgeSkId = (rawId) => {
        const s = String(rawId || '').replace(/'/g, '').trim();
        return /^(SK-\d{10,})-\d{1,3}$/.test(s) ? s.replace(/-\d{1,3}$/, '') : s;
      };
      const skMap = {};
      state.skList.forEach(sk => {
        const baseSkId = normBadgeSkId(sk.id);
        if (!baseSkId) return;
        if (!skMap[baseSkId]) skMap[baseSkId] = [];
        if (Array.isArray(sk.members) && sk.members.length > 0) {
          sk.members.forEach(m => {
            skMap[baseSkId].push({ nip: String(m.nip || m).replace(/'/g, "").trim(), peran: m.peran || '-' });
          });
        } else if (sk.nip) {
          skMap[baseSkId].push({ nip: String(sk.nip).replace(/'/g, "").trim(), peran: '-' });
        }
      });

      Object.keys(skMap).forEach(baseSkId => {
        const members = skMap[baseSkId];
        const isInvolved = (typeof cekKeterlibatanPegawai === 'function')
          ? cekKeterlibatanPegawai(members, userNip).terlibat
          : members.some(m => m.nip === userNip);

        if (isInvolved) {
          const isAck = ackSk.some(a => {
            const aBaseSkId = normBadgeSkId(a.sk_id);
            return aBaseSkId === baseSkId && String(a.nip).replace(/'/g, "").trim() === userNip;
          });
          if (!isAck) unreadSkCount++;
        }
      });
    }

    const badgeSk = document.getElementById('badge-sk-nav');
    if (badgeSk) {
      if (unreadSkCount > 0) {
        badgeSk.innerText = unreadSkCount > 99 ? '99+' : unreadSkCount;
        badgeSk.classList.remove('hidden');
      } else {
        badgeSk.classList.add('hidden');
      }
    }

    const badgePkp = document.getElementById('badge-pkp-nav');
    if (badgePkp) {
      const pkpCount = state.pendingPkpCount || 0;
      if (pkpCount > 0) {
        badgePkp.innerText = pkpCount > 99 ? '99+' : pkpCount;
        badgePkp.classList.remove('hidden');
      } else {
        badgePkp.classList.add('hidden');
      }
    }

  } catch (e) {
    console.error("Error updating badges:", e);
  }
}

function formatNamaBersih(namaLengkap) {
  if (!namaLengkap) return "-";
  let nama = namaLengkap.split(',')[0].trim();
  nama = nama.replace(/^(H\.|Hj\.|Drs\.|Dra\.|Ir\.|Prof\.|Dr\.)\s*/i, '').trim();
  return nama;
}

function showLoading(msg) {
  const loader = document.getElementById('global-loader');
  if (loader) {
    loader.classList.remove('loader-hidden', 'hidden', 'pointer-events-none');
    const subtitle = document.getElementById('loader-subtitle') || loader.querySelector('p') || loader.querySelector('span');
    if (subtitle && msg) subtitle.innerText = msg;
    loader.classList.add('active');
  }
}

function hideLoading() {
  const loader = document.getElementById('global-loader');
  document.documentElement.classList.add('app-loaded');
  if (loader) {
    loader.classList.remove('active');
    loader.classList.add('loader-hidden', 'pointer-events-none');
    setTimeout(() => {
      loader.classList.add('hidden');
    }, 300);
  }
}

function showNotify(title, message, type = 'success') {
  let toastContainer = document.getElementById('toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    toastContainer.className = 'fixed top-5 right-5 flex flex-col gap-3 pointer-events-none';
    toastContainer.style.setProperty('z-index', '9999999', 'important');
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  const isSuccess = type === 'success';
  const isWarning = type === 'warning';
  const isInfo = type === 'info';

  let borderColor = isSuccess ? 'border-emerald-500/30' : 'border-rose-500/30';
  let iconColor = isSuccess ? 'text-emerald-400' : 'text-rose-400';
  let iconClass = isSuccess ? 'fa-circle-check' : 'fa-circle-xmark';
  let bgColor = isSuccess ? 'bg-emerald-500/10' : 'bg-rose-500/10';

  if (isWarning) {
    borderColor = 'border-amber-500/30';
    iconColor = 'text-amber-400';
    iconClass = 'fa-triangle-exclamation';
    bgColor = 'bg-amber-500/10';
  } else if (isInfo) {
    borderColor = 'border-sky-500/30';
    iconColor = 'text-sky-400';
    iconClass = 'fa-circle-info';
    bgColor = 'bg-sky-500/10';
  }

  toast.className = `glass p-4 rounded-2xl border ${borderColor} bg-slate-900/90 shadow-2xl flex items-start gap-3 w-80 transform transition-all duration-300 translate-x-full opacity-0 pointer-events-auto`;

  const safeTitle = window.escapeHtml(String(title == null ? '' : title));
  const safeMessage = window.sanitizeUiHtml(message);

  toast.innerHTML = `
    <div class="mt-0.5 ${iconColor} ${bgColor} p-1.5 rounded-lg shrink-0">
      <i class="fa-solid ${iconClass} text-lg"></i>
    </div>
    <div>
      <h4 class="text-sm font-bold text-slate-200">${safeTitle}</h4>
      <p class="text-xs text-slate-400 mt-1 leading-relaxed">${safeMessage}</p>
    </div>
  `;

  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.remove('translate-x-full', 'opacity-0');
    toast.classList.add('translate-x-0', 'opacity-100');
  }, 10);

  setTimeout(() => {
    toast.classList.remove('translate-x-0', 'opacity-100');
    toast.classList.add('translate-x-full', 'opacity-0');

    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }, 3500);
}

// TRANSKEP: Modal Konfirmasi Universal (Anti-AI Human-Crafted Look & Feel)
function showCustomConfirm(title, message, onConfirm) {
  if (typeof document === 'undefined' || !document.body) {
    if (confirm(title + "\n\n" + message)) {
      if (typeof onConfirm === 'function') onConfirm();
    }
    return;
  }

  let overlay = document.getElementById('custom-confirm-overlay');
  if (overlay) overlay.remove();

  overlay = document.createElement('div');
  overlay.id = 'custom-confirm-overlay';
  overlay.className = 'fixed inset-0 z-[999999] flex items-center justify-center bg-black/70 backdrop-blur-sm transition-opacity duration-200 opacity-0';

  const safeConfirmTitle = window.escapeHtml(String(title == null ? '' : title));
  const safeConfirmMessage = window.sanitizeUiHtml(message);

  overlay.innerHTML = `
    <div class="glass p-6 rounded-3xl border border-slate-800 bg-slate-900/95 max-w-sm w-full mx-4 shadow-2xl transform transition-all duration-200 scale-95 flex flex-col gap-4">
      <div class="flex items-center gap-3 text-rose-400">
        <div class="p-2.5 bg-rose-500/10 rounded-2xl shrink-0 border border-rose-500/20"><i class="fa-solid fa-triangle-exclamation text-xl"></i></div>
        <h3 class="text-base font-bold text-white tracking-wide">${safeConfirmTitle}</h3>
      </div>
      <p class="text-xs text-slate-300 leading-relaxed">${safeConfirmMessage}</p>
      <div class="flex justify-end gap-2.5 mt-2 pt-2 border-t border-slate-800/80">
        <button id="btn-confirm-cancel" class="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition">Batal</button>
        <button id="btn-confirm-yes" class="px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30 transition flex items-center gap-1.5">
          <i class="fa-solid fa-check text-[11px]"></i> Ya, Lanjutkan
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  setTimeout(() => {
    overlay.classList.remove('opacity-0');
    if (overlay.firstElementChild) overlay.firstElementChild.classList.remove('scale-95');
  }, 10);

  const cleanup = () => {
    overlay.classList.add('opacity-0');
    if (overlay.firstElementChild) overlay.firstElementChild.classList.add('scale-95');
    setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
  };

  const cancelBtn = document.getElementById('btn-confirm-cancel');
  if (cancelBtn) cancelBtn.onclick = cleanup;

  const yesBtn = document.getElementById('btn-confirm-yes');
  if (yesBtn) {
    let confirmedOnce = false;
    yesBtn.onclick = () => {
      if (confirmedOnce) return;
      confirmedOnce = true;
      yesBtn.disabled = true;
      yesBtn.classList.add('opacity-60', 'cursor-not-allowed');
      yesBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-[11px]"></i> Memproses...';
      if (cancelBtn) cancelBtn.disabled = true;
      cleanup();
      if (typeof onConfirm === 'function') onConfirm();
    };
  }
}

// Ekspos ke global window
if (typeof window !== 'undefined') {
  window.showNotify = showNotify;
  window.showCustomConfirm = showCustomConfirm;
}

function resolveCurrentUserRole_() {
  try {
    let r = (typeof state !== 'undefined' && state.user && state.user.role)
      || (window.vueState && window.vueState.user && window.vueState.user.role)
      || localStorage.getItem('transkep_user_role')
      || '';
    if (!r) {
      const rawProf = localStorage.getItem('transkep_user_profile') || localStorage.getItem('transkep_user') || '';
      if (rawProf) {
        const parsed = JSON.parse(rawProf);
        if (parsed && parsed.role) r = parsed.role;
      }
    }
    return String(r || '').trim().toLowerCase();
  } catch (e) {
    return '';
  }
}

function initNavigationAccess() {
  try {
    const normRole = resolveCurrentUserRole_();
    const isAdmin = (normRole === 'admin' || normRole === 'super admin' || normRole === 'administrator');
    const isApprover = isAdmin || normRole === 'atasan langsung' || normRole === 'pejabat berwenang';
    const menuManajemen = document.getElementById('nav-manajemen');
    const menuPersetujuan = document.getElementById('nav-persetujuan');
    const menuEoffice = document.getElementById('nav-eoffice');

    if (menuManajemen) {
      if (isAdmin) { menuManajemen.classList.remove('hidden'); menuManajemen.style.display = ''; }
      else { menuManajemen.classList.add('hidden'); menuManajemen.style.display = 'none'; }
    }
    if (menuPersetujuan) {
      if (isApprover) { menuPersetujuan.classList.remove('hidden'); menuPersetujuan.style.display = ''; }
      else { menuPersetujuan.classList.add('hidden'); menuPersetujuan.style.display = 'none'; }
    }
    if (menuEoffice) {
      if (isAdmin) { menuEoffice.classList.remove('hidden'); menuEoffice.style.display = ''; }
      else { menuEoffice.classList.add('hidden'); menuEoffice.style.display = 'none'; }
    }
  } catch (e) { }
}
window.initNavigationAccess = initNavigationAccess;
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('transkep_active_nip') && localStorage.getItem('transkep_session_token')) {
    initNavigationAccess();
  }
} catch (e) { }

function updateThemeIcon() {
  const isLight = document.body.classList.contains('light-mode');
  const themeIcons = document.querySelectorAll('#mobile-theme-icon, .theme-toggle-icon');
  themeIcons.forEach(icon => {
    if (isLight) {
      icon.className = 'fa-solid fa-moon text-sm text-indigo-600';
    } else {
      icon.className = 'fa-solid fa-sun text-sm text-amber-400';
    }
  });

  const btnTheme = document.getElementById('btn-theme-mobile');
  if (btnTheme) {
    if (isLight) {
      btnTheme.className = 'w-8 h-8 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-600 hover:text-indigo-700 rounded-xl transition-all duration-300 shadow-sm shadow-indigo-500/5 active:scale-95';
      btnTheme.title = 'Beralih ke Mode Gelap';
    } else {
      btnTheme.className = 'w-8 h-8 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 text-amber-400 hover:text-amber-300 rounded-xl transition-all duration-300 shadow-sm shadow-amber-500/5 active:scale-95';
      btnTheme.title = 'Beralih ke Mode Terang';
    }
  }

  const desktopIcon = document.getElementById('desktop-theme-icon');
  if (desktopIcon) {
    desktopIcon.className = isLight ? 'fa-solid fa-moon text-lg' : 'fa-solid fa-sun text-lg';
  }
  const btnDesktop = document.getElementById('btn-theme-desktop');
  if (btnDesktop) {
    if (isLight) {
      btnDesktop.className = 'w-12 h-12 shrink-0 flex items-center justify-center bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-indigo-500/10';
      btnDesktop.title = 'Beralih ke Mode Gelap';
    } else {
      btnDesktop.className = 'w-12 h-12 shrink-0 flex items-center justify-center bg-amber-500/10 hover:bg-amber-500 border border-amber-500/20 hover:border-amber-500 text-amber-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-amber-500/10';
      btnDesktop.title = 'Beralih ke Mode Terang';
    }
  }
}

function toggleThemeMode() {
  const body = document.body;
  body.classList.toggle('light-mode');

  if (body.classList.contains('light-mode')) {
    localStorage.setItem('transkep_theme', 'light');
    showNotify("Mode Terang Aktif", "Tampilan Light Glass yang segar telah diterapkan!", "success");
  } else {
    localStorage.setItem('transkep_theme', 'dark');
    showNotify("Mode Gelap Aktif", "Tampilan Dark Glass yang elegan telah diterapkan!", "success");
  }
  updateThemeIcon();
}

// Inisialisasi Vue untuk Modal Global (Sisa Cuti & Ubah Password)
document.addEventListener("DOMContentLoaded", () => {
  const modalContainer = document.getElementById('vue-global-modals');
  if (modalContainer) {
    window.vmGlobalModals = Vue.createApp({
      data() {
        return {
          currentUser: null,
          showModalSisaCuti: false,
          showModalPassword: false,
          isMandatory: false,
          isSubmittingPass: false,
          formPass: { old: '', new: '', confirm: '' },
          showOldPass: false, showNewPass: false, showConfirmPass: false
        };
      },
      computed: {
        cutiYears() {
          const u = this.currentUser;
          const y = new Date().getFullYear();
          if (u && Array.isArray(u.cuti_years) && u.cuti_years.length === 3 && Number(u.cuti_years[2]) >= y) {
            return u.cuti_years.map(Number);
          }
          return [y - 2, y - 1, y];
        }
      },
      methods: {
        cancelPasswordModal() {
          if (this.isMandatory) {
            if (window.showCustomConfirm) {
              window.showCustomConfirm(
                "Tunda Buat Sandi Baru?",
                "Perhatian: Akun Anda masih menggunakan sandi sementara WhatsApp yang rentan. Yakin ingin menunda pembuatan sandi baru?",
                () => {
                  this.showModalPassword = false;
                  localStorage.removeItem('transkep_force_change_password');
                }
              );
            } else {
              this.showModalPassword = false;
              localStorage.removeItem('transkep_force_change_password');
            }
          } else {
            this.showModalPassword = false;
          }
        },
        submitPassword() {
          if (this.isSubmittingPass) return;
          const newPass = String(this.formPass.new || '');
          const confirmPass = String(this.formPass.confirm || '');
          const oldPass = String(this.formPass.old || '');
          const nip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || '';
          const cleanNip = String(nip).replace(/['"\s]/g, '').trim();

          if (newPass !== confirmPass) {
            showNotify("Validasi Gagal", "Konfirmasi sandi baru tidak sama.", "error");
            return;
          }
          if (newPass.length < 8) {
            showNotify("Sandi Terlalu Pendek", "Kata sandi baru minimal terdiri dari 8 karakter.", "warning");
            return;
          }
          if (!/[A-Za-z]/.test(newPass) || !/[0-9]/.test(newPass)) {
            showNotify("Kombinasi Sandi Lemah", "Kata sandi baru wajib mengandung kombinasi huruf dan angka.", "warning");
            return;
          }
          if (oldPass && oldPass === newPass) {
            showNotify("Perhatian", "Sandi baru tidak boleh sama persis dengan sandi lama.", "warning");
            return;
          }
          if (cleanNip.length >= 6 && newPass.toLowerCase().includes(cleanNip.toLowerCase())) {
            showNotify("Sandi Tidak Aman", "Kata sandi baru tidak boleh sama dengan atau memuat NIP Anda.", "warning");
            return;
          }
          const weakSet = ['12345678', '123456789', '1234567890', 'password', 'password1', 'password123', 'qwerty123', 'admin123', 'admin1234', 'transkep', 'transkep123', 'pegawai123'];
          if (weakSet.includes(newPass.trim().toLowerCase())) {
            showNotify("Sandi Terlalu Umum", "Gunakan kombinasi kata sandi yang lebih unik dan tidak mudah ditebak.", "warning");
            return;
          }

          this.isSubmittingPass = true;
          showLoading("Mencocokkan kredensial di database...");

          const token = localStorage.getItem('transkep_session_token');
          const role = (this.currentUser && this.currentUser.role) || localStorage.getItem('transkep_user_role') || 'Pegawai';

          google.script.run
            .withSuccessHandler((res) => {
              this.isSubmittingPass = false;
              hideLoading();
              if (res && res.status === 'success') {
                if (res.token) {
                  if (typeof SessionIntegrityGuard !== 'undefined' && typeof SessionIntegrityGuard.sealSession === 'function') {
                    SessionIntegrityGuard.sealSession(nip, role, res.token);
                  } else {
                    localStorage.setItem('transkep_session_token', res.token);
                  }
                }
                this.showModalPassword = false;
                this.isMandatory = false;
                window._memForceChangePassword = '';
                localStorage.removeItem('transkep_force_change_password');
                showNotify("Keamanan Diperbarui", "Sandi Anda berhasil diubah. Semua sesi di perangkat lain telah otomatis dikeluarkan.", "success");
                this.formPass = { old: '', new: '', confirm: '' };
              } else {
                showNotify("Ditolak Server", res ? res.message : "Gagal mengubah kata sandi", "error");
              }
            })
            .withFailureHandler((err) => {
              this.isSubmittingPass = false;
              hideLoading();
              showNotify("Error Jaringan", "Tidak dapat terhubung ke server: " + (err.message || ''), "error");
            })
            .changeMyPassword(nip, oldPass, newPass, token);
        }
      }
    }).mount('#vue-global-modals');
  }
});

window.openModalSisaCuti = function () {
  if (!state || !state.user) {
    showNotify("Data Belum Siap", "Silakan tunggu hingga data selesai dimuat.", "warning");
    return;
  }
  if (window.vmGlobalModals) {
    window.vmGlobalModals.currentUser = state.user;
    window.vmGlobalModals.showModalSisaCuti = true;
  }
};

window.openChangePasswordModal = function (oldPass, isMandatory) {
  const currentUser = (state && state.user) || (window.vueState && window.vueState.user) || {
    nip: localStorage.getItem('transkep_active_nip') || '',
    nama: localStorage.getItem('transkep_user_nama') || 'Pegawai'
  };

  const storedTemp = window._memForceChangePassword || '';
  const finalOldPass = oldPass || storedTemp || '';

  if (window.vmGlobalModals) {
    window.vmGlobalModals.isSubmittingPass = false;
    window.vmGlobalModals.currentUser = currentUser;
    window.vmGlobalModals.formPass = { old: finalOldPass, new: '', confirm: '' };
    window.vmGlobalModals.isMandatory = (isMandatory !== undefined) ? !!isMandatory : Boolean(storedTemp);
    window.vmGlobalModals.showOldPass = false;
    window.vmGlobalModals.showNewPass = false;
    window.vmGlobalModals.showConfirmPass = false;
    window.vmGlobalModals.showModalPassword = true;
  }
};

// =========================================================
// KOMPONEN: AVATAR FOTO PROFIL PEGAWAI (TAHAP 154) & HEADER PROFIL
// =========================================================
window.getSafeAvatarDataUri = function (uri) {
  const s = String(uri || '').trim();
  if (s.length >= 30 && s.length <= 150000 && /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
    return s;
  }
  return '';
};

window.getCachedUserAvatar = function (nip) {
  const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
  if (!cleanNip || typeof localStorage === 'undefined') return '';
  try {
    return window.getSafeAvatarDataUri(localStorage.getItem('transkep_user_avatar_' + cleanNip) || '');
  } catch (e) {
    return '';
  }
};

window.applyAvatarToActiveHeaders_ = function (cleanNip, safeUri) {
  const activeNip = String((state && state.user && state.user.nip) || (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_active_nip') : '') || '').replace(/[^0-9]/g, '');
  if (cleanNip && activeNip && cleanNip !== activeNip) return;

  if (window.vmGlobalHeader) {
    window.vmGlobalHeader.userAvatar = safeUri;
  }
  if (window.vmMobileNav) {
    window.vmMobileNav.userAvatar = safeUri;
  }
  if (!window.vmMobileNav && typeof document !== 'undefined') {
    const avatarEl = document.getElementById('mobile-avatar');
    if (avatarEl && safeUri) {
      avatarEl.innerHTML = '';
      const img = document.createElement('img');
      img.src = safeUri;
      img.alt = (state && state.user && state.user.nama) ? String(state.user.nama) : 'Foto';
      img.className = 'w-full h-full object-cover object-top';
      avatarEl.appendChild(img);
    }
  }
};

window.setCachedUserAvatar = function (nip, dataUri) {
  const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
  if (!cleanNip) return '';
  const safeUri = window.getSafeAvatarDataUri(dataUri);
  try {
    if (typeof localStorage !== 'undefined') {
      if (safeUri) localStorage.setItem('transkep_user_avatar_' + cleanNip, safeUri);
      else localStorage.removeItem('transkep_user_avatar_' + cleanNip);
    }
  } catch (e) {}
  window.applyAvatarToActiveHeaders_(cleanNip, safeUri);
  return safeUri;
};

window._syncedAvatarNipInSession = '';
window.syncActiveUserAvatarFromFirestore = function (nip) {
  const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
  if (!cleanNip || window._syncedAvatarNipInSession === cleanNip) return;
  if (typeof window.TranskepFirebase === 'undefined' || typeof window.TranskepFirebase.getFirestoreUserAvatar !== 'function') return;
  window._syncedAvatarNipInSession = cleanNip;
  window.TranskepFirebase.getFirestoreUserAvatar(cleanNip)
    .then(doc => {
      const freshUri = doc ? window.getSafeAvatarDataUri(doc.photo_data_uri) : '';
      if (freshUri !== window.getCachedUserAvatar(cleanNip)) {
        window.setCachedUserAvatar(cleanNip, freshUri);
      }
    })
    .catch(() => {
      window._syncedAvatarNipInSession = '';
    });
};

function renderGlobalHeader() {
  if (!state.user) {
    try {
      const rawUser = localStorage.getItem('transkep_user_profile') || localStorage.getItem('transkep_user');
      if (rawUser) {
        state.user = JSON.parse(rawUser);
        if (window.vueState) window.vueState.user = state.user;
      }
    } catch (e) {}
  }
  if (!state.user) return;
  const viewContainer = document.getElementById('view-container');
  if (!viewContainer) return;

  const initialAvatar = window.getCachedUserAvatar(state.user.nip);
  let headerDiv = document.getElementById('global-profile-header');

  if (!headerDiv) {
    headerDiv = document.createElement('div');
    headerDiv.id = 'global-profile-header';
    headerDiv.className = 'w-full mb-6 no-print';
    headerDiv.setAttribute('v-cloak', '');
    viewContainer.insertBefore(headerDiv, viewContainer.firstChild);

    headerDiv.innerHTML = `
      <div class="glass py-4 px-6 rounded-[24px] border border-slate-800/60 bg-slate-900/50 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl relative overflow-hidden">
         <div class="absolute inset-0 bg-gradient-to-r from-indigo-500/5 to-transparent pointer-events-none"></div>
         <div class="flex items-center gap-5 w-full md:w-auto relative z-10">
            
            <div class="w-[80px] h-[102px] md:w-[88px] md:h-[112px] rounded-xl flex items-center justify-center text-white text-3xl font-black shrink-0 relative overflow-hidden group transition-all" :class="userAvatar ? 'p-[2px] bg-slate-900/90 border border-slate-400/25 shadow-md shadow-black/40' : 'shadow-lg shadow-indigo-500/30 border border-indigo-400/30 bg-gradient-to-br from-indigo-500 to-purple-600'">
               <img v-if="userAvatar" :src="userAvatar" :alt="currentUser ? currentUser.nama : 'Foto Pegawai'" class="w-full h-full object-cover object-top rounded-[10px] relative z-10">
               <template v-else>
                  <div class="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
                  <span class="relative z-10 drop-shadow-md tracking-wider">{{ userInitials }}</span>
               </template>
            </div>

            <div class="flex-1">
               <h2 class="text-xl md:text-2xl font-bold text-white tracking-wide">{{ currentUser.nama }}</h2>
               <p class="text-slate-400 text-xs md:text-sm mb-2 font-medium">{{ currentUser.jabatan }}</p>
               <div class="flex flex-wrap items-center gap-3 mt-1">
                  <span class="px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-[11px] font-mono font-medium text-white tracking-wide shadow-sm shadow-emerald-500/5">NIP: {{ currentUser.nip }}</span>
                  <span class="px-3 py-1.5 bg-purple-500/10 border border-purple-500/20 rounded-xl text-[11px] font-medium text-white tracking-wide shadow-sm shadow-purple-500/5">{{ currentUser.pangkat || '-' }}</span>
               </div>
            </div>
         </div>
         <div class="flex items-center gap-4 w-full md:w-auto justify-end border-t md:border-t-0 border-slate-800/60 pt-4 md:pt-0 relative z-10">
             <div id="sync-status-badge" class="inline-flex items-center"></div>
             <div class="flex items-center gap-2">
               <button @click="openMobileSidebar" title="Buka Menu" class="lg:hidden w-12 h-12 shrink-0 flex items-center justify-center bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-indigo-500/10">
                  <i class="fa-solid fa-bars-staggered text-lg"></i>
               </button>
               <button id="btn-audit-log-desktop" v-if="isStrictAdmin" @click="openAktivitasModal" title="Log Aktivitas & Keamanan (Admin)" class="w-12 h-12 shrink-0 flex items-center justify-center bg-cyan-500/10 hover:bg-cyan-500 border border-cyan-500/25 hover:border-cyan-500 text-cyan-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-cyan-500/10">
                  <i class="fa-solid fa-clock-rotate-left text-lg"></i>
               </button>
               <button id="btn-theme-desktop" @click="toggleTheme" title="Beralih Mode Terang / Gelap" class="w-12 h-12 shrink-0 flex items-center justify-center bg-amber-500/10 hover:bg-amber-500 border border-amber-500/20 hover:border-amber-500 text-amber-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-amber-500/10">
                  <i id="desktop-theme-icon" class="fa-solid fa-sun text-lg"></i>
               </button>
               <button @click="openChangePassword" title="Ganti Kata Sandi" class="w-12 h-12 shrink-0 flex items-center justify-center bg-purple-500/10 hover:bg-purple-500 border border-purple-500/20 hover:border-purple-500 text-purple-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-purple-500/10">
                  <i class="fa-solid fa-key text-lg"></i>
               </button>
               <button @click="logout" title="Keluar Sistem" class="w-12 h-12 shrink-0 flex items-center justify-center bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-xl transition-all duration-300 shadow-lg shadow-rose-500/10">
                  <i class="fa-solid fa-power-off text-lg"></i>
               </button>
            </div>
         </div>
      </div>
    `;

    window.vmGlobalHeader = Vue.createApp({
      data() {
        return { currentUser: state.user, userAvatar: initialAvatar };
      },
      computed: {
        isStrictAdmin() {
          const r = String((this.currentUser && this.currentUser.role) || '').trim().toLowerCase();
          return ['admin', 'super admin', 'administrator'].includes(r);
        },
        userInitials() {
          if (!this.currentUser) return "ID";
          let cleanName = this.currentUser.nama.split(',')[0].replace(/\b(Drs|Dr|H|Hj)\b\.?\s*/gi, '').trim();
          let words = cleanName.split(' ');
          let initials = "";
          if (words.length > 0) initials += words[0].charAt(0).toUpperCase();
          if (words.length > 1) initials += words[1].charAt(0).toUpperCase();
          return initials || "ID";
        }
      },
      methods: {
        openMobileSidebar() { if (window.openMobileSidebar) window.openMobileSidebar(); },
        openAktivitasModal() { if (window.openModalAktivitas) window.openModalAktivitas(); },
        toggleTheme() { if (window.toggleThemeMode) window.toggleThemeMode(); },
        openChangePassword() { if (window.openChangePasswordModal) window.openChangePasswordModal(); },
        logout() { if (window.handleLogout) window.handleLogout(); }
      }
    }).mount('#global-profile-header');
    headerDiv.removeAttribute('v-cloak');

  } else {
    if (window.vmGlobalHeader) {
      window.vmGlobalHeader.currentUser = state.user;
      window.vmGlobalHeader.userAvatar = initialAvatar;
    }
    headerDiv.removeAttribute('v-cloak');
  }

  window.syncActiveUserAvatarFromFirestore(state.user.nip);

  // Sinkronisasi Bar Atas Mobile (Sticky Header HP)
  if (typeof updateMobileProfileUI === 'function') {
    updateMobileProfileUI();
  }
  if (typeof updateThemeIcon === 'function') {
    updateThemeIcon();
  }
}

// -------------------------------------------------------------
// KONTROLER MOBILE TOP APP BAR & REHIDRASI PROFIL HP
// -------------------------------------------------------------
window.updateMobileProfileUI = function () {
  let user = state.user;
  if (!user) {
    try {
      const rawUser = localStorage.getItem('transkep_user_profile') || localStorage.getItem('transkep_user');
      if (rawUser) user = JSON.parse(rawUser);
    } catch (e) { }
  }
  if (!user) return;

  const topBar = document.getElementById('mobile-top-bar');
  if (!topBar) return;

  // 1. Direct DOM injection (0ms Zero-Flicker)
  let cleanName = (user.nama || 'Pegawai').split(',')[0].replace(/\b(Drs|Dr|H|Hj)\b\.?\s*/gi, '').trim();
  let words = cleanName.split(' ');
  let initials = (words[0] ? words[0].charAt(0).toUpperCase() : '') + (words[1] ? words[1].charAt(0).toUpperCase() : '');
  if (!initials) initials = 'ID';
  const cachedAvatar = window.getCachedUserAvatar(user.nip);

  const avatarEl = document.getElementById('mobile-avatar');
  const nameEl = document.getElementById('mobile-user-name');
  const roleEl = document.getElementById('mobile-user-role');

  if (avatarEl && !window.vmMobileNav) {
    if (cachedAvatar) {
      avatarEl.innerHTML = '';
      const img = document.createElement('img');
      img.src = cachedAvatar;
      img.alt = cleanName;
      img.className = 'w-full h-full object-cover object-top';
      avatarEl.appendChild(img);
    } else {
      avatarEl.textContent = initials;
    }
  }
  if (nameEl) nameEl.textContent = cleanName;
  if (roleEl) roleEl.textContent = user.jabatan || 'Pegawai';

  topBar.removeAttribute('v-cloak');
  topBar.classList.remove('hidden');

  // 2. Vue instance binding (Reaktivitas Mulus)
  if (!window.vmMobileNav && typeof Vue !== 'undefined') {
    try {
      const { createApp } = Vue;
      window.vmMobileNav = createApp({
        data() {
          return { currentUser: user, userAvatar: cachedAvatar };
        },
        computed: {
          isStrictAdmin() {
            const r = String((this.currentUser && this.currentUser.role) || '').trim().toLowerCase();
            return ['admin', 'super admin', 'administrator'].includes(r);
          },
          cleanName() {
            if (!this.currentUser || !this.currentUser.nama) return "Pegawai";
            return this.currentUser.nama.split(',')[0].replace(/\b(Drs|Dr|H|Hj)\b\.?\s*/gi, '').trim();
          },
          userInitials() {
            if (!this.currentUser || !this.currentUser.nama) return "ID";
            let cName = this.cleanName;
            let w = cName.split(' ');
            let ini = (w[0] ? w[0].charAt(0).toUpperCase() : '') + (w[1] ? w[1].charAt(0).toUpperCase() : '');
            return ini || "ID";
          }
        }
      }).mount('#mobile-top-bar');
      topBar.removeAttribute('v-cloak');
    } catch (err) {
      console.warn('[MobileNav] Vue mount notice:', err);
    }
  } else if (window.vmMobileNav) {
    window.vmMobileNav.currentUser = user;
    window.vmMobileNav.userAvatar = cachedAvatar;
    topBar.removeAttribute('v-cloak');
  }

  // 3. Update status ikon tema matahari/bulan
  if (typeof updateThemeIcon === 'function') {
    updateThemeIcon();
  }
};

// =========================================================================
// FASE 3B: RESTORE FIREBASE CUSTOM AUTH & AUTHENTICATED DRIVE FILE PROXY
// =========================================================================

function restoreFirebaseAuthSession_(activeNip, sessionToken) {
  if (typeof window.TranskepFirebase === 'undefined' || typeof window.TranskepFirebase.authenticateWithCustomToken !== 'function') {
    return;
  }
  const cleanNip = String(activeNip || '').replace(/['"\s]/g, '').trim();
  const savedRole = (typeof localStorage !== 'undefined' ? (localStorage.getItem('transkep_user_role') || '') : '');
  const fbAuth = (typeof firebase !== 'undefined' && typeof firebase.auth === 'function') ? firebase.auth() : null;

  const fetchAndSignInCustomToken = () => {
    if (cleanNip && sessionToken) {
      invokeBackendRpc_('getFirebaseCustomToken', activeNip, sessionToken)
        .then((res) => {
          const cTok = (res && res.status === 'success' && res.customToken) ? res.customToken : null;
          let errReason = '';
          if (!cTok) {
            errReason = (res && res.message)
              ? String(res.message)
              : 'Server getFirebaseCustomToken mengembalikan token kosong (periksa FIREBASE_SERVICE_ACCOUNT_JSON & versi deploy GAS).';
            console.warn('⚠️ [TRANSKEP Auth] Respons getFirebaseCustomToken:', errReason);
          }
          window.TranskepFirebase.authenticateWithCustomToken(cTok, {
            nip: cleanNip,
            role: savedRole,
            authError: errReason
          });
        })
        .catch((err) => {
          const errReason = (err && err.message) ? String(err.message) : 'Gagal memanggil getFirebaseCustomToken di Apps Script.';
          window.TranskepFirebase.authenticateWithCustomToken(null, {
            nip: cleanNip,
            role: savedRole,
            authError: errReason
          });
        });
    } else {
      window.TranskepFirebase.authenticateWithCustomToken(null, {
        nip: cleanNip,
        role: savedRole,
        authError: 'Sesi login lokal tidak lengkap (NIP/Token kosong).'
      });
    }
  };

  if (fbAuth && fbAuth.currentUser && String(fbAuth.currentUser.uid || '').trim() === cleanNip && cleanNip) {
    fbAuth.currentUser.getIdTokenResult()
      .then((tokRes) => {
        const claimRole = (tokRes && tokRes.claims && tokRes.claims.role) ? String(tokRes.claims.role).trim() : '';
        const roleMatch = Boolean(claimRole) && (!savedRole || claimRole.toLowerCase() === savedRole.trim().toLowerCase());
        if (roleMatch) {
          window.TranskepFirebase._authNip = cleanNip;
          window.TranskepFirebase._authRole = claimRole;
          window.TranskepFirebase._lastAuthError = '';
          window.TranskepFirebase._authReady = true;
          window.TranskepFirebase._authResolved = true;
          window.TranskepFirebase._flushAuthQueue();
        } else {
          fetchAndSignInCustomToken();
        }
      })
      .catch(() => {
        fetchAndSignInCustomToken();
      });
    return;
  }

  fetchAndSignInCustomToken();
}

function invokeBackendRpc_(methodName, ...args) {
  if (typeof window !== 'undefined' && window.TranskepAPI && typeof window.TranskepAPI.call === 'function') {
    return window.TranskepAPI.call(methodName, ...args);
  }
  return new Promise((resolve, reject) => {
    if (typeof google === 'undefined' || !google.script || !google.script.run || typeof google.script.run[methodName] !== 'function') {
      return reject(new Error('Layanan server backend tidak tersedia.'));
    }
    const runner = google.script.run
      .withSuccessHandler(resolve)
      .withFailureHandler((err) => {
        reject(new Error((err && err.message) ? err.message : String(err || 'Gagal menghubungi server.')));
      });
    runner[methodName].apply(runner, args);
  });
}

function resolveDriveBlobResponse_(rpcPromise, defaultFileName, defaultErrMsg) {
  return rpcPromise.then((res) => {
    if (res && res.status === 'success' && res.base64) {
      try {
        const blobUrl = window.base64ToBlobUrl(res.base64, res.mimeType || 'application/pdf');
        return {
          blobUrl,
          mimeType: res.mimeType || 'application/pdf',
          fileName: res.fileName || defaultFileName
        };
      } catch (eConv) {
        throw new Error('Gagal mendekode berkas Drive: ' + (eConv.message || eConv));
      }
    }
    throw new Error((res && res.message) ? res.message : defaultErrMsg);
  });
}

window.base64ToBlobUrl = function (base64, mimeType) {
  const cleanB64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binStr = atob(cleanB64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'application/pdf' });
  return URL.createObjectURL(blob);
};

window.fetchSecureDriveBlobUrl = function (urlOrId) {
  const cleanUrl = String(urlOrId || '').trim();
  if (!cleanUrl || cleanUrl === '-' || cleanUrl === '#') {
    return Promise.reject(new Error('Tautan berkas tidak tersedia.'));
  }
  const nip = localStorage.getItem('transkep_active_nip') || '';
  const token = localStorage.getItem('transkep_session_token') || '';
  if (!nip || !token) {
    return Promise.reject(new Error('Sesi tidak valid. Silakan login kembali.'));
  }
  return resolveDriveBlobResponse_(
    invokeBackendRpc_('getDriveFileBlob', cleanUrl, nip, token),
    'dokumen.pdf',
    'Gagal memuat berkas dari Google Drive.'
  );
};

function renderBlobTabOrDownload_(fetcherPromise, title) {
  const safeTitle = String(title || 'Dokumen TRANSKEP').replace(/[<>"'&]/g, '');
  const newTab = window.open('about:blank', '_blank');
  if (newTab) {
    newTab.document.write(
      '<!DOCTYPE html><html><head><title>' + safeTitle + '</title></head>' +
      '<body style="background:#020617;color:#cbd5e1;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;gap:12px;">' +
      '<div style="font-size:15px;font-weight:700;">Memuat Dokumen Aman TRANSKEP...</div>' +
      '<div style="font-size:12px;color:#64748b;">Mengunduh melalui Proxy Drive terautentikasi...</div>' +
      '</body></html>'
    );
    newTab.document.close();
  }

  return fetcherPromise
    .then((res) => {
      if (newTab && !newTab.closed) {
        newTab.location.replace(res.blobUrl);
      } else {
        const a = document.createElement('a');
        a.href = res.blobUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setTimeout(() => { try { URL.revokeObjectURL(res.blobUrl); } catch (e) {} }, 300000);
      return res;
    })
    .catch((err) => {
      const msg = (err && err.message) ? err.message : String(err);
      if (newTab && !newTab.closed) {
        newTab.document.body.innerHTML =
          '<div style="text-align:center;max-width:440px;padding:24px;background:#0f172a;border:1px solid #334155;border-radius:14px;">' +
          '<div style="color:#f87171;font-weight:700;font-size:15px;margin-bottom:8px;">Gagal Membuka Berkas</div>' +
          '<div style="color:#94a3b8;font-size:13px;">' + msg.replace(/[<>"'&]/g, '') + '</div></div>';
      }
      if (typeof window.showNotify === 'function') {
        window.showNotify('Gagal Membuka Berkas', msg, 'error');
      }
      throw err;
    });
}

window.openSecureDriveFile = function (urlOrId, title) {
  return renderBlobTabOrDownload_(window.fetchSecureDriveBlobUrl(urlOrId), title || 'Dokumen Drive');
};

window.openMagicDriveFile = function (magicToken, title) {
  const cleanTok = String(magicToken || '').trim();
  if (!cleanTok) {
    const err = new Error('Token Magic Link tidak valid.');
    if (typeof window.showNotify === 'function') {
      window.showNotify('Gagal Membuka Berkas', err.message, 'error');
    }
    return Promise.reject(err);
  }
  const promise = resolveDriveBlobResponse_(
    invokeBackendRpc_('getMagicFilePreview', cleanTok),
    'lampiran_cuti.pdf',
    'Gagal memuat lampiran cuti.'
  );
  return renderBlobTabOrDownload_(promise, title || 'Lampiran Cuti');
};

window.bindTkHorizontalScrollTracks = function bindTkHorizontalScrollTracks() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const tracks = document.querySelectorAll('.tk-tab-scroll');
  tracks.forEach((track) => {
    if (!track || (track.dataset && track.dataset.tkWheelBound === '1')) return;
    if (track.dataset) track.dataset.tkWheelBound = '1';
    track.addEventListener('wheel', (e) => {
      if (track.scrollWidth <= track.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        track.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  });
};

window.initTkHorizontalScroll = function initTkHorizontalScroll() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof document.addEventListener !== 'function' || window._tkHorizontalScrollBound) return;
  window._tkHorizontalScrollBound = true;

  window.bindTkHorizontalScrollTracks();
  document.addEventListener('DOMContentLoaded', () => {
    window.bindTkHorizontalScrollTracks();
  });

  let drag = null;
  let suppressClickUntil = 0;

  function onDragMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
      drag.track.classList.add('is-dragging');
    }
    if (drag.moved) {
      drag.track.scrollLeft = drag.startScrollLeft - dx;
    }
  }

  function endDrag() {
    if (!drag) return;
    document.removeEventListener('mousemove', onDragMove);
    drag.track.classList.remove('is-dragging');
    if (drag.moved) {
      suppressClickUntil = Date.now() + 120;
    }
    drag = null;
  }

  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const track = e.target && e.target.closest ? e.target.closest('.tk-tab-scroll') : null;
    if (!track || track.scrollWidth <= track.clientWidth + 1) return;
    drag = {
      track,
      startX: e.clientX,
      startScrollLeft: track.scrollLeft,
      moved: false
    };
    document.addEventListener('mousemove', onDragMove);
  });

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('mouseup', endDrag);
    window.addEventListener('blur', endDrag);
  } else {
    document.addEventListener('mouseup', endDrag);
  }

  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
};
window.initTkHorizontalScroll();

;(function () {
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && window._pendingLoginSubmit && typeof handleLogin === 'function') {
    window._pendingLoginSubmit = false;
    setTimeout(function () { if (!window._isLoggingIn) handleLogin(); }, 30);
  }
})();
