// ==========================================
// File: manajemen_pegawai.gs
// Deskripsi: Controller Backend untuk Kelola Pegawai
// ==========================================

function addUser(payload, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
        return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki izin Admin untuk menambah pegawai.' };
    }

    const ss = getDB();
    const sheet = ss.getSheetByName('user_data');
    const data = readUserSheetDecrypted_(sheet);
    
    // Cek apakah NIP sudah ada (dibandingkan terhadap NIP yang telah didekripsi di memori)
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(payload.nip)) {
        throw new Error("NIP sudah terdaftar di database.");
      }
    }
    
    const encNip = encryptField_(payload.nip);
    const encHp = encryptField_(payload.no_hp || '');
    const encPass = encryptPasswordField_(payload.pass || '123456');
    const encAlamat = encryptField_(payload.alamat || '');

    const sfRow = (typeof sanitizeRowArray === 'function') ? sanitizeRowArray : (r => r);
    const sfVal = (typeof sanitizeFormulaInput === 'function') ? sanitizeFormulaInput : (v => v);

    const newRow = sfRow([
      encNip, payload.nama, payload.jabatan, payload.role, encHp, encPass,
      payload.s_tahunan_2024, payload.s_tahunan_2025, payload.s_tahunan_2026,
      payload.s_sakit, payload.s_penting, payload.s_besar, payload.s_melahirkan, payload.s_cltn,
      payload.pangkat, encAlamat, payload.tmt_kgb, payload.tmt_knp, payload.bup,
      "", "", "", "", "", "", // Kolom 20-25 dikosongkan agar aman untuk sistem KNP/KGB
      sfVal(payload.jenis_jabatan || "Fungsional Umum") // Kolom 26: Parameter Baru Jenis Jabatan
    ]);
    
    sheet.appendRow(newRow);
    const lastRow = sheet.getLastRow();
    sheet.getRange(lastRow, 1).setNumberFormat('@');
    sheet.getRange(lastRow, 5, 1, 2).setNumberFormat('@');
    sheet.getRange(lastRow, 16).setNumberFormat('@');
    
    if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'PEGAWAI',
        aksi: 'TAMBAH_PEGAWAI',
        target: String(payload.nip || ''),
        detail: 'Menambahkan pegawai ' + String(payload.nama || '-') + ' (Role: ' + String(payload.role || 'Pegawai') + ')',
        severity: 'info'
      });
    }
    return { status: 'success', message: 'Data pegawai baru berhasil ditambahkan dan dienkripsi.' };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function updateUser(payload, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
        return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki izin Admin untuk mengubah data pegawai.' };
    }

    const ss = getDB();
    const sheet = ss.getSheetByName('user_data');
    const data = readUserSheetDecrypted_(sheet);
    
    const targetOriginalNip = String(payload.originalNip || payload.nip || '').trim();
    let rowIndex = -1;
    let existingPass = '';
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === targetOriginalNip) {
        rowIndex = i + 1;
        existingPass = String(data[i][5] || '');
        break;
      }
    }
    
    if (rowIndex === -1) throw new Error("Data pegawai tidak ditemukan.");
    
    let rawPassInput = String(payload.pass || '').trim();
    if (!rawPassInput || rawPassInput.startsWith('[Telah')) {
      rawPassInput = existingPass || '123456';
    }

    const encNip = encryptField_(payload.nip);
    const encHp = encryptField_(payload.no_hp || '');
    const encPass = encryptPasswordField_(rawPassInput);
    const encAlamat = encryptField_(payload.alamat || '');

    const sfRow = (typeof sanitizeRowArray === 'function') ? sanitizeRowArray : (r => r);
    const sfVal = (typeof sanitizeFormulaInput === 'function') ? sanitizeFormulaInput : (v => v);

    const rowData = [
      sfRow([encNip, payload.nama, payload.jabatan, payload.role, encHp, encPass,
       payload.s_tahunan_2024, payload.s_tahunan_2025, payload.s_tahunan_2026,
       payload.s_sakit, payload.s_penting, payload.s_besar, payload.s_melahirkan, payload.s_cltn,
       payload.pangkat, encAlamat, payload.tmt_kgb, payload.tmt_knp, payload.bup])
    ];
    
    sheet.getRange(rowIndex, 1, 1, 19).setValues(rowData);
    sheet.getRange(rowIndex, 1).setNumberFormat('@');
    sheet.getRange(rowIndex, 5, 1, 2).setNumberFormat('@');
    sheet.getRange(rowIndex, 16).setNumberFormat('@');
    
    // FIX: Update kolom ke-26 secara spesifik
    sheet.getRange(rowIndex, 26).setValue(sfVal(payload.jenis_jabatan || "Fungsional Umum"));
    
    if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'PEGAWAI',
        aksi: 'EDIT_PEGAWAI',
        target: String(payload.nip || targetOriginalNip),
        detail: 'Memperbarui data pegawai ' + String(payload.nama || '-') + ' (Role: ' + String(payload.role || 'Pegawai') + ')',
        severity: 'info'
      });
    }
    return { status: 'success', message: 'Data profil pegawai berhasil diperbarui dan dienkripsi.' };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function deleteUser(nip, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
        return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki izin Admin untuk menghapus pegawai.' };
    }

    const ss = getDB();
    const sheet = ss.getSheetByName('user_data');
    const data = readUserSheetDecrypted_(sheet);
    
    let rowIndex = -1;
    let deletedNama = '';
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(nip)) {
        rowIndex = i + 1;
        deletedNama = String(data[i][1] || '');
        break;
      }
    }
    
    if (rowIndex === -1) throw new Error("Data pegawai tidak ditemukan.");
    
    sheet.deleteRow(rowIndex);
    if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'PEGAWAI',
        aksi: 'HAPUS_PEGAWAI',
        target: String(nip || ''),
        detail: 'Menghapus permanen pegawai ' + (deletedNama || '-') + ' (NIP: ' + String(nip || '') + ')',
        severity: 'warning'
      });
    }
    return { status: 'success', message: 'Data pegawai berhasil dihapus permanen.' };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}

