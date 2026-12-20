# SPESIFIKASI KEBUTUHAN PRODUK (PRD) & MASTER CONTEXT: TRANSKEP
> [!NOTE]
> Dokumen ini dirampingkan sesuai prinsip **Clean Context** (hanya memuat arsitektur, skema, dan aturan aktif terkini).
> Arsip riwayat tahap pengembangan lama tersimpan di `scratch/archive_prd.md`.

--------------------------------------------------------------------------------
ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT SISTEM)
--------------------------------------------------------------------------------

### 1. Nama Projek & Problem Statement
- **Nama Aplikasi:** TRANSKEP (Transparansi Kepegawaian) — Pengadilan Agama Indramayu.
- **Tujuan Sistem:** Digitalisasi terpadu pengelolaan administrasi kepegawaian, pengajuan izin & cuti mandiri, penerbitan surat tugas dinas (ST/SPD/Plh), pemantauan SKP/E-Kinerja, penataan SK & SOP kedinasan, layanan E-Office (KGB & Paket Rapat), serta penilaian kinerja berkala (PKP/PCK).

### 2. Peran Pengguna (User Roles)
1. **Pegawai / PNS / PPPK:** Melihat dashboard kuota cuti & profil, mengajukan cuti/IP/IK/WFH, mengisi SKP & target PKP/PCK, mengunduh dokumen cetak, melihat arsip SK/SOP.
2. **Atasan Langsung / Verifikator:** Memeriksa dan menyetujui/menolak/mengubah permohonan cuti, izin, WFH, dan realisasi kinerja bawahan.
3. **Pejabat Berwenang / Pimpinan:** Menyetujui Surat Tugas (ST/SPD/Plh) dan menandatangani SKP/penilaian kinerja.
4. **Admin / Operator Kepegawaian:** Kelola direktori pegawai & foto profil, rekapitulasi global, master SK/SOP, E-Office (KGB & Rapat), dan konfigurasi surat.

### 3. Alur Kerja Inti (Core User Flow)
1. Login dengan NIP & Kata Sandi -> Sesi disimpan di `localStorage` (`transkep_user`, `transkep_token`, `transkep_user_role`). Jika login menggunakan sandi sementara `TR-XXXXXX`, modal ganti kata sandi otomatis muncul.
2. Masuk ke Dashboard: Ringkasan sisa cuti, monitoring ketidakhadiran, peringatan dini TMT (KGB/KP/Pensiun), grafik demografi (Chart.js), pencarian pegawai, dan pintasan menu.
3. Navigasi Menu: Sidebar (desktop) dan bottom app bar (mobile) dengan client-side switching.

--------------------------------------------------------------------------------
ZONA BAWAH: MASTER CONTEXT & ARSITEKTUR TERKINI (LIVING CONTEXT)
--------------------------------------------------------------------------------

### 1. Arsitektur & Lingkungan Aktif (v3.9.76)
- **Frontend Web App (PWA):** Modular Vanilla JS + Vue.js 3 (CDN) + TailwindCSS + FontAwesome 6, *Zero-Bundler* (tanpa Node build tool).
  - Entry point: `index.html` + `sw.js` (PWA Service Worker aktif di versi **`v3.9.76`**) + `manifest.json`.
  - Core shell & utilitas: `core/` (`api.js`, `core.js`, `firebase.js`, `login.js`, `sidebar.js`, `particles.js`, `app.js`, serta template shell `view_*.html`).
  - Domain modul: `modules/<fitur>/` (`dashboard`, `permohonan`, `pkp`, `jobdes`, `sk`, `sop`, `kinerja`, `eoffice`, `pegawai`, `referensi`, `pdf_viewer`). Setiap modul dipisahkan menjadi `view_<modul>.html` (UI), `<modul>.js` (Controller), dan `<modul>_data.js` (Data Service).
- **Backend Dual-Mode (GAS):** Google Apps Script (`code.js`, `setup.js`, `api_router.js`, serta folder modul backend `dashboard/`, `permohonan/`, `pkp/`, `sk/`, `sop/`, `kinerja/`, `eoffice/`, `pegawai/`). Mendukung mode HTML (`doGet`) dan JSON API (`?api=true` / `doPost`), di-deploy via `@google/clasp`.
- **Database Hybrid:**
  - **Google Sheets:** Database utama kepegawaian (`user_data`, `cuti_log`, `st_log`, `log_reset_pass`, dll.) + Google Drive privat untuk arsip dokumen/foto/audio rapat.
  - **Cloud Firestore (`transkep-314c0`, region `asia-southeast2`):** Koleksi aktif `master_kinerja`, `pkp_documents`, `pck_documents`, `pck_rekapitulasi`, `eoffice_kgb`, `eoffice_rapat`, `user_avatars`, dan dokumen SK/SOP/Jobdes, diamankan oleh `firestore.rules`.
