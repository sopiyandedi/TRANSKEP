// ==========================================
// FILE: permohonan.gs
// Deskripsi: Backend Controller untuk Cuti & Dinas Luar (Aman & Terpusat)
// ==========================================

// Helper internal: Cek irisan tanggal cuti aktif pegawai di sisi server (anti bypass multi-tab)
function parseCutiDateSafeServer_(dateStr) {
  if (typeof parseYmdSafe_ === 'function') {
    const d = parseYmdSafe_(dateStr);
    if (d) return d;
  }
  const s = String(dateStr || '').trim();
  if (!s) return null;
  const parts = s.includes('/') ? s.split('/') : s.split('-');
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 12, 0, 0);
      return isNaN(d.getTime()) ? null : d;
    } else {
      const yr = parts[2].length === 2 ? parseInt('20' + parts[2], 10) : parseInt(parts[2], 10);
      const d = new Date(yr, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10), 12, 0, 0);
      return isNaN(d.getTime()) ? null : d;
    }
  }
  const fb = new Date(s);
  return isNaN(fb.getTime()) ? null : new Date(fb.getFullYear(), fb.getMonth(), fb.getDate(), 12, 0, 0);
}

function hasCutiDateOverlapServer_(cutiData, targetNip, tglMulaiStr, tglSelesaiStr, excludeId) {
  const newStart = parseCutiDateSafeServer_(tglMulaiStr);
  const newEnd = parseCutiDateSafeServer_(tglSelesaiStr);
  if (!newStart || !newEnd) return false;
  newStart.setHours(0, 0, 0, 0);
  newEnd.setHours(23, 59, 59, 999);

  const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
  const cleanTarget = norm(targetNip);
  const cleanExclude = String(excludeId || '').trim();

  for (let i = 1; i < cutiData.length; i++) {
    const row = cutiData[i];
    if (!row || !row[0]) continue;
    if (cleanExclude && String(row[0]).trim() === cleanExclude) continue;
    if (norm(row[2]) !== cleanTarget) continue;

    const st = String(row[7] || '').trim().toLowerCase();
    if (st === 'ditolak' || st === 'dibatalkan') continue;

    const exStart = parseCutiDateSafeServer_(row[4]);
    const exEnd = parseCutiDateSafeServer_(row[5]);
    if (!exStart || !exEnd) continue;
    exStart.setHours(0, 0, 0, 0);
    exEnd.setHours(23, 59, 59, 999);

    if (newStart <= exEnd && newEnd >= exStart) return true;
  }
  return false;
}