function importBulkUsers(jsonArray, adminNip, clientToken) { 
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
        return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki izin Admin untuk mengimpor data pegawai.' };
    }

    const ss = getDB();
    const activeYear = ensureAnnualCutiRollover_(ss);
    const sheet = ss.getSheetByName('user_data');
    const existingData = readUserSheetDecrypted_(sheet);
    
    // Buat pemetaan NIP (yang sudah didekripsi di memori) untuk mendeteksi update vs penambahan baru
    const existingMap = {};
    for (let i = 1; i < existingData.length; i++) {
       existingMap[String(existingData[i][0])] = i + 1; // index baris
    }
    
    jsonArray.forEach(payload => {
       const nipStr = String(payload['NIP'] || '').trim();
       if (!nipStr) return;
       const jenis = payload['Jenis_Jabatan'] || 'Fungsional Umum';
       
       const encNip = encryptField_(nipStr);
       const encHp = encryptField_(payload['No_HP'] || '');
       let rawImportPass = String(payload['Password'] || '').trim();
       if ((!rawImportPass || rawImportPass.startsWith('[Telah')) && existingMap[nipStr]) {
         rawImportPass = String(existingData[existingMap[nipStr] - 1][5] || '123456');
       } else if (!rawImportPass || rawImportPass.startsWith('[Telah')) {
         rawImportPass = '123456';
       }
       const encPass = encryptPasswordField_(rawImportPass);
       const encAlamat = encryptField_(payload['Alamat'] || '');

       const valN2 = payload['Sisa_Tahunan_' + (activeYear - 2)] !== undefined ? payload['Sisa_Tahunan_' + (activeYear - 2)] : payload['Sisa_Tahunan_2024'];
       const valN1 = payload['Sisa_Tahunan_' + (activeYear - 1)] !== undefined ? payload['Sisa_Tahunan_' + (activeYear - 1)] : payload['Sisa_Tahunan_2025'];
       const valN  = payload['Sisa_Tahunan_' + activeYear] !== undefined ? payload['Sisa_Tahunan_' + activeYear] : payload['Sisa_Tahunan_2026'];

       const sfRow = (typeof sanitizeRowArray === 'function') ? sanitizeRowArray : (r => r);
       const sfVal = (typeof sanitizeFormulaInput === 'function') ? sanitizeFormulaInput : (v => v);

       const rowData = sfRow([
          encNip, payload['Nama'], payload['Jabatan']||'', payload['Role']||'Pegawai', encHp, encPass,
          Number(valN2)||0, Number(valN1)||0, Number(valN)||0,
          Number(payload['Sisa_Sakit'])||0, Number(payload['Sisa_Penting'])||0, Number(payload['Sisa_Besar'])||0, 
          Number(payload['Sisa_Melahirkan'])||0, Number(payload['Sisa_CLTN'])||0,
          payload['Pangkat']||'', encAlamat, payload['TMT_KGB']||'', payload['TMT_KNP']||'', Number(payload['BUP'])||58
       ]);
       
       if (existingMap[nipStr]) {
          const targetRow = existingMap[nipStr];
          sheet.getRange(targetRow, 1, 1, 19).setValues([rowData]);
          sheet.getRange(targetRow, 1).setNumberFormat('@');
          sheet.getRange(targetRow, 5, 1, 2).setNumberFormat('@');
          sheet.getRange(targetRow, 16).setNumberFormat('@');
          sheet.getRange(targetRow, 26).setValue(sfVal(jenis)); // Set Kolom 26
       } else {
          // Buat data baru dan padding string kosong
          const newRow = [...rowData, "", "", "", "", "", "", sfVal(jenis)];
          sheet.appendRow(newRow);
          const lastRow = sheet.getLastRow();
          sheet.getRange(lastRow, 1).setNumberFormat('@');
          sheet.getRange(lastRow, 5, 1, 2).setNumberFormat('@');
          sheet.getRange(lastRow, 16).setNumberFormat('@');
       }
    });
    
    if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
    if (typeof logAuditEventServer_ === 'function') {
      const rowCnt = Array.isArray(jsonArray) ? jsonArray.length : 0;
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'PEGAWAI',
        aksi: 'IMPORT_PEGAWAI',
        target: 'Massal (' + rowCnt + ' baris)',
        detail: 'Sinkronisasi / impor massal ' + rowCnt + ' data pegawai dari Excel.',
        severity: 'info'
      });
    }
    return { status: 'success', message: 'Import/Sinkronisasi excel ke database berhasil diproses dan dienkripsi.' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

var simpanDataMassal = importBulkUsers;

// =========================================================================
// BRANKAS TTD BASAH SCAN PEGAWAI (ZERO-TRUST PRIVAT DRIVE VAULT)
// =========================================================================
var TTD_VAULT_FOLDER_NAME_ = 'Brankas TTD Pegawai TRANSKEP';
var TTD_VAULT_SHEET_NAME_ = 'ttd_pegawai_vault';
var CUTI_TTD_MODE_PROP_ = 'TRANSKEP_CUTI_TTD_MODE';
var CUTI_TTD_CUTOFF_PROP_ = 'TRANSKEP_CUTI_TTD_CUTOFF_MS';

function getCutiTtdConfigServer_() {
  try {
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      let rawMode = String(props.getProperty(CUTI_TTD_MODE_PROP_) || '').trim().toLowerCase();
      let rawCutoff = String(props.getProperty(CUTI_TTD_CUTOFF_PROP_) || '').trim();
      if (rawMode !== 'qr' && rawMode !== 'wet') {
        rawMode = 'wet';
        try { props.setProperty(CUTI_TTD_MODE_PROP_, rawMode); } catch (ePropMode) {}
      }
      let cutoffMs = parseInt(rawCutoff, 10);
      if (isNaN(cutoffMs) || cutoffMs <= 0) {
        cutoffMs = Date.now();
        try { props.setProperty(CUTI_TTD_CUTOFF_PROP_, String(cutoffMs)); } catch (ePropCut) {}
      }
      return { mode: rawMode, cutoff_ms: cutoffMs };
    }
  } catch (eProps) {}
  return { mode: 'wet', cutoff_ms: 0 };
}