- **Integrasi Eksternal & Otomasi (n8n / WAHA):**
  - **WAHA (WhatsApp Gateway):** Reset sandi sementara (`TR-XXXXXX`) dan Magic Link persetujuan cuti berjenjang.
  - **n8n Workflows (`n8n/`):** AI Notulis Rapat (rekaman audio/transkrip -> JSON Notula via Gemini), serta otomasi permintaan nomor surat keluar & suntik PDF MYSIMS (KGB & Undangan Rapat).

### 2. Standar Keamanan & Ketahanan Aktif
- **Autentikasi & RBAC:** Password di-hash Salted SHA-256 (`hashPassword_` / `verifyPasswordHash_`); sesi di-cache di `CacheService`; endpoint admin/operator dilindungi `cekOtorisasiAdmin` / `cekOtorisasiAdminOrOperator`; fungsi internal GAS dikunci sufiks `_`; secret disimpan di `PropertiesService`.
- **Sanitasi & Anti-XSS/Injection:** Hindari `v-html` pada input user (gunakan `{{ }}` atau `data-*`); gunakan `sanitizeRowArray` pada penulisan Google Sheets; upload file melalui `validateUploadedFile_` dan akses proxy Drive privat tanpa `ANYONE_WITH_LINK`.
- **Firestore Rules Budget:** Menjaga `firestore.rules` tetap di bawah batas 1.000 ekspresi CEL Cloud Firestore (divalidasi oleh `tests/verify_firestore_schema.js`).
- **UI & UX Guard:** Kunci tombol anti double-submit + indikator loading (`try/finally`) aktif di seluruh form; upload PDF/Word SK & SOP memakai parser lokal (`vendor/pdf.min.js`, `modules/sk/sk_doc_parser.js`); foto profil di header memakai bingkai vertikal `user_avatars/{nip}`; tabel SOP (Daftar SOP & Rekap per Pegawai) memakai pola `<table>` berbingkai inset seragam (`border-slate-900 rounded-2xl`) selaras dengan tabel SK; mode `.light-mode` di `css/stylesheet.css` & `css/sk_builder.css` (Tahap 218 & 220) memberlakukan `color-scheme: light` (termasuk `input[type="date"]`), permukaan modal & bagan `.sk-tree-node` solid terang, pengecualian kotak border pada `input[type="range"]`, override gradient/panel gelap (`from-*-950`, `bg-*-950/*`, `bg-sky/emerald-900`), kontras WCAG AA (termasuk `fuchsia`, `violet`, `teal`, `purple` serta toolbar/badge/tab di luar modal), perbaikan selektor hover tombol tutup (X) agar tidak mewarnai tombol Batal/tab/stepper/segmented control menjadi merah, header modal Ganti Sandi & segmented control Pegawai terbaca tajam, serta teks putih solid pada tombol aksi (`cyan`, `sky`, `teal`, `violet`, `fuchsia`, `rose/90`, `gradient`), badge notifikasi `bg-rose-500`, avatar inisial, state hover tombol aksi semi-transparan, serta menu aktif sidebar Light Mode (`#main-sidebar button[id^="nav-"].bg-gradient-to-r`) dengan pengecualian `:not([id^="nav-"])` agar teks/ikon tetap gelap/cyan tegas dan garis kanan cyan menyala.
- **Dual-Theme Semantic Token Architecture (`--tk-*` & `.tk-*`) & Mobile UI/UX Lengkap Fase 1–3B (Tahap 222–225):** Seluruh token permukaan, border, teks, aksen, status, shadow, dan scrollbar didefinisikan simetris di `:root` (Dark) dan `body.light-mode` (Light) pada `css/stylesheet.css` (tervalidasi uji paritas otomatis di `tests/verify_fase3b.js`); setiap fitur/komponen UI baru wajib memakai `--tk-*` atau primitif `.tk-*` (`.tk-card`, `.tk-card-flat` zero-blur, `.tk-card-subtle`, `.tk-surface`, `.tk-tab-track`, `.tk-tab-pill`, `.tk-btn-secondary`, `.tk-btn-emerald-soft`, `.tk-mobile-sheet`, `.tk-mobile-popover`). Scrollbar di `css/custom.css` memakai `var(--tk-scrollbar-thumb)`. Mobile shell (`css/mobile.css`, `core/view_mobile_nav.html`, `core/sidebar.js`, `core/core.js`) beradaptasi penuh Dark/Light dengan `#badge-permohonan-mob`. **Fase 1 (Permohonan):** tab 1-baris scrollable, hierarki aksi 2 baris + klik-toggle `Pengajuan Lain`, 3 Mobile Card List (`md:hidden`), modal form responsif. **Fase 2 (Dashboard, PKP/PCK, E-Kinerja):** Dashboard `.tk-mobile-popover` + filter 2 baris + `#chartCarousel` proporsional; PKP/PCK 6 Mobile Card List + 2 Fullscreen Mobile Card Editor; E-Kinerja Mobile Card List (`openSecureFile`) & modal responsif. **Fase 3A (E-Office, Jadwal Apel, Direktori Pegawai):** E-Office (0 `backdrop-blur`, 0 `.glass`) filter grid 2 kolom + Mobile Card List (`.tk-card-flat`) dengan inline status KGB (`v-if`); Jadwal Apel (0 `backdrop-blur`) tab `no-scrollbar` + Mobile Card Editor (`.tk-card-flat`); Direktori Pegawai anti double-scroll, grid utilitas 4 kolom, Mobile Card List + panel detail expandable (modal `showModalPegawai` Tahap 214 utuh). **Fase 3B Final (SK, SOP, Jobdes, Referensi, Aktivitas, Login & Global Modals):** SK & SOP tab `.tk-tab-track` + `no-scrollbar` + masing-masing 2 Mobile Card List (Daftar + Rekap Pegawai dengan panel expandable); Jobdes label responsif `w-24 sm:w-32` & blok `.tk-card-subtle`; Referensi `h-[90dvh]`; Log Aktivitas Admin tab/filter grid 2 kolom + 2 Mobile Card List (Aktivitas & Insiden); Login `min-h-[100dvh]`; Global Modals `max-h-[92dvh] overflow-y-auto`. (`view_sk_builder.html`, seluruh backend, `firestore.rules`, `n8n/`, file `*.js` controller/data service, dan tabel desktop tetap utuh 100%.)
- **Brankas Privat TTD & Stempel Dinas Cuti (Tahap 211–219):** Scan TTD basah pegawai dan Stempel Dinas PA Indramayu (`STEMPEL_DINAS_TRANSKEP.png`) disimpan privat di folder Drive `Brankas TTD Pegawai TRANSKEP` (metadata kalibrasi stempel di `PropertiesService`, akses terotorisasi via `getCutiAuthorizedSignatures` & audit `TTD_VAULT`, dikelola Admin di Manajemen Pegawai). Stempel Dinas hanya ditempel di atas TTD basah Pejabat Berwenang saat mode `wet` aktif, status Pejabat **Disetujui**, dan TTD basah Pejabat tersedia (tidak pernah muncul di atas QR atau status non-setuju), seragam di 3 jalur cetak Cuti (HTML print, PDF TTE `pdf-lib`, dan PDF server GAS/MYSIMS).
- **AI Lock Notula Rapat (Tab 3 E-Office Rapat):** Centang kunci AI tersedia pada **A. Pengarahan Umum** (`pengarahan_umum_ai_locked` di `eoffice_rapat` / `firestore.rules`) dan di kolom paling kiri setiap baris **B. Pembahasan Per Pembicara** (`ai_locked` per item di `pembahasan_json`), dilengkapi tombol cepat **Kunci Semua / Buka Semua** per pembicara dan tampilan adaptif HP/tablet. Penegakan kunci dilakukan via **Hard Lock** di `applyAiNotulenToForm` (berlaku untuk mode `merge` maupun `replace`), dikirim sebagai konteks anti-duplikat ke prompt `n8n/transkep-ai-notulen.json`, serta ikut disimpan/dikembalikan oleh fitur Undo AI.

### 3. Verifikasi & Pengujian
- Suite regresi lokal tersedia di folder `tests/` (`verify_fase1.js`, `verify_fase3a.js`, `verify_fase3b.js`, `verify_firestore_schema.js`, `verify_n8n_ai_assistant.js`).
- Validasi versi build PWA di `tests/verify_fase3b.js` (termasuk blok Tahap 160–162 & Tahap 219) menggunakan pengecekan paritas semver 3-titik dinamis (`index.html` top, loader fallback, dan `sw.js` `CACHE_NAME`) dengan batas anti-regresi `>= 3.9.67` tanpa string versi *hardcoded*.
- Panduan keamanan berkala mengacu pada `SECURITY_CHECKLIST.md`.