function addCutiLog(payload, aktorNip, clientToken) {
  try {
    const sess = (typeof resolveCallerSession_ === 'function')
      ? resolveCallerSession_(aktorNip, clientToken)
      : (cekOtorisasi(aktorNip, clientToken) ? { nip: normalizeNipKey_(aktorNip), role: '' } : null);
    if (!sess) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
    const targetNip = norm(payload && payload.nip);
    const isOwner = (targetNip !== '' && targetNip === norm(sess.nip));
    const isAdmin = (typeof isAdminRole_ === 'function') ? isAdminRole_(sess.role) : cekOtorisasiAdmin(aktorNip, clientToken);
    if (!isOwner && !isAdmin) {
      return { status: 'error', message: 'Akses Ditolak: Anda hanya berwenang mengajukan cuti untuk NIP Anda sendiri.' };
    }

    let validatedCutiUpload = null;
    if (payload.fileData && payload.fileName && payload.fileMimeType) {
      validatedCutiUpload = (typeof validateUploadedFile_ === 'function')
        ? validateUploadedFile_(payload.fileData, payload.fileName, payload.fileMimeType, {
            allowPdf: true,
            allowImages: true,
            allowZip: false,
            maxBytes: 5 * 1024 * 1024
          })
        : null;
    }

    const calc = hitungHariKerjaCuti_(payload.tgl_mulai, payload.tgl_selesai);
    const durasi = calc.durasi;
    if (payload.jenis !== 'Dinas Luar' && durasi <= 0) {
      throw new Error("Rentang tanggal yang dipilih seluruhnya merupakan akhir pekan atau Hari Libur Nasional / Cuti Bersama (0 hari kerja efektif).");
    }

    const lock = (typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function')
      ? LockService.getScriptLock()
      : null;
    if (lock && !lock.tryLock(15000)) {
      return { status: 'error', message: 'Sistem sedang memproses transaksi cuti lain. Silakan coba beberapa detik lagi.' };
    }

    let responsePayload = null;
    let pendingWaPayload = null;

    try {
      const ss = getDB();
      const activeYear = ensureAnnualCutiRollover_(ss);
      let sheetCuti = ss.getSheetByName('cuti_log');
      if (!sheetCuti) sheetCuti = ss.insertSheet('cuti_log');
      const sheetUser = ss.getSheetByName('user_data');

      const cutiData = readCutiSheetDecrypted_(sheetCuti);
      if (payload.jenis !== 'Dinas Luar' && hasCutiDateOverlapServer_(cutiData, targetNip, payload.tgl_mulai, payload.tgl_selesai, '')) {
        throw new Error("Pengajuan ditolak: terdapat pengajuan cuti aktif lain pada rentang tanggal tersebut.");
      }

      const uData = readUserSheetDecrypted_(sheetUser);
      let rowIndex = -1; let namaPegawaiPemohon = "";
      for (let i = 1; i < uData.length; i++) {
        if (norm(uData[i][0]) === targetNip) { rowIndex = i + 1; namaPegawaiPemohon = uData[i][1]; break; }
      }
      if (rowIndex === -1) throw new Error("Pegawai tidak ditemukan.");

      // H1: Validasi anti-self-approval untuk Atasan Langsung & Pejabat Berwenang
      if (typeof validateApproverAssignment_ === 'function') {
        const chkAtasan = validateApproverAssignment_(targetNip, payload.atasan_nip, 'Atasan Langsung', ss, sess.role, { required: false });
        if (!chkAtasan.ok) throw new Error(chkAtasan.message);
        const chkPejabat = validateApproverAssignment_(targetNip, payload.pejabat_nip, 'Pejabat Berwenang', ss, sess.role, { required: false });
        if (!chkPejabat.ok) throw new Error(chkPejabat.message);
      }

      let fileUrl = "";
      if (payload.fileData && payload.fileName && payload.fileMimeType) {
        const folderName = "Bukti Cuti TRANSKEP";
        let folders = DriveApp.getFoldersByName(folderName);
        let folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

        const safeExt = validatedCutiUpload ? validatedCutiUpload.ext : 'pdf';
        const safeBytes = validatedCutiUpload ? validatedCutiUpload.bytes : Utilities.base64Decode(payload.fileData);
        const safeMime = validatedCutiUpload ? validatedCutiUpload.blobMimeType : payload.fileMimeType;
        const safeNipSlug = String(payload.nip || '').replace(/[^a-zA-Z0-9_-]/g, '');
        const safeJenisSlug = String(payload.jenis || 'Cuti').replace(/[^a-zA-Z0-9_-]/g, '_');
        const generateName = "Bukti_" + safeJenisSlug + "_" + safeNipSlug + "_" + new Date().getTime() + "." + safeExt;

        const blob = Utilities.newBlob(safeBytes, safeMime, generateName);
        const file = folder.createFile(blob);
        if (typeof setPrivateDriveSharing_ === 'function') setPrivateDriveSharing_(file);
        if (typeof registerDriveFileAcl_ === 'function') registerDriveFileAcl_(file.getId(), [payload.nip, payload.atasan_nip, payload.pejabat_nip]);
        fileUrl = file.getUrl();
      }

      // Potong saldo terpusat (SE SEKMA No. 13 Tahun 2019 & SKB 3 Menteri)
      const historyJson = potongSaldoCutiServer_(sheetUser, rowIndex, payload.jenis, durasi, activeYear);
      // Safe Migration: simpan plh_nip di JSON history (kolom 17) agar kolom 13 murni untuk catatan_pejabat
      const cleanPlhNip = norm(payload.plh_nip);
      if (cleanPlhNip && cleanPlhNip !== '-') historyJson.plh_nip = cleanPlhNip;

      const uniquePrefix = payload.jenis === 'Dinas Luar' ? "DL-" : "CUTI-";
      const newId = uniquePrefix + new Date().getTime() + Math.floor(Math.random() * 1000);
      const tglForm = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy');

      // C1: Hanya Admin/Operator yang boleh membuat Dinas Luar langsung berstatus Disetujui
      const statusAwal = (payload.jenis === 'Dinas Luar' && isAdmin) ? 'Disetujui' : 'Menunggu';

      const magicToken = (typeof generateMagicCutiToken_ === 'function')
        ? generateMagicCutiToken_(14)
        : (Utilities.getUuid() + '.' + (new Date().getTime() + 14 * 86400000));
      sheetCuti.appendRow(sanitizeRowArray([
        newId, tglForm, encryptField_(payload.nip), payload.jenis, payload.tgl_mulai, payload.tgl_selesai, payload.alasan,
        statusAwal, '', encryptField_(payload.atasan_nip || '-'), encryptField_(payload.pejabat_nip || '-'), durasi, '', statusAwal, statusAwal, encryptField_(payload.alamat || '-'), JSON.stringify(historyJson), fileUrl, magicToken, ''
      ]));

      if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();

      // Siapkan notifikasi WA Magic Link ke Atasan Langsung (dikirim setelah lock dilepas)
      const normAtasanNip = norm(payload.atasan_nip);
      const normPejabatNip = norm(payload.pejabat_nip);
      if (payload.jenis !== 'Dinas Luar' && normAtasanNip && normAtasanNip !== '-') {
        let atasanPhone = "";
        let namaAtasan = "";
        for (let u = 1; u < uData.length; u++) {
          if (norm(uData[u][0]) === normAtasanNip) {
            namaAtasan = uData[u][1];
            atasanPhone = String(uData[u][4] || '');
            break;
          }
        }

        if (atasanPhone && atasanPhone.length > 8) {
          const isDualRole = (normPejabatNip !== '' && normAtasanNip === normPejabatNip);
          const roleLabel = isDualRole ? 'Atasan Langsung & Pejabat Berwenang' : 'Atasan Langsung';
          const magicLink = "https://sso.pa-indramayu.go.id/?action=review_cuti&token=" + magicToken;
          const msgWa = "*TRANSKEP - USULAN CUTI PEGAWAI* 📋\n\n" +
            "Yth. Bapak/Ibu *" + namaAtasan + "* (" + roleLabel + "),\n\n" +
            "Terdapat pengajuan cuti baru yang membutuhkan persetujuan Anda:\n\n" +
            "👤 *Pemohon:* " + namaPegawaiPemohon + "\n" +
            "🆔 *NIP:* " + targetNip + "\n" +
            "🏷️ *Jenis:* Cuti " + payload.jenis + "\n" +
            "📅 *Periode:* " + payload.tgl_mulai + " s.d " + payload.tgl_selesai + " (" + durasi + " hari kerja)\n" +
            "📝 *Alasan:* " + (payload.alasan || '-') + "\n\n" +
            "Silakan klik tautan di bawah ini untuk melihat detail lengkap dan memberikan persetujuan langsung (tanpa perlu login):\n" +
            "👉 " + magicLink;

          pendingWaPayload = {
            phone: atasanPhone,
            text: msgWa,
            meta: {
              jenis_pesan: 'cuti_usulan',
              nama_tujuan: namaAtasan,
              nama_pemohon: namaPegawaiPemohon,
              nip: targetNip,
              jenis_cuti: payload.jenis,
              periode: payload.tgl_mulai + " s.d " + payload.tgl_selesai,
              durasi: durasi,
              alasan: payload.alasan || '-',
              magic_link: magicLink
            }
          };
        }
      }

      responsePayload = {
        status: 'success',
        message: 'Pengajuan Cuti berhasil disimpan.',
        data: { id: newId, tgl_pengajuan: tglForm, durasi: durasi, history: JSON.stringify(historyJson), fileUrl: fileUrl, status: statusAwal }
      };
    } finally {
      if (lock) {
        try { lock.releaseLock(); } catch (eLock) {}
      }
    }

    if (pendingWaPayload && typeof sendWhatsAppMessage_ === 'function') {
      try {
        sendWhatsAppMessage_(pendingWaPayload.phone, pendingWaPayload.text, pendingWaPayload.meta);
      } catch (errWa) {
        Logger.log("Gagal kirim notif WA cuti ke atasan: " + errWa.toString());
      }
    }

    return responsePayload;
  } catch (err) { return { status: 'error', message: err.toString() }; }
}

// TRANSKEP UPDATE: Algoritma Saldo Khusus untuk Mode Edit Tahap 3
function updateCutiLog(payload, aktorNip, clientToken) {
  try {
    const sess = (typeof resolveCallerSession_ === 'function')
      ? resolveCallerSession_(aktorNip, clientToken)
      : (cekOtorisasi(aktorNip, clientToken) ? { nip: normalizeNipKey_(aktorNip), role: '' } : null);
    if (!sess) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    // Validasi file upload SEBELUM lock, Drive, atau mutasi saldo
    let validatedCutiEditUpload = null;
    if (payload.fileData && payload.fileName && payload.fileMimeType) {
      validatedCutiEditUpload = (typeof validateUploadedFile_ === 'function')
        ? validateUploadedFile_(payload.fileData, payload.fileName, payload.fileMimeType, {
            allowPdf: true,
            allowImages: true,
            allowZip: false,
            maxBytes: 5 * 1024 * 1024
          })
        : null;
    }

    const lock = (typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function')
      ? LockService.getScriptLock()
      : null;
    if (lock && !lock.tryLock(15000)) {
      return { status: 'error', message: 'Sistem sedang memproses transaksi cuti lain. Silakan coba beberapa detik lagi.' };
    }

    try {
      const ss = getDB();
      const activeYear = ensureAnnualCutiRollover_(ss);
      const sheetCuti = ss.getSheetByName('cuti_log');
      const sheetUser = ss.getSheetByName('user_data');
      if (!sheetCuti || !sheetUser) throw new Error("Database belum siap.");

      const cutiData = readCutiSheetDecrypted_(sheetCuti);
      let rowIndexCuti = -1; let logLama = null;
      for (let i = 1; i < cutiData.length; i++) {
        if (String(cutiData[i][0]) === String(payload.id)) { rowIndexCuti = i + 1; logLama = cutiData[i]; break; }
      }

      if (rowIndexCuti === -1) throw new Error("Data transaksi cuti tidak ditemukan.");

      const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
      const ownerNip = norm(logLama[2]);
      const payloadNip = norm(payload && payload.nip);
      const isAdmin = (typeof isAdminRole_ === 'function') ? isAdminRole_(sess.role) : cekOtorisasiAdmin(aktorNip, clientToken);
      if ((ownerNip !== norm(sess.nip) || payloadNip !== ownerNip) && !isAdmin) {
        throw new Error("Akses Ditolak: Anda hanya berwenang mengubah pengajuan cuti milik sendiri.");
      }

      // Kunci edit bila status utama ATAU pertimbangan Atasan Langsung sudah bukan 'Menunggu'
      if (String(logLama[7] || '').trim() !== 'Menunggu' || String(logLama[13] || '').trim() !== 'Menunggu') {
        throw new Error("Anda tidak dapat mengubah cuti yang sudah diproses Atasan Langsung.");
      }

      // Tarik Identitas Pegawai
      const uData = readUserSheetDecrypted_(sheetUser);
      let rowIndexUser = -1;
      for (let i = 1; i < uData.length; i++) {
        if (norm(uData[i][0]) === ownerNip) { rowIndexUser = i + 1; break; }
      }
      if (rowIndexUser === -1) throw new Error("Pegawai tidak ditemukan.");

      // Hitung Durasi Cuti Baru (lewati akhir pekan + SKB Libur Nasional & Cuti Bersama)
      const calcBaru = hitungHariKerjaCuti_(payload.tgl_mulai, payload.tgl_selesai);
      const durasiBaru = calcBaru.durasi;
      if (payload.jenis !== 'Dinas Luar' && durasiBaru <= 0) {
        throw new Error("Rentang tanggal yang dipilih seluruhnya merupakan akhir pekan atau Hari Libur Nasional / Cuti Bersama (0 hari kerja efektif).");
      }

      if (payload.jenis !== 'Dinas Luar' && hasCutiDateOverlapServer_(cutiData, ownerNip, payload.tgl_mulai, payload.tgl_selesai, payload.id)) {
        throw new Error("Perubahan ditolak: rentang tanggal bertabrakan dengan pengajuan cuti aktif lain.");
      }

      // Eksekusi Refund Saldo Lama + Potong Saldo Baru secara Atomik (Rollback otomatis jika validasi kuota gagal)
      const snapshotQuotas = sheetUser.getRange(rowIndexUser, 7, 1, 8).getValues();
      let historyJson;
      try {
        const historyStr = String(logLama[16] || "");
        const jenisLama = String(logLama[3] || '').trim();
        pulihkanSaldoCutiServer_(sheetUser, rowIndexUser, jenisLama, historyStr);
        SpreadsheetApp.flush();

        historyJson = potongSaldoCutiServer_(sheetUser, rowIndexUser, payload.jenis, durasiBaru, activeYear);
      } catch (errSaldo) {
        sheetUser.getRange(rowIndexUser, 7, 1, 8).setValues(snapshotQuotas);
        SpreadsheetApp.flush();
        throw errSaldo;
      }

      // Safe Migration: simpan plh_nip di JSON history (kolom 17), jangan timpa kolom 13 (catatan_pejabat)
      // H1: Validasi anti-self-approval saat edit cuti
      if (typeof validateApproverAssignment_ === 'function') {
        const chkAtasanUpd = validateApproverAssignment_(ownerNip, payload.atasan_nip, 'Atasan Langsung', ss, sess.role, { required: false });
        if (!chkAtasanUpd.ok) throw new Error(chkAtasanUpd.message);
        const chkPejabatUpd = validateApproverAssignment_(ownerNip, payload.pejabat_nip, 'Pejabat Berwenang', ss, sess.role, { required: false });
        if (!chkPejabatUpd.ok) throw new Error(chkPejabatUpd.message);
      }
      const cleanPlhNip = norm(payload.plh_nip);
      if (cleanPlhNip && cleanPlhNip !== '-') historyJson.plh_nip = cleanPlhNip;

      // Upload Lampiran Baru (Jika Ada)
      let fileUrlUpdate = logLama[17]; // Pakai URL lama sebagai default
      if (payload.fileData && payload.fileName && payload.fileMimeType) {
        const folderName = "Bukti Cuti TRANSKEP";
        let folders = DriveApp.getFoldersByName(folderName);
        let folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
        const safeExt = validatedCutiEditUpload ? validatedCutiEditUpload.ext : 'pdf';
        const safeBytes = validatedCutiEditUpload ? validatedCutiEditUpload.bytes : Utilities.base64Decode(payload.fileData);
        const safeMime = validatedCutiEditUpload ? validatedCutiEditUpload.blobMimeType : payload.fileMimeType;
        const safeNipSlug = String(payload.nip || '').replace(/[^a-zA-Z0-9_-]/g, '');
        const safeJenisSlug = String(payload.jenis || 'Cuti').replace(/[^a-zA-Z0-9_-]/g, '_');
        const generateName = "Bukti_" + safeJenisSlug + "_" + safeNipSlug + "_" + new Date().getTime() + "." + safeExt;
        const blob = Utilities.newBlob(safeBytes, safeMime, generateName);
        const file = folder.createFile(blob);
        if (typeof setPrivateDriveSharing_ === 'function') setPrivateDriveSharing_(file);
        if (typeof registerDriveFileAcl_ === 'function') registerDriveFileAcl_(file.getId(), [payload.nip, payload.atasan_nip, payload.pejabat_nip]);
        fileUrlUpdate = file.getUrl();
      }

      // Update Baris Spreadsheet (Enkripsi Kolom Rahasia NIP & Alamat Cuti + Anti-Formula Injection)
      const sf = (typeof sanitizeFormulaInput === 'function') ? sanitizeFormulaInput : (v => v);
      sheetCuti.getRange(rowIndexCuti, 4).setValue(sf(payload.jenis));
      sheetCuti.getRange(rowIndexCuti, 5).setValue(sf(payload.tgl_mulai));
      sheetCuti.getRange(rowIndexCuti, 6).setValue(sf(payload.tgl_selesai));
      sheetCuti.getRange(rowIndexCuti, 7).setValue(sf(payload.alasan));
      sheetCuti.getRange(rowIndexCuti, 10).setNumberFormat('@').setValue(encryptField_(payload.atasan_nip || '-'));
      sheetCuti.getRange(rowIndexCuti, 11).setNumberFormat('@').setValue(encryptField_(payload.pejabat_nip || '-'));
      sheetCuti.getRange(rowIndexCuti, 12).setValue(durasiBaru);
      sheetCuti.getRange(rowIndexCuti, 16).setNumberFormat('@').setValue(encryptField_(payload.alamat || '-'));
      sheetCuti.getRange(rowIndexCuti, 17).setValue(JSON.stringify(historyJson));
      sheetCuti.getRange(rowIndexCuti, 18).setValue(sf(fileUrlUpdate));

      if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
      return { status: 'success', message: 'Perubahan cuti berhasil disimpan.', data: { id: payload.id, durasi: durasiBaru, history: JSON.stringify(historyJson), fileUrl: fileUrlUpdate } };
    } finally {
      if (lock) {
        try { lock.releaseLock(); } catch (eLock) {}
      }
    }
  } catch (err) { return { status: 'error', message: err.toString() }; }
}

function deleteCutiLog(id, forceDelete, userNip, clientToken) {
  try {
    if (!cekOtorisasi(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    const lock = (typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function')
      ? LockService.getScriptLock()
      : null;
    if (lock && !lock.tryLock(15000)) {
      return { status: 'error', message: 'Sistem sedang memproses transaksi cuti lain. Silakan coba beberapa detik lagi.' };
    }

    try {
      const ss = getDB();
      ensureAnnualCutiRollover_(ss);
      const sheetCuti = ss.getSheetByName('cuti_log');
      const sheetUser = ss.getSheetByName('user_data');

      const cutiData = readCutiSheetDecrypted_(sheetCuti);
      let rowIndex = -1; let logRecord = null;
      const targetId = String(id || '').trim();

      for (let i = 1; i < cutiData.length; i++) {
        if (String(cutiData[i][0]).trim() === targetId) {
          rowIndex = i + 1;
          logRecord = cutiData[i];
          break;
        }
      }

      if (rowIndex === -1) throw new Error("Data transaksi cuti tidak ditemukan.");

      const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
      const ownerNip = norm(logRecord[2]);
      const callerNip = norm(userNip);
      const isOwner = (ownerNip !== '' && ownerNip === callerNip);
      const isAdmin = (typeof cekOtorisasiAdmin === 'function' && cekOtorisasiAdmin(userNip, clientToken));

      if (!isOwner && !isAdmin) {
        throw new Error("Akses Ditolak: Anda hanya berwenang menarik atau menghapus permohonan cuti milik sendiri.");
      }

      const statusSekarang = String(logRecord[7] || '').trim();
      const statusClean = statusSekarang.toLowerCase();
      let isHardDelete = Boolean(forceDelete);

      // H1: Pembatalan paksa (refund saldo cuti yang sudah disetujui) HANYA untuk Admin/Operator
      if (isHardDelete && !isAdmin) {
        throw new Error("Akses Ditolak: Pembatalan atau penghapusan paksa hanya dapat dilakukan oleh Admin/Operator.");
      }
      isHardDelete = isHardDelete && isAdmin;

      if (!isHardDelete && !isAdmin) {
        // Pemohon hanya boleh menarik/menghapus pengajuan yang belum disetujui (Menunggu, Perubahan, atau Ditolak)
        if (statusClean !== 'menunggu' && statusClean !== 'perubahan' && statusClean !== 'ditolak') {
          throw new Error("Hanya pengajuan yang belum disetujui ('Menunggu', 'Perubahan', atau 'Ditolak') yang dapat dihapus.");
        }
        const statusAtasanClean = String(logRecord[13] || '').trim().toLowerCase();
        if (statusClean === 'menunggu' && statusAtasanClean !== 'menunggu') {
          throw new Error("Pengajuan cuti yang sudah diproses Atasan Langsung tidak dapat dihapus sendiri. Silakan hubungi Admin.");
        }
      }

      const jenis = String(logRecord[3] || '').trim();

      // Kembalikan saldo kuota jika cuti belum pernah ditolak, diminta perubahan, atau dibatalkan sebelumnya
      if (jenis !== 'Dinas Luar' && statusClean !== 'ditolak' && statusClean !== 'perubahan' && statusClean !== 'dibatalkan') {
        const historyStr = String(logRecord[16] || "");
        const userData = readUserSheetDecrypted_(sheetUser);
        let userRowIndex = -1;
        for (let i = 1; i < userData.length; i++) {
          if (norm(userData[i][0]) === ownerNip) {
            userRowIndex = i + 1;
            break;
          }
        }

        if (userRowIndex !== -1) {
          pulihkanSaldoCutiServer_(sheetUser, userRowIndex, jenis, historyStr);
        }
      }

      let finalMessage = "";
      if (isHardDelete && (statusClean === 'disetujui' || statusClean === 'menunggu pembatalan')) {
        // Jika sudah disahkan dan dibatalkan secara administratif oleh Admin, tandai DIBATALKAN
        sheetCuti.getRange(rowIndex, 8).setValue('DIBATALKAN');
        sheetCuti.getRange(rowIndex, 14).setValue('DIBATALKAN');
        sheetCuti.getRange(rowIndex, 15).setValue('DIBATALKAN');
        finalMessage = 'Status cuti telah diubah menjadi DIBATALKAN dan saldo kuota telah dikembalikan.';
      } else {
        // Jika status Menunggu / Perubahan ditarik atau dihapus, hapus baris transaksi sepenuhnya
        sheetCuti.deleteRow(rowIndex);
        finalMessage = 'Transaksi permohonan berhasil ditarik dan dihapus sepenuhnya dari sistem.';
      }

      if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
      return { status: 'success', message: finalMessage };
    } finally {
      if (lock) {
        try { lock.releaseLock(); } catch (eLock) {}
      }
    }
  } catch (err) { return { status: 'error', message: err.toString() }; }
}

function requestCancelCuti(id, alasanBatal, userNip, clientToken) {
  try {
    const sess = (typeof resolveCallerSession_ === 'function')
      ? resolveCallerSession_(userNip, clientToken)
      : (cekOtorisasi(userNip, clientToken) ? { nip: normalizeNipKey_(userNip), role: '' } : null);
    if (!sess) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    const lock = (typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function')
      ? LockService.getScriptLock()
      : null;
    if (lock && !lock.tryLock(15000)) {
      return { status: 'error', message: 'Sistem sedang memproses transaksi cuti lain. Silakan coba beberapa detik lagi.' };
    }

    try {
      const ss = getDB();
      ensureAnnualCutiRollover_(ss);
      const sheetCuti = ss.getSheetByName('cuti_log');

      const cutiData = readCutiSheetDecrypted_(sheetCuti);
      let rowIndex = -1; let logRecord = null;
      for (let i = 1; i < cutiData.length; i++) {
        if (String(cutiData[i][0]) === String(id)) { rowIndex = i + 1; logRecord = cutiData[i]; break; }
      }

      if (rowIndex === -1) throw new Error("Data transaksi cuti tidak ditemukan.");
      const norm = (typeof normalizeNipKey_ === 'function') ? normalizeNipKey_ : (v => String(v || '').trim());
      const isOwner = (norm(logRecord[2]) === norm(sess.nip));
      const isAdmin = (typeof isAdminRole_ === 'function') ? isAdminRole_(sess.role) : cekOtorisasiAdmin(userNip, clientToken);
      if (!isOwner && !isAdmin) {
        throw new Error("Akses Ditolak: Anda hanya berwenang mengusulkan pembatalan cuti milik sendiri.");
      }
      if (logRecord[7] !== 'Disetujui') throw new Error("Cuti belum berstatus disetujui penuh.");

      const sf = (typeof sanitizeFormulaInput === 'function') ? sanitizeFormulaInput : (v => v);
      const alasanBaru = logRecord[6] + "\n\n[USULAN PEMBATALAN]: " + alasanBatal;

      sheetCuti.getRange(rowIndex, 7).setValue(sf(alasanBaru));
      sheetCuti.getRange(rowIndex, 8).setValue('Menunggu Pembatalan');

      if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
      return { status: 'success' };
    } finally {
      if (lock) {
        try { lock.releaseLock(); } catch (eLock) {}
      }
    }
  } catch (err) { return { status: 'error', message: err.toString() }; }
}