function isCutiEligibleForWetTtd_(logRow, cfg) {
  if (!cfg || cfg.mode !== 'wet') return false;
  if (!cfg.cutoff_ms || cfg.cutoff_ms <= 0) return true;
  if (!logRow) return false;
  const rawId = String(logRow[0] || '').trim();
  const idMatch = rawId.match(/^(?:CUTI|DL)-(\d{13})/i);
  if (idMatch) {
    return Number(idMatch[1]) >= Number(cfg.cutoff_ms);
  }
  const rawDate = String(logRow[1] || '').trim();
  let y = 0, m = 0, d = 0;
  let dateMatch = rawDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (dateMatch) {
    y = parseInt(dateMatch[1], 10);
    m = parseInt(dateMatch[2], 10);
    d = parseInt(dateMatch[3], 10);
  } else {
    dateMatch = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dateMatch) {
      d = parseInt(dateMatch[1], 10);
      m = parseInt(dateMatch[2], 10);
      y = parseInt(dateMatch[3], 10);
    }
  }
  if (y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
    const endOfDayWibMs = Date.UTC(y, m - 1, d, 16, 59, 59, 999);
    return endOfDayWibMs >= Number(cfg.cutoff_ms);
  }
  return false;
}

function normalizeTtdNip_(nip) {
  return String(nip || '').replace(/^'+/, '').replace(/[^0-9]/g, '').trim();
}

function clampTtdScalePct_(val) {
  const cleaned = String(val == null ? '' : val).replace(/^'+/, '').trim();
  const n = parseInt(cleaned, 10);
  if (isNaN(n)) return 100;
  return Math.max(50, Math.min(200, n));
}

function clampTtdOffsetYPx_(val) {
  const cleaned = String(val == null ? '' : val).replace(/^'+/, '').trim();
  const n = parseInt(cleaned, 10);
  if (isNaN(n)) return -8;
  return Math.max(-30, Math.min(30, n));
}

function getOrCreateTtdVaultFolder_() {
  const folders = DriveApp.getFoldersByName(TTD_VAULT_FOLDER_NAME_);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(TTD_VAULT_FOLDER_NAME_);
}

function getOrCreateTtdVaultSheet_(ss) {
  let sheet = ss.getSheetByName(TTD_VAULT_SHEET_NAME_);
  if (!sheet) {
    sheet = ss.insertSheet(TTD_VAULT_SHEET_NAME_);
    sheet.appendRow(['NIP_KEY', 'FILE_ID', 'SCALE_PCT', 'OFFSET_Y_PX', 'UPDATED_AT', 'UPDATED_BY']);
    try {
      sheet.getRange(1, 1, 1, 6).setFontWeight('bold');
      sheet.getRange('A:B').setNumberFormat('@');
    } catch (eFmt) {}
    try {
      if (typeof sheet.hideSheet === 'function') sheet.hideSheet();
    } catch (eHide) {}
  }
  return sheet;
}

function readTtdVaultMap_(ss) {
  const map = {};
  if (!ss) return map;
  const sheet = ss.getSheetByName(TTD_VAULT_SHEET_NAME_);
  if (!sheet) return map;
  const rows = sheet.getDataRange().getDisplayValues();
  for (let i = 1; i < rows.length; i++) {
    let rawNip = String(rows[i][0] || '').trim();
    if (!rawNip) continue;
    if (typeof decryptField_ === 'function') {
      try {
        rawNip = String(decryptField_(rawNip) || rawNip);
      } catch (eDec) {}
    }
    const cleanNip = normalizeTtdNip_(rawNip);
    if (!cleanNip) continue;
    const fileId = String(rows[i][1] || '').replace(/^'+/, '').trim();
    if (!fileId) continue;
    map[cleanNip] = {
      rowIndex: i + 1,
      fileId: fileId,
      scale_pct: clampTtdScalePct_(rows[i][2]),
      offset_y_px: clampTtdOffsetYPx_(rows[i][3]),
      updated_at: String(rows[i][4] || '').replace(/^'+/, '').trim(),
      updated_by: String(rows[i][5] || '').replace(/^'+/, '').trim()
    };
  }
  return map;
}

function getPegawaiTtdDataUriServer_(targetNip, ss, preloadedMap) {
  try {
    const cleanNip = normalizeTtdNip_(targetNip);
    if (!cleanNip) return null;
    const db = ss || (preloadedMap ? null : getDB());
    const map = preloadedMap || readTtdVaultMap_(db);
    const entry = map[cleanNip];
    if (!entry || !entry.fileId) return null;
    const file = DriveApp.getFileById(entry.fileId);
    if (!file || (typeof file.isTrashed === 'function' && file.isTrashed())) return null;
    const blob = file.getBlob();
    const bytes = blob.getBytes();
    if (!bytes || !bytes.length) return null;
    return {
      dataUri: 'data:image/png;base64,' + Utilities.base64Encode(bytes),
      scale_pct: entry.scale_pct,
      offset_y_px: entry.offset_y_px,
      updated_at: entry.updated_at
    };
  } catch (err) {
    return null;
  }
}

function uploadPegawaiTtd(payload, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin yang diizinkan mengunggah atau mengubah TTD pegawai.' };
    }
    const p = payload || {};
    const cleanNip = normalizeTtdNip_(p.nip);
    if (!cleanNip || cleanNip.length < 6) {
      return { status: 'error', message: 'NIP pegawai target tidak valid.' };
    }

    const ss = getDB();
    const sheet = getOrCreateTtdVaultSheet_(ss);
    const map = readTtdVaultMap_(ss);
    const existing = map[cleanNip] || null;

    const scalePct = clampTtdScalePct_(p.scale_pct !== undefined ? p.scale_pct : (existing ? existing.scale_pct : 100));
    const offsetY = clampTtdOffsetYPx_(p.offset_y_px !== undefined ? p.offset_y_px : (existing ? existing.offset_y_px : -8));
    const rawSigUri = String(p.sigDataUri || '').trim();

    let finalFileId = existing ? existing.fileId : '';
    let hasNewImage = false;

    if (rawSigUri) {
      if (rawSigUri.indexOf('data:image/png;base64,') !== 0) {
        return { status: 'error', message: 'Format TTD wajib berupa PNG transparan (data:image/png;base64,...).' };
      }
      if (rawSigUri.length > 900000) {
        return { status: 'error', message: 'Ukuran berkas TTD terlalu besar (maksimum 900 KB Base64).' };
      }
      const b64Part = rawSigUri.substring('data:image/png;base64,'.length);
      const decodedBytes = Utilities.base64Decode(b64Part);
      if (!decodedBytes || decodedBytes.length === 0 || decodedBytes.length > 650 * 1024) {
        return { status: 'error', message: 'Ukuran file biner TTD tidak valid atau melebihi 650 KB.' };
      }
      const folder = getOrCreateTtdVaultFolder_();
      const blob = Utilities.newBlob(decodedBytes, 'image/png', 'TTD_' + cleanNip + '.png');
      const savedFile = folder.createFile(blob);
      finalFileId = savedFile.getId();
      hasNewImage = true;

      if (existing && existing.fileId && existing.fileId !== finalFileId) {
        try {
          DriveApp.getFileById(existing.fileId).setTrashed(true);
        } catch (eTrash) {}
      }
    } else if (!finalFileId) {
      return { status: 'error', message: 'Berkas gambar TTD belum tersedia. Silakan pilih file TTD terlebih dahulu.' };
    }

    const nowIso = new Date().toISOString();
    const encNip = (typeof encryptField_ === 'function') ? encryptField_(cleanNip) : cleanNip;
    const sfRow = (typeof sanitizeRowArray === 'function') ? sanitizeRowArray : (r => r);
    const rowValues = sfRow([
      encNip,
      finalFileId,
      String(scalePct),
      String(offsetY),
      nowIso,
      normalizeTtdNip_(adminNip) || String(adminNip || '')
    ]);

    if (existing && existing.rowIndex) {
      sheet.getRange(existing.rowIndex, 1, 1, 6).setValues([rowValues]);
      sheet.getRange(existing.rowIndex, 1, 1, 2).setNumberFormat('@');
    } else {
      sheet.appendRow(rowValues);
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow, 1, 1, 2).setNumberFormat('@');
    }

    try { SpreadsheetApp.flush(); } catch (eFlush) {}

    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'TTD_VAULT',
        aksi: hasNewImage ? 'SIMPAN_TTD' : 'ATUR_POSISI_TTD',
        target: cleanNip,
        detail: (hasNewImage ? 'Menyimpan scan TTD basah NIP ' : 'Memperbarui skala/posisi TTD NIP ') + cleanNip + ' (Skala ' + scalePct + '%, Offset Y ' + offsetY + 'px)',
        severity: 'info'
      });
    }

    return {
      status: 'success',
      nip: cleanNip,
      has_ttd: true,
      scale_pct: scalePct,
      offset_y_px: offsetY,
      updated_at: nowIso
    };
  } catch (err) {
    return { status: 'error', message: 'Gagal menyimpan TTD ke brankas privat: ' + err.toString() };
  }
}

