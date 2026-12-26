// ==========================================
// FILE: sk.gs (Backend Controller Khusus SK Aman & Terpusat)
// ==========================================

function autoInitSkSheets(ss) {
  let isCreated = false;
  
  let skSheet = ss.getSheetByName('sk_data');
  if (!skSheet) {
     skSheet = ss.insertSheet('sk_data');
     const headers = ['ID_SK', 'Judul_SK', 'No_SK', 'PJ_SK', 'Link_Drive', 'Tugas_SK_JSON', 'Tgl_Input', 'Timestamp', 'NIP_Pegawai'];
     skSheet.appendRow(headers);
     skSheet.getRange("A1:I1").setFontWeight("bold").setBackground("#312e81").setFontColor("#ffffff");
     skSheet.setFrozenRows(1);
     isCreated = true;
  }
  
  let ackSheet = ss.getSheetByName('sk_ack');
  if (!ackSheet) {
     ackSheet = ss.insertSheet('sk_ack');
     const ackHeaders = ['ID_ACK', 'ID_SK', 'NIP_Pegawai', 'Tanggal_Baca'];
     ackSheet.appendRow(ackHeaders);
     ackSheet.getRange("A1:D1").setFontWeight("bold").setBackground("#065f46").setFontColor("#ffffff");
     ackSheet.setFrozenRows(1);
     ackSheet.getRange("C:C").setNumberFormat('@'); 
     isCreated = true;
  }
  
  if (isCreated) if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
  
  return isCreated;
}

// TRANSKEP: Fungsi Pintasan Mengambil URL Root Folder "TRANSKEP SK"
function getSkDriveFolderUrl(userNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Khusus Admin/Operator.' };
    const rootFolderName = "TRANSKEP SK";
    let rootFolder;
    const rootFolders = DriveApp.getFoldersByName(rootFolderName);
    if (rootFolders.hasNext()) {
      rootFolder = rootFolders.next();
    } else {
      rootFolder = DriveApp.createFolder(rootFolderName);
    }
    return { status: 'success', url: rootFolder.getUrl() };
  } catch (e) {
    return { status: 'error', message: 'Gagal membuka Folder Drive SK: ' + e.toString() };
  }
}