function deletePegawaiTtd(targetNip, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin yang diizinkan menghapus TTD pegawai.' };
    }
    const cleanNip = normalizeTtdNip_(targetNip);
    if (!cleanNip) {
      return { status: 'error', message: 'NIP pegawai tidak valid.' };
    }
    const ss = getDB();
    const sheet = ss.getSheetByName(TTD_VAULT_SHEET_NAME_);
    const map = readTtdVaultMap_(ss);
    const existing = map[cleanNip];

    if (existing && existing.fileId) {
      try {
        DriveApp.getFileById(existing.fileId).setTrashed(true);
      } catch (eTrash) {}
    }
    if (sheet && existing && existing.rowIndex) {
      sheet.deleteRow(existing.rowIndex);
    }
    try { SpreadsheetApp.flush(); } catch (eFlush) {}

    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'TTD_VAULT',
        aksi: 'HAPUS_TTD',
        target: cleanNip,
        detail: 'Menghapus scan TTD basah dari brankas untuk NIP ' + cleanNip,
        severity: 'warning'
      });
    }

    return { status: 'success', nip: cleanNip, has_ttd: false };
  } catch (err) {
    return { status: 'error', message: 'Gagal menghapus TTD pegawai: ' + err.toString() };
  }
}

function getPegawaiTtdAdminList(adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Daftar status TTD hanya untuk Admin.' };
    }
    const ss = getDB();
    const map = readTtdVaultMap_(ss);
    const cfg = getCutiTtdConfigServer_();
    const items = {};
    Object.keys(map).forEach(function (nip) {
      const entry = map[nip];
      items[nip] = {
        has_ttd: true,
        scale_pct: entry.scale_pct,
        offset_y_px: entry.offset_y_px,
        updated_at: entry.updated_at,
        updated_by: entry.updated_by
      };
    });
    return {
      status: 'success',
      items: items,
      ttd_mode: cfg.mode,
      ttd_cutoff_ms: cfg.cutoff_ms
    };
  } catch (err) {
    return { status: 'error', message: 'Gagal memuat daftar status TTD: ' + err.toString() };
  }
}

function setCutiTtdMode(mode, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin yang berwenang mengubah mode TTD Form Cuti.' };
    }
    const cleanMode = String(mode || '').trim().toLowerCase();
    if (cleanMode !== 'wet' && cleanMode !== 'qr') {
      return { status: 'error', message: 'Mode TTD tidak valid (harus "wet" atau "qr").' };
    }
    const prevCfg = getCutiTtdConfigServer_();
    let cutoffMs = prevCfg.cutoff_ms || Date.now();
    if (typeof PropertiesService !== 'undefined' && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      props.setProperty(CUTI_TTD_MODE_PROP_, cleanMode);
      const existingCutoff = parseInt(String(props.getProperty(CUTI_TTD_CUTOFF_PROP_) || '').trim(), 10);
      if (!isNaN(existingCutoff) && existingCutoff > 0) {
        cutoffMs = existingCutoff;
      } else {
        cutoffMs = Date.now();
        props.setProperty(CUTI_TTD_CUTOFF_PROP_, String(cutoffMs));
      }
    }
    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: adminNip,
        kategori: 'TTD_VAULT',
        aksi: 'UBAH_MODE_TTD_CUTI',
        target: cleanMode,
        detail: 'Mengubah sakelar global visual TTD Form Cuti baru ke ' + (cleanMode === 'wet' ? 'TTD Basah Scan (Brankas)' : 'QR Barcode (Klasik)') + ' — Brankas TTD Drive tetap tersimpan & TTE Digital tetap aktif.',
        severity: 'info'
      });
    }
    return {
      status: 'success',
      ttd_mode: cleanMode,
      ttd_cutoff_ms: cutoffMs,
      message: cleanMode === 'wet'
        ? 'Mode Form Cuti baru diaktifkan ke TTD Basah Scan (TTE Digital tetap aktif).'
        : 'Mode Form Cuti baru dialihkan ke QR Barcode (file TTD di Brankas tetap aman tersimpan).'
    };
  } catch (err) {
    return { status: 'error', message: 'Gagal menyimpan mode TTD Form Cuti: ' + err.toString() };
  }
}