function saveSk(payload, userNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Khusus Admin/Operator.' };

    // ========================================================
    // FIX: PROSES AUTO-UPLOAD KE FOLDER "TRANSKEP SK"
    // ========================================================
    if (payload.fileBase64) {
       try {
           const vSkFile = (typeof validateUploadedFile_ === 'function')
             ? validateUploadedFile_(payload.fileBase64, (payload.judul_sk || 'SK') + '.pdf', payload.fileMimeType || 'application/pdf', {
                 allowPdf: true,
                 allowImages: false,
                 allowZip: false,
                 maxBytes: 15 * 1024 * 1024
               })
             : { bytes: Utilities.base64Decode(payload.fileBase64), blobMimeType: 'application/pdf', ext: 'pdf' };

           // 1-3. Inisialisasi Root Folder Khusus SK -> Tahun -> PJ
           const pjFolder = getOrCreateSkPjFolder_(payload.tgl_sk, payload.pj_sk);
           
           // 4. Gunakan bytes tervalidasi dan Rename sesuai Judul SK (Bersihkan karakter ilegal)
           let safeFileName = String(payload.judul_sk).replace(/[\\/:*?"<>|]/g, "_") + "." + vSkFile.ext;
           const blob = Utilities.newBlob(vSkFile.bytes, vSkFile.blobMimeType, safeFileName);
           
           // 5. Buat File & Set Izin Private (Diakses aman melalui Proxy Flipbook Terautentikasi)
           const file = pjFolder.createFile(blob);
           if (typeof setPrivateDriveSharing_ === 'function') setPrivateDriveSharing_(file);
           
           // 6. Timpa payload Link Drive dengan URL asli file baru
           payload.link_drive = file.getUrl();
           
       } catch (uploadError) {
           return { status: 'error', message: 'Gagal merakit Folder Google Drive: ' + uploadError.toString() };
       }
    }
    // ========================================================
    // TAHAP 81: Pemutusan penulisan baris ke sheet sk_data.
    // Seluruh data dokumen SK tersimpan murni di Cloud Firestore (sk_documents).
    return { 
      status: 'success', 
      link_drive: payload.link_drive || '', 
      message: 'Berkas SK berhasil diproses dan diunggah ke Google Drive.' 
    };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

function deleteSk(id, userNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Khusus Admin/Operator.' };

    // TAHAP 81: Penghapusan SK murni dikelola di Cloud Firestore (sk_documents).
    return { status: 'success', message: 'Surat Keputusan berhasil dihapus dari Cloud Firestore.' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function acknowledgeSk(skId, nip, clientToken) {
  try {
    if (!cekOtorisasi(nip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    // TAHAP 81: Acknowledgment SK murni dikelola di Cloud Firestore via arrayUnion.
    return { status: 'success', message: 'Dokumen SK telah ditandai sebagai dibaca di Cloud Firestore.' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function fetchSkData(ss) {
  let skList = [];
  try {
    const sheetSk = ss.getSheetByName('sk_data');
    if(sheetSk) {
       const sData = sheetSk.getDataRange().getDisplayValues();
       if(sData.length > 1) {
           for(let i = 1; i < sData.length; i++) {
              let row = sData[i];
              skList.push({
                 id: String(row[0]).trim() || ("SK-ERR-" + i),
                 judul_sk: String(row[1]).trim() || "-",
                 no_sk: String(row[2]).trim() || "-",
                 pj_sk: String(row[3]).trim() || "PJ. Kesekretariatan",
                 link_drive: String(row[4]).trim() || "-",
                 tugas_sk: String(row[5]).trim() || "{}",
                 tgl_input: String(row[6]).trim() || "-",
                 nip: String(row[8]).trim() || "-"
              });
           }
       }
    }
  } catch(e) {}
  return skList;
}

function fetchSkAckData(ss) {
  let ackList = [];
  try {
    const sheetSkAck = ss.getSheetByName('sk_ack');
    if(sheetSkAck) {
       const ackData = sheetSkAck.getDataRange().getDisplayValues();
       for(let i = 1; i < ackData.length; i++) {
          if (ackData[i][0] && String(ackData[i][0]).trim() !== '') {
             ackList.push({
                id: String(ackData[i][0]).replace(/'/g, "").trim(), 
                sk_id: String(ackData[i][1]).replace(/'/g, "").trim(), 
                nip: String(ackData[i][2]).replace(/'/g, "").trim(), 
                tanggal_baca: ackData[i][3]
             });
          }
       }
    }
  } catch(e) {}
  return ackList;
}

// =========================================================================
// TAHAP 181: INTEGRASI OTOMASI NOMOR & PDF SK MYSIMS VIA N8N
// =========================================================================

function getOrCreateSkPjFolder_(tglSk, pjSk) {
  const rootFolderName = "TRANSKEP SK";
  let rootFolder;
  const rootFolders = DriveApp.getFoldersByName(rootFolderName);
  if (rootFolders.hasNext()) rootFolder = rootFolders.next();
  else rootFolder = DriveApp.createFolder(rootFolderName);

  let yearFolderStr = new Date().getFullYear().toString();
  if (tglSk) {
    const rawStr = String(tglSk).trim();
    const mYear = rawStr.match(/^(\d{4})-\d{2}-\d{2}/);
    if (mYear) {
      yearFolderStr = mYear[1];
    } else {
      const d = new Date(rawStr);
      if (!isNaN(d.getTime())) yearFolderStr = d.getFullYear().toString();
    }
  }

  let yearFolder;
  const yearFolders = rootFolder.getFoldersByName(yearFolderStr);
  if (yearFolders.hasNext()) yearFolder = yearFolders.next();
  else yearFolder = rootFolder.createFolder(yearFolderStr);

  const pjFolderStr = String(pjSk || "PJ. Manajemen").trim() || "PJ. Manajemen";
  let pjFolder;
  const pjFolders = yearFolder.getFoldersByName(pjFolderStr);
  if (pjFolders.hasNext()) pjFolder = pjFolders.next();
  else pjFolder = yearFolder.createFolder(pjFolderStr);

  return pjFolder;
}

function hasAssignedSkMysimsNumber_(skDoc) {
  if (!skDoc || typeof skDoc !== 'object') return false;
  const nu = (skDoc.naskah_utama && typeof skDoc.naskah_utama === 'object') ? skDoc.naskah_utama : {};
  const meta = (nu.mysims_meta && typeof nu.mysims_meta === 'object') ? nu.mysims_meta : {};
  const metaStatus = String(meta.status || '').trim();

  if (meta.requested === true && metaStatus.indexOf('Gagal') !== 0 && metaStatus !== 'Meminta Nomor MYSIMS') {
    return true;
  }

  const noSk = String(skDoc.no_sk || '').trim();
  if (!noSk || noSk === '-' || noSk === 'Draft' || noSk.indexOf('...') !== -1 || noSk.indexOf('NOMOR_MYSIMS_TERCATAT') !== -1) {
    return false;
  }
  return /^\d+[A-Za-z.]*\/[A-Za-z0-9.-]+\/SK\.[A-Za-z0-9.-]+\/[IVXLCDM]+\/\d{4}$/i.test(noSk);
}

function resolveMysimsAccountMetaSk_(pejabatPembuat, penerbitKode, noSk) {
  if (typeof resolveSkIssuerInfoPdf_ === 'function') {
    const info = resolveSkIssuerInfoPdf_(pejabatPembuat, noSk, penerbitKode);
    const jabMap = {
      wakil: 'Wakil Ketua',
      panitera: 'Panitera',
      sekretaris: 'Sekretaris',
      ketua: 'Ketua'
    };
    return {
      kode: info.kode || 'ketua',
      jabatan: jabMap[info.kode] || 'Ketua',
      satker: info.satker || 'KPA.W10-A2'
    };
  }
  const kp = String(penerbitKode || '').toLowerCase().trim();
  const pb = String(pejabatPembuat || '').toUpperCase().trim();
  const ns = String(noSk || '').toUpperCase().trim();
  if (kp === 'wakil' || /WAKIL\s+KETUA/.test(pb) || /\/WKPA\./.test(ns)) {
    return { kode: 'wakil', jabatan: 'Wakil Ketua', satker: 'WKPA.W10-A2' };
  }
  if (kp === 'panitera' || /PANITERA/.test(pb) || /\/PAN\./.test(ns)) {
    return { kode: 'panitera', jabatan: 'Panitera', satker: 'PAN.PA.W10-A2' };
  }
  if (kp === 'sekretaris' || /SEKRETARIS/.test(pb) || /\/SEK\./.test(ns)) {
    return { kode: 'sekretaris', jabatan: 'Sekretaris', satker: 'SEK.PA.W10-A2' };
  }
  return { kode: 'ketua', jabatan: 'Ketua', satker: 'KPA.W10-A2' };
}

function resolveIsoDateForMysimsSk_(rawDate) {
  const s = String(rawDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (s) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return (typeof Utilities !== 'undefined' && Utilities.formatDate)
        ? Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd')
        : d.toISOString().slice(0, 10);
    }
  }
  return (typeof Utilities !== 'undefined' && Utilities.formatDate)
    ? Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd')
    : new Date().toISOString().slice(0, 10);
}

function patchSkMysimsFirestore_(idSk, opts) {
  const cfg = opts || {};
  if (typeof fetchFirestoreRestWithDualAuth_ === 'function' && typeof firestoreRestDocUrl_ === 'function') {
    try {
      const masks = ['updateMask.fieldPaths=updated_at'];
      const fields = { updated_at: { timestampValue: new Date().toISOString() } };

      if (cfg.no_sk !== undefined && cfg.no_sk !== null && String(cfg.no_sk).trim() !== '') {
        masks.push('updateMask.fieldPaths=no_sk');
        fields.no_sk = { stringValue: String(cfg.no_sk).trim() };
      }
      if (cfg.link_drive !== undefined && cfg.link_drive !== null && String(cfg.link_drive).trim() !== '') {
        masks.push('updateMask.fieldPaths=link_drive');
        fields.link_drive = { stringValue: String(cfg.link_drive).trim() };
      }
      if (cfg.mysims_meta && typeof cfg.mysims_meta === 'object') {
        masks.push('updateMask.fieldPaths=naskah_utama.mysims_meta');
        fields.naskah_utama = {
          mapValue: {
            fields: {
              mysims_meta: {
                mapValue: {
                  fields: {
                    requested: { booleanValue: Boolean(cfg.mysims_meta.requested) },
                    idp: { stringValue: String(cfg.mysims_meta.idp || '') },
                    status: { stringValue: String(cfg.mysims_meta.status || '') },
                    requested_at: { stringValue: String(cfg.mysims_meta.requested_at || '') }
                  }
                }
              }
            }
          }
        };
      }

      const patchUrl = firestoreRestDocUrl_('sk_documents', idSk) + '?' + masks.join('&');
      const res = fetchFirestoreRestWithDualAuth_(patchUrl, {
        method: 'patch',
        contentType: 'application/json',
        payload: JSON.stringify({ fields: fields }),
        muteHttpExceptions: true
      });
      return {
        ok: Boolean(res && res.code >= 200 && res.code < 300),
        statusCode: Number((res && res.code) || 0),
        error: (res && res.error) || ''
      };
    } catch (e) {
      return { ok: false, statusCode: 0, error: e.toString() };
    }
  }

  if (typeof firestoreRestPatch_ === 'function') {
    const flat = { updated_at: { __timestamp: true } };
    if (cfg.no_sk) flat.no_sk = String(cfg.no_sk).trim();
    if (cfg.link_drive) flat.link_drive = String(cfg.link_drive).trim();
    if (cfg.mysims_meta && typeof cfg.mysims_meta === 'object') {
      flat['naskah_utama.mysims_meta'] = cfg.mysims_meta;
    }
    return firestoreRestPatch_('sk_documents', idSk, flat);
  }
  return { ok: false, statusCode: 0 };
}

function saveSkPdfBlobToDrive_(skDoc, pdfBase64, pdfFilename) {
  try {
    if (typeof DriveApp === 'undefined' || !pdfBase64 || String(pdfBase64).length < 50) return '';
    const pjFolder = getOrCreateSkPjFolder_(skDoc.tgl_sk, skDoc.pj_sk);
    const rawName = pdfFilename || ((String(skDoc.judul_sk || 'SK').replace(/[\\/:*?"<>|]/g, '_')) + '.pdf');
    const safeFileName = String(rawName).replace(/[\\/:*?"<>|]/g, '_');

    const existing = pjFolder.getFilesByName(safeFileName);
    while (existing.hasNext()) {
      try { existing.next().setTrashed(true); } catch (eTr) {}
    }

    const bytes = Utilities.base64Decode(pdfBase64);
    const blob = Utilities.newBlob(bytes, 'application/pdf', safeFileName);
    const file = pjFolder.createFile(blob);
    if (typeof setPrivateDriveSharing_ === 'function') setPrivateDriveSharing_(file);
    return file.getUrl();
  } catch (e) {
    Logger.log('⚠️ [saveSkPdfBlobToDrive_ Error] ' + e.toString());
    return '';
  }
}

function triggerN8nSuratKeluarSk_(idSk, payload, forcePdfOnly, existingIdp) {
  try {
    const props = PropertiesService.getScriptProperties();
    const webhookUrl = String(props.getProperty('N8N_WEBHOOK_SURAT_KELUAR') || '').trim();
    const webhookSecret = String(props.getProperty('TRANSKEP_WEBHOOK_KEY') || '').trim();
    if (!webhookUrl || !webhookSecret) {
      Logger.log('⚠️ [n8n SK Trigger] Dibatalkan: N8N_WEBHOOK_SURAT_KELUAR atau TRANSKEP_WEBHOOK_KEY belum dikonfigurasi.');
      return { ok: false, code: 0, message: 'N8N_WEBHOOK_SURAT_KELUAR atau TRANSKEP_WEBHOOK_KEY belum dikonfigurasi di ScriptProperties.' };
    }
    const verifiedExecUrl = props.getProperty('TRANSKEP_EXEC_URL') ||
      'https://script.google.com/macros/s/AKfycbzFrbQTqmVzMio7mderK-S9ntFVjXiWYFgnXfy9fW_SUKOcIxfPywP2He1flhaK_AZ0ZA/exec';

    const doc = payload || {};
    const nu = (doc.naskah_utama && typeof doc.naskah_utama === 'object') ? doc.naskah_utama : {};
    const accMeta = resolveMysimsAccountMetaSk_(nu.pejabat_pembuat, nu.pejabat_penerbit_kode, doc.no_sk);
    const cleanKode = String(nu.kode_klasifikasi || doc.kode_klasifikasi || 'HM3.1.1')
      .replace(/^(?:SK\.\s*)+/i, '')
      .trim() || 'HM3.1.1';
    const tglSuratIso = resolveIsoDateForMysimsSk_(doc.tgl_sk);
    const judulClean = String(doc.judul_sk || 'Keputusan PA Indramayu').replace(/\.(pdf|docx?)$/i, '').trim() || 'Keputusan PA Indramayu';

    const payloadN8n = {
      event: 'SK_SURAT_KELUAR',
      id_sk: String(idSk),
      judul_sk: judulClean,
      no_sk: String(doc.no_sk || '').trim(),
      tanggal_surat: tglSuratIso,
      force_pdf_only: Boolean(forcePdfOnly),
      existing_idp: String(existingIdp || '').trim(),
      callback_url: verifiedExecUrl,
      secret_key: webhookSecret,
      task: {
        tipe: 'SK',
        jabatan_penandatangan: accMeta.jabatan,
        satker_kode: accMeta.satker,
        kode_klasifikasi: cleanKode,
        sifat: 'Biasa',
        kepada: 'Pegawai Pengadilan Agama Indramayu',
        uraian: 'SK ' + judulClean,
        ket: 'Biasa',
        tgl_surat: tglSuratIso
      },
      timestamp: new Date().toISOString()
    };

    const resp = UrlFetchApp.fetch(webhookUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'X-Transkep-Key': webhookSecret
      },
      payload: JSON.stringify(payloadN8n),
      muteHttpExceptions: true
    });
    const code = Number(resp.getResponseCode() || 0);
    Logger.log('✅ [n8n SK Trigger] Webhook SK_SURAT_KELUAR (' + idSk + ' / ' + accMeta.satker + '/SK.' + cleanKode + ', pdfOnly=' + Boolean(forcePdfOnly) + '). Code: ' + code);
    if (code >= 200 && code < 400) {
      return { ok: true, code: code, accMeta: accMeta, cleanKode: cleanKode };
    }
    return { ok: false, code: code, message: 'Webhook n8n merespon HTTP ' + code };
  } catch (err) {
    Logger.log('⚠️ [triggerN8nSuratKeluarSk_ Error] ' + err.toString());
    return { ok: false, code: 0, message: err.toString() };
  }
}

/**
 * RPC Admin Terotorisasi: Meminta Nomor Surat Keputusan (SK) MYSIMS 1x atau Memperbarui PDF di MYSIMS
 */
function requestSkSuratKeluar(payload, userNip, clientToken) {
  let lock = null;
  try {
    if (Array.isArray(payload)) {
      userNip = userNip || payload[1];
      clientToken = clientToken || payload[2];
      payload = payload[0] || {};
    }
    if (!cekOtorisasiAdmin(userNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Permintaan nomor SK MYSIMS hanya untuk Admin/Operator.' };
    }
    const idSk = payload ? String(payload.id_sk || payload.id || '').trim() : '';
    if (!payload || !idSk) {
      return { status: 'error', message: "Parameter 'id_sk' wajib disertakan." };
    }

    const forcePdfOnly = Boolean(payload.force_pdf_only);
    const existingFs = (typeof firestoreRestGet_ === 'function') ? firestoreRestGet_('sk_documents', idSk) : null;
    const nuPayload = (payload.naskah_utama && typeof payload.naskah_utama === 'object') ? payload.naskah_utama : {};
    const nuFs = (existingFs && existingFs.naskah_utama && typeof existingFs.naskah_utama === 'object') ? existingFs.naskah_utama : {};
    const metaMerged = Object.assign({}, (nuFs.mysims_meta || {}), (nuPayload.mysims_meta || {}));
    const existingIdp = String(payload.existing_idp || metaMerged.idp || '').trim();

    const mergedPayload = Object.assign({}, existingFs || {}, payload, {
      id: idSk,
      id_sk: idSk,
      naskah_utama: Object.keys(nuPayload).length > 0 ? nuPayload : nuFs
    });

    if (forcePdfOnly) {
      const existingNo = String(mergedPayload.no_sk || '').trim();
      if (!existingIdp || !existingNo || existingNo === '-' || existingNo.indexOf('...') !== -1) {
        return { status: 'error', message: 'SK ini belum memiliki ID MYSIMS (idp) atau nomor resmi untuk pembaruan PDF.' };
      }
      try {
        lock = LockService.getScriptLock();
        lock.waitLock(5000);
      } catch (eLockPdf) {}
      const cachePdf = CacheService.getScriptCache();
      const pdfGuardKey = 'sk_pdf_upd_' + idSk;
      if (cachePdf.get(pdfGuardKey)) {
        return { status: 'already_exists', message: 'Pembaruan PDF SK di MYSIMS sedang diproses.', id_sk: idSk };
      }
      cachePdf.put(pdfGuardKey, '1', 15);
      try {
        cachePdf.put('sk_snap_' + idSk, JSON.stringify(mergedPayload), 1800);
      } catch (eSnapPdf) {}

      const sendPdfRes = triggerN8nSuratKeluarSk_(idSk, mergedPayload, true, existingIdp);
      if (!sendPdfRes.ok) {
        cachePdf.remove(pdfGuardKey);
        return { status: 'error', message: sendPdfRes.message || 'Gagal menghubungi webhook n8n MYSIMS.' };
      }
      return {
        status: 'success',
        force_pdf_only: true,
        id_sk: idSk,
        idp: existingIdp,
        message: 'Permintaan pembaruan PDF SK (' + existingNo + ') berhasil dikirim ke MYSIMS.'
      };
    }

    if (hasAssignedSkMysimsNumber_(payload) || (existingFs && hasAssignedSkMysimsNumber_(existingFs))) {
      return {
        status: 'already_exists',
        message: 'SK ini sudah memiliki atau sudah memproses nomor MYSIMS (dikunci 1x).',
        id_sk: idSk,
        no_sk: String((existingFs && existingFs.no_sk) || payload.no_sk || '').trim()
      };
    }

    try {
      lock = LockService.getScriptLock();
      lock.waitLock(5000);
    } catch (eLock) {}

    const cache = CacheService.getScriptCache();
    const guardKey = 'sk_mysims_req_' + idSk;
    if (cache.get(guardKey)) {
      return {
        status: 'already_exists',
        message: 'Permintaan nomor SK MYSIMS sedang diproses. Edit berikutnya tidak meminta nomor ulang.',
        id_sk: idSk
      };
    }

    cache.put(guardKey, '1', 600);
    try {
      cache.put('sk_snap_' + idSk, JSON.stringify(mergedPayload), 1800);
    } catch (eSnap) {}

    patchSkMysimsFirestore_(idSk, {
      mysims_meta: {
        requested: false,
        idp: existingIdp,
        status: 'Meminta Nomor MYSIMS',
        requested_at: new Date().toISOString()
      }
    });

    const sendRes = triggerN8nSuratKeluarSk_(idSk, mergedPayload, false, '');
    if (!sendRes.ok) {
      cache.remove(guardKey);
      patchSkMysimsFirestore_(idSk, {
        mysims_meta: {
          requested: false,
          idp: existingIdp,
          status: 'Gagal Menghubungi MYSIMS',
          requested_at: new Date().toISOString()
        }
      });
      return { status: 'error', message: sendRes.message || 'Gagal menghubungi webhook n8n MYSIMS.' };
    }

    return {
      status: 'success',
      force_pdf_only: false,
      id_sk: idSk,
      message: 'Permintaan nomor SK (' + sendRes.accMeta.satker + '/SK.' + sendRes.cleanKode + ') berhasil dikirim ke MYSIMS.'
    };
  } catch (err) {
    Logger.log('⚠️ [requestSkSuratKeluar Error] ' + err.toString());
    return { status: 'error', message: err.toString() };
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (eRel) {}
    }
  }
}

/**
 * Callback Resmi dari n8n untuk SK MYSIMS:
 * 1. Verifikasi constant-time TRANSKEP_WEBHOOK_KEY
 * 2. Muat data SK lengkap (Firestore / Cache) + terapkan nomor resmi
 * 3. Kompilasi PDF SK resmi via sk/sk_pdf_compiler.js -> simpan Drive & kirim Base64 ke n8n
 * 4. Patch Firestore (no_sk, link_drive, naskah_utama.mysims_meta)
 */
function updateNomorSuratSkFromExternal_(payload) {
  try {
    const idSk = payload ? String(payload.id_sk || payload.id || '').trim() : '';
    const nomorRaw = payload ? String(payload.nomor_surat || payload.no_sk || payload.no_surat || '').trim() : '';
    if (!payload || !idSk || !nomorRaw) {
      return { status: 'error', message: "Parameter 'id_sk' dan 'nomor_surat' wajib disertakan." };
    }

    const scriptProps = PropertiesService.getScriptProperties();
    const configuredKey = String(scriptProps.getProperty('TRANSKEP_WEBHOOK_KEY') || '').trim();
    if (!configuredKey) {
      return { status: 'error', message: 'TRANSKEP_WEBHOOK_KEY belum dikonfigurasi di ScriptProperties.' };
    }
    const incomingKey = String(payload.secret_key || '').trim();
    const isKeyMatch = (typeof constantTimeEquals_ === 'function')
      ? constantTimeEquals_(incomingKey, configuredKey)
      : (incomingKey !== '' && incomingKey === configuredKey);
    if (!incomingKey || !isKeyMatch) {
      return { status: 'error', message: 'Akses ditolak: Secret Key tidak valid.' };
    }

    if (nomorRaw.indexOf('NOMOR_MYSIMS_TERCATAT') !== -1 || nomorRaw.indexOf('...') !== -1) {
      return { status: 'error', message: 'Nomor SK tidak valid.' };
    }

    let snapCached = {};
    try {
      const rawSnap = CacheService.getScriptCache().get('sk_snap_' + idSk);
      if (rawSnap) snapCached = JSON.parse(rawSnap);
    } catch (eSnap) {}

    let fsRecord = null;
    if (typeof firestoreRestGet_ === 'function') {
      fsRecord = firestoreRestGet_('sk_documents', idSk);
    }
    const cleanFs = {};
    if (fsRecord && typeof fsRecord === 'object') {
      Object.keys(fsRecord).forEach(function (k) {
        const val = fsRecord[k];
        if (val !== undefined && val !== null && val !== '') cleanFs[k] = val;
      });
    }

    const mergedRecord = Object.assign({}, snapCached, cleanFs, {
      id: idSk,
      no_sk: nomorRaw
    });

    let pdfSk = { pdf_base64: '', pdf_filename: 'SK_' + idSk + '.pdf' };
    if (typeof generateSkPdfBase64_ === 'function') {
      pdfSk = generateSkPdfBase64_(mergedRecord);
    }

    let driveUrl = '';
    if (pdfSk && pdfSk.pdf_base64 && pdfSk.pdf_base64.length >= 50) {
      driveUrl = saveSkPdfBlobToDrive_(mergedRecord, pdfSk.pdf_base64, pdfSk.pdf_filename);
    }
    const finalLinkDrive = driveUrl || (mergedRecord.link_drive && mergedRecord.link_drive !== '-' ? mergedRecord.link_drive : '');

    const idpStr = String(payload.idp || '').trim();
    const nowIso = new Date().toISOString();
    const metaObj = {
      requested: true,
      idp: idpStr,
      status: 'Nomor Terbit MYSIMS',
      requested_at: nowIso
    };

    const patchRes = patchSkMysimsFirestore_(idSk, {
      no_sk: nomorRaw,
      link_drive: finalLinkDrive || undefined,
      mysims_meta: metaObj
    });
    const firestoreSynced = Boolean(patchRes && patchRes.ok);
    const firestoreStatusCode = Number((patchRes && patchRes.statusCode) || 0);

    try {
      CacheService.getScriptCache().put('sk_res_' + idSk, JSON.stringify({
        id_sk: idSk,
        no_sk: nomorRaw,
        link_drive: finalLinkDrive,
        mysims_idp: idpStr,
        mysims_status: 'Nomor Terbit MYSIMS',
        updated_at: nowIso
      }), 21600);
    } catch (eCache) {}

    Logger.log('✅ [n8n SK Callback] ID ' + idSk + ' -> ' + nomorRaw + ' (Firestore=' + firestoreSynced + '/' + firestoreStatusCode + ', PDF=' + (pdfSk.pdf_base64 ? 'OK' : 'NO') + ')');
    return {
      status: 'success',
      message: 'Nomor SK MYSIMS berhasil diperbarui & PDF resmi siap diunggah ke MYSIMS.',
      id_sk: idSk,
      no_sk: nomorRaw,
      idp: idpStr,
      link_drive: finalLinkDrive,
      firestore_synced: firestoreSynced,
      firestore_status_code: firestoreStatusCode,
      pdf_sk: pdfSk
    };
  } catch (err) {
    Logger.log('❌ [updateNomorSuratSkFromExternal_ Error] ' + err.toString());
    return { status: 'error', message: err.toString() };
  }
}

/**
 * RPC Admin Terotorisasi: Mengecek status penerbitan nomor SK MYSIMS (untuk polling antrean massal)
 */
function getSkMysimsStatus(idSk, userNip, clientToken) {
  try {
    if (idSk && typeof idSk === 'object' && !Array.isArray(idSk)) {
      const p = idSk;
      userNip = userNip || p.adminNip || p.nip;
      clientToken = clientToken || p.token;
      idSk = p.id_sk || p.idSk || p.id || '';
    }
    if (!cekOtorisasiAdmin(userNip, clientToken)) {
      return { status: 'error', message: 'Akses Ditolak: Hanya Admin/Operator yang dapat memeriksa status MYSIMS SK.' };
    }

    const cleanId = String(idSk || '').trim();
    if (!cleanId) {
      return { status: 'error', message: "Parameter 'id_sk' wajib diisi." };
    }

    try {
      const rawCached = CacheService.getScriptCache().get('sk_res_' + cleanId);
      if (rawCached) {
        const parsed = JSON.parse(rawCached);
        if (parsed && parsed.no_sk && parsed.no_sk.indexOf('...') === -1) {
          return { status: 'success', source: 'cache', data: parsed };
        }
      }
    } catch (eCache) {}

    if (typeof firestoreRestGet_ === 'function') {
      const fsDoc = firestoreRestGet_('sk_documents', cleanId);
      if (fsDoc && hasAssignedSkMysimsNumber_(fsDoc)) {
        const nu = (fsDoc.naskah_utama && typeof fsDoc.naskah_utama === 'object') ? fsDoc.naskah_utama : {};
        const meta = (nu.mysims_meta && typeof nu.mysims_meta === 'object') ? nu.mysims_meta : {};
        return {
          status: 'success',
          source: 'firestore',
          data: {
            id_sk: cleanId,
            no_sk: String(fsDoc.no_sk || '').trim(),
            link_drive: String(fsDoc.link_drive || '').trim(),
            mysims_idp: String(meta.idp || '').trim(),
            mysims_status: String(meta.status || 'Nomor Terbit MYSIMS').trim()
          }
        };
      }
    }

    return { status: 'pending', message: 'Nomor SK masih diproses oleh MYSIMS.' };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}