function getPegawaiTtdPreviewAdmin(targetNip, adminNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(adminNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Pratinjau brankas TTD hanya untuk Admin.' };
    }
    const cleanNip = normalizeTtdNip_(targetNip);
    if (!cleanNip) {
      return { status: 'error', message: 'NIP pegawai tidak valid.' };
    }
    const ss = getDB();
    const ttd = getPegawaiTtdDataUriServer_(cleanNip, ss);
    if (!ttd) {
      return {
        status: 'success',
        nip: cleanNip,
        has_ttd: false,
        dataUri: '',
        scale_pct: 100,
        offset_y_px: -8,
        updated_at: ''
      };
    }
    return {
      status: 'success',
      nip: cleanNip,
      has_ttd: true,
      dataUri: ttd.dataUri,
      scale_pct: ttd.scale_pct,
      offset_y_px: ttd.offset_y_px,
      updated_at: ttd.updated_at
    };
  } catch (err) {
    return { status: 'error', message: 'Gagal mengambil pratinjau TTD: ' + err.toString() };
  }
}

function getCutiAuthorizedSignatures(cutiId, callerNip, clientToken) {
  try {
    let sess = null;
    if (typeof resolveCallerSession_ === 'function') {
      sess = resolveCallerSession_(callerNip, clientToken);
    } else if (typeof cekOtorisasi === 'function' && cekOtorisasi(callerNip, clientToken)) {
      sess = {
        nip: normalizeTtdNip_(callerNip),
        role: (typeof cekOtorisasiAdmin === 'function' && cekOtorisasiAdmin(callerNip, clientToken)) ? 'Admin' : 'Pegawai'
      };
    }
    if (!sess || !sess.nip) {
      return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid atau kedaluwarsa.' };
    }

    const cleanCutiId = String(cutiId || '').trim();
    if (!cleanCutiId) {
      return { status: 'error', message: 'ID transaksi cuti wajib disertakan.' };
    }

    const ss = getDB();
    const sheetCuti = ss.getSheetByName('cuti_log');
    if (!sheetCuti) {
      return { status: 'error', message: 'Sheet cuti_log tidak ditemukan.' };
    }

    const cData = (typeof readCutiSheetDecrypted_ === 'function')
      ? readCutiSheetDecrypted_(sheetCuti)
      : sheetCuti.getDataRange().getDisplayValues();

    let logRow = null;
    for (let i = 1; i < cData.length; i++) {
      if (String(cData[i][0] || '').trim() === cleanCutiId) {
        logRow = cData[i];
        break;
      }
    }
    if (!logRow) {
      return { status: 'error', message: 'Data permohonan cuti tidak ditemukan.' };
    }

    const pemohonNip = normalizeTtdNip_(logRow[2]);
    const atasanNip = normalizeTtdNip_(logRow[9]);
    const pejabatNip = normalizeTtdNip_(logRow[10]);

    const cleanCaller = normalizeTtdNip_(sess.nip);
    const roleLower = String(sess.role || '').trim().toLowerCase();
    const isPrivileged = (typeof isAdminRole_ === 'function' && isAdminRole_(sess.role)) || roleLower === 'admin' || roleLower === 'operator';
    const isParticipant = Boolean(cleanCaller) && (cleanCaller === pemohonNip || cleanCaller === atasanNip || cleanCaller === pejabatNip);

    if (!isPrivileged && !isParticipant) {
      return { status: 'error', message: 'Akses Ditolak: Anda tidak memiliki otorisasi untuk mengakses tanda tangan dokumen cuti ini.' };
    }

    const ttdCfg = getCutiTtdConfigServer_();
    const allowWet = isCutiEligibleForWetTtd_(logRow, ttdCfg);

    if (!allowWet) {
      return {
        status: 'success',
        cuti_id: cleanCutiId,
        ttd_mode: ttdCfg.mode,
        wet_applied: false,
        signatures: {
          pemohon: null,
          atasan: null,
          pejabat: null
        }
      };
    }

    const isApprovedStatus = function (rawStatus) {
      const s = String(rawStatus || '').trim().toLowerCase();
      if (!s || s.indexOf('tidak') !== -1 || s.indexOf('tolak') !== -1 || s.indexOf('menunggu') !== -1 || s.indexOf('batal') !== -1) return false;
      return s === 'disetujui' || s.indexOf('setuju') !== -1 || s.indexOf('acc') !== -1 || s.indexOf('selesai') !== -1;
    };

    const isAtasanApproved = isApprovedStatus(logRow[13]) || (!String(logRow[13] || '').trim() && isApprovedStatus(logRow[7]));
    const isPejabatApproved = isApprovedStatus(logRow[14]) || (!String(logRow[14] || '').trim() && isApprovedStatus(logRow[7]));

    const vaultMap = readTtdVaultMap_(ss);
    const pemohonSig = pemohonNip ? getPegawaiTtdDataUriServer_(pemohonNip, ss, vaultMap) : null;
    const atasanSig = (atasanNip && isAtasanApproved) ? getPegawaiTtdDataUriServer_(atasanNip, ss, vaultMap) : null;
    const pejabatSig = (pejabatNip && isPejabatApproved) ? getPegawaiTtdDataUriServer_(pejabatNip, ss, vaultMap) : null;

    if (typeof logAuditEventServer_ === 'function') {
      logAuditEventServer_({
        actor_nip: cleanCaller || callerNip,
        kategori: 'TTD_VAULT',
        aksi: 'AKSES_TTD_CUTI',
        target: cleanCutiId,
        detail: 'Mengakses TTD terotorisasi untuk cetak Cuti ID ' + cleanCutiId +
          ' (Pemohon: ' + (pemohonSig ? 'TTD' : 'QR') +
          ', Atasan: ' + (atasanSig ? 'TTD' : 'QR/Kosong') +
          ', Pejabat: ' + (pejabatSig ? 'TTD' : 'QR/Kosong') + ')',
        severity: 'info'
      });
    }

    return {
      status: 'success',
      cuti_id: cleanCutiId,
      ttd_mode: ttdCfg.mode,
      wet_applied: true,
      signatures: {
        pemohon: pemohonSig,
        atasan: atasanSig,
        pejabat: pejabatSig
      }
    };
  } catch (err) {
    return { status: 'error', message: 'Gagal memuat TTD terotorisasi: ' + err.toString() };
  }
}
