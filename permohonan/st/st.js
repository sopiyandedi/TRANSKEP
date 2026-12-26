// ==========================================
// FILE: st.gs
// Deskripsi: Backend Controller Surat Tugas (ST) (Aman & Terpusat)
// ==========================================

function setupSheetST_() {
  try {
    const ss = getDB();
    let sheetST = ss.getSheetByName('st_log');
    
    if (!sheetST) {
      sheetST = ss.insertSheet('st_log');
      const headers = [
        'ID_ST', 'Waktu_Dibuat', 'Nomor_Surat', 'Menimbang', 'Dasar', 
        'Tujuan', 'Tempat', 'Tgl_Mulai', 'Tgl_Selesai', 'Jam', 
        'Data_Peserta_JSON', 'Pejabat_TTD', 'Status', 'Data_Ekstra_JSON'
      ];
      sheetST.appendRow(headers);
      sheetST.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1e40af').setFontColor('#ffffff').setHorizontalAlignment('center');
      sheetST.setFrozenRows(1);
    }
    if (typeof bumpDataVersion === "function") bumpDataVersion(); else SpreadsheetApp.flush();
    return "Database st_log siap.";
  } catch (e) { return "Error: " + e.toString(); }
}

function addSuratTugas(payload, userNip, clientToken) {
  try {
    // Auto-unwrap jika dipanggil dengan array terbungkus [payload, nip, token]
    if (Array.isArray(payload)) {
      userNip = userNip || payload[1];
      clientToken = clientToken || payload[2];
      payload = payload[0] || {};
    }
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Hanya Admin atau Operator yang berwenang menerbitkan Surat Tugas.' };

    const p = payload || {};
    const idST = (p.id_st || p.id)
      ? String(p.id_st || p.id).trim()
      : ("ST-" + new Date().getTime() + Math.floor(Math.random() * 1000));
    const waktuDibuat = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss');

    // Data ST disimpan murni di Cloud Firestore (surat_tugas_documents).
    // Simpan snapshot sementara di CacheService sebagai fallback kompilasi PDF jika REST GET Firestore gangguan sesaat.
    try {
      const cache = CacheService.getScriptCache();
      const snapRow = [
        idST, waktuDibuat, p.nomor_surat || '', p.menimbang || '', p.dasar || '',
        p.tujuan || '', p.tempat || '', p.tgl_mulai || '', p.tgl_selesai || '',
        p.jam || '', p.peserta_json || '[]', p.pejabat_ttd || '',
        'DISETUJUI', p.data_ekstra_json || '{}'
      ];
      cache.put('st_snap_' + idST, JSON.stringify(snapRow), 3600);
      cache.remove('transkep_smart_routing_st_v1');
    } catch (eCache) {}

    // Trigger Otomasi Surat Keluar MYSIMS via n8n (ST, SPD, Plh)
    try {
      triggerN8nSuratTugas_(idST, p);
    } catch (errN8n) {
      Logger.log("⚠️ [n8n ST Trigger Error] " + errN8n.toString());
    }

    return { status: 'success', message: 'Surat Tugas diterbitkan (Firestore) & trigger MYSIMS diproses.', id: idST };
  } catch (err) { return { status: 'error', message: err.toString() }; }
}

function updateSuratTugas(payload, userNip, clientToken) {
  try {
    if (Array.isArray(payload)) {
      userNip = userNip || payload[1];
      clientToken = clientToken || payload[2];
      payload = payload[0] || {};
    }
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Hanya Admin atau Operator yang berwenang mengubah Surat Tugas.' };

    // Pemutusan dual-write st_log: data Surat Tugas dikelola murni di Cloud Firestore.
    try {
      CacheService.getScriptCache().remove('transkep_smart_routing_st_v1');
    } catch (eCache) {}
    return { status: 'success', message: 'Data Surat Tugas dikelola murni di Cloud Firestore.' };
  } catch (err) { return { status: 'error', message: err.toString() }; }
}

function getSuratTugasData(userNip, clientToken) {
  try {
    const callerSess = resolveCallerSession_(userNip, clientToken);
    if (!callerSess) return [];

    if (typeof firestoreRestListCollection_ === 'function') {
      const listRes = firestoreRestListCollection_('surat_tugas_documents');
      if (listRes && Array.isArray(listRes.documents)) {
        const s = function(obj, k, fb) { return (obj && obj[k] !== undefined && obj[k] !== null) ? String(obj[k]) : (fb || ''); };
        return listRes.documents.map(function(doc) {
          return {
            id: s(doc, 'id'),
            waktu: s(doc, 'waktu'),
            nomor: s(doc, 'nomor'),
            menimbang: s(doc, 'menimbang'),
            dasar: s(doc, 'dasar'),
            tujuan: s(doc, 'tujuan'),
            tempat: s(doc, 'tempat'),
            tgl_mulai: s(doc, 'tgl_mulai'),
            tgl_selesai: s(doc, 'tgl_selesai'),
            jam: s(doc, 'jam'),
            peserta: s(doc, 'peserta', '[]'),
            pejabat_ttd: s(doc, 'pejabat_ttd'),
            status: s(doc, 'status', 'DISETUJUI'),
            data_ekstra: s(doc, 'data_ekstra', '{}')
          };
        });
      }
    }
    return [];
  } catch (err) { return []; }
}

function deleteSuratTugasLog(id, userNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Hanya Admin atau Operator yang berwenang menghapus Surat Tugas.' };

    // Pemutusan dual-write st_log: penghapusan Surat Tugas dikelola murni di Cloud Firestore.
    try {
      CacheService.getScriptCache().remove('transkep_smart_routing_st_v1');
    } catch (eCache) {}
    return { status: 'success', message: 'Penghapusan Surat Tugas dikelola murni di Cloud Firestore.' };
  } catch (err) { return { status: 'error', message: err.toString() }; }
} 

function saveSettingsST(payload, userNip, clientToken) {
  try {
    if (!cekOtorisasiAdmin(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Hanya Admin atau Operator yang berwenang mengubah pengaturan Surat Tugas.' };
    const props = PropertiesService.getScriptProperties();
    props.setProperty('ST_DEFAULT_PPK', payload.ppk);
    props.setProperty('ST_DEFAULT_MENIMBANG', payload.menimbang);
    props.setProperty('ST_DEFAULT_DASAR', payload.dasar);
    props.setProperty('ST_DEFAULT_INSTANSI', payload.instansi);
    props.setProperty('ST_DEFAULT_MATA_ANGGARAN', payload.mata_anggaran);
    props.setProperty('ST_DEFAULT_ANGKUTAN', payload.angkutan);
    props.setProperty('ST_DEFAULT_PARAGRAF_BIAYA', payload.paragraf_biaya);
    return { status: 'success', message: 'Pengaturan dasar Surat Tugas berhasil disimpan.' };
  } catch (e) { return { status: 'error', message: e.toString() }; }
}

function getSettingsST(userNip, clientToken) {
  try {
    const callerSess = resolveCallerSession_(userNip, clientToken);
    if (!callerSess) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.', data: {} };

    const props = PropertiesService.getScriptProperties();
    return {
      status: 'success',
      data: {
        ppk: props.getProperty('ST_DEFAULT_PPK') || '',
        menimbang: props.getProperty('ST_DEFAULT_MENIMBANG') || '',
        dasar: props.getProperty('ST_DEFAULT_DASAR') || '',
        instansi: props.getProperty('ST_DEFAULT_INSTANSI') || '',
        mata_anggaran: props.getProperty('ST_DEFAULT_MATA_ANGGARAN') || '',
        angkutan: props.getProperty('ST_DEFAULT_ANGKUTAN') || '',
        paragraf_biaya: props.getProperty('ST_DEFAULT_PARAGRAF_BIAYA') || ''
      }
    };
  } catch (e) { return { status: 'error', data: {} }; }
}

// =========================================================================
// INTEGRASI SURAT TUGAS TERPADU MYSIMS VIA N8N (ST, SPD, PLH) - TAHAP 102
// =========================================================================

/**
 * Trigger Webhook n8n untuk Surat Tugas Terpadu (ST, SPD, Plh)
 * Dijalankan HANYA saat pembuatan ST baru (addSuratTugas), TIDAK saat Edit!
 */
function triggerN8nSuratTugas_(idST, payload) {
  try {
    const props = PropertiesService.getScriptProperties();
    const webhookUrl = String(props.getProperty('N8N_WEBHOOK_SURAT_KELUAR') || '').trim();
    const webhookSecret = String(props.getProperty('TRANSKEP_WEBHOOK_KEY') || '').trim();
    if (!webhookUrl || !webhookSecret) {
      Logger.log('⚠️ [n8n ST Trigger] Dibatalkan: N8N_WEBHOOK_SURAT_KELUAR atau TRANSKEP_WEBHOOK_KEY belum dikonfigurasi.');
      return;
    }

    const verifiedExecUrl = props.getProperty('TRANSKEP_EXEC_URL') ||
      'https://script.google.com/macros/s/AKfycbzFrbQTqmVzMio7mderK-S9ntFVjXiWYFgnXfy9fW_SUKOcIxfPywP2He1flhaK_AZ0ZA/exec';

    let pesertaList = [];
    try {
      pesertaList = JSON.parse(payload.peserta_json || '[]');
    } catch (e) {}

    let ekstraData = {};
    try {
      ekstraData = JSON.parse(payload.data_ekstra_json || '{}');
    } catch (e) {}

    // Resolusi Jabatan Pimpinan Penandatangan dari NIP (payload.pejabat_ttd)
    let jabatanPenandatangan = String(payload.pejabat_ttd_jabatan || '').trim();
    if (!jabatanPenandatangan && payload.pejabat_ttd) {
      const rawTtd = String(payload.pejabat_ttd).replace(/^'+/, '').trim();
      if (/^\d{8,}$/.test(rawTtd) && typeof getUserMapStCompiler_ === 'function') {
        const uMap = getUserMapStCompiler_();
        if (uMap[rawTtd] && uMap[rawTtd].jabatan) {
          jabatanPenandatangan = uMap[rawTtd].jabatan;
        }
      } else {
        jabatanPenandatangan = rawTtd;
      }
    }
    if (!jabatanPenandatangan) jabatanPenandatangan = 'Ketua';

    const tglSuratToday = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const tasks = [];

    // 1. TASK SURAT TUGAS (ST)
    const namaFirst = (pesertaList.length > 0 && pesertaList[0].nama) ? String(pesertaList[0].nama).trim() : 'Pegawai';
    const kepadaST = pesertaList.length > 1 ? (namaFirst + ', dkk.') : namaFirst;
    const uraianST = 'Surat Tugas ' + String(payload.tujuan || 'Kedinasan').trim() + (payload.tempat ? (' ke ' + String(payload.tempat).trim()) : '');

    // Kode ST: bersihkan prefix ST. jika user mengetikkan ST.
    let rawKodeST = String(payload.nomor_surat || 'HM3.1.1').trim();
    rawKodeST = rawKodeST.replace(/^ST\./i, '').trim() || 'HM3.1.1';

    tasks.push({
      tipe: 'ST',
      jabatan_penandatangan: jabatanPenandatangan,
      kode_klasifikasi: rawKodeST,
      kepada: kepadaST,
      uraian: uraianST,
      tgl_surat: tglSuratToday
    });

    // 2. TASK SPD (JIKA ADA FASILITAS SPD / NOMOR SPD DIAKTIFKAN)
    const hasSpd = pesertaList.some(function(p) { return Boolean(p.get_spd || p.spd_active); }) ||
      Boolean(ekstraData.nomor_spd && String(ekstraData.nomor_spd).trim() !== '');

    if (hasSpd) {
      const uraianSPD = 'Surat Perjalanan Dinas ' + String(payload.tujuan || 'Kedinasan').trim() + (payload.tempat ? (' ke ' + String(payload.tempat).trim()) : '');
      tasks.push({
        tipe: 'SPD',
        jabatan_penandatangan: 'Sekretaris',
        kode_klasifikasi: 'KU1',
        kepada: kepadaST,
        uraian: uraianSPD,
        tgl_surat: tglSuratToday
      });
    }

    // 3. TASK PLH (UNTUK SETIAP PEJABAT YANG DITUNJUKKAN PLH)
    const plhItems = pesertaList.filter(function(p) {
      return p.plh_nip && String(p.plh_nip).trim() !== '';
    });

    for (let i = 0; i < plhItems.length; i++) {
      const plhTarget = plhItems[i];
      const namaPlh = String(plhTarget.plh_nama || 'Pejabat Plh').trim();
      const jabatanYangDiganti = String(plhTarget.jabatan || 'Pejabat').trim();
      const uraianPLH = 'Surat Perintah Pelaksana Harian (Plh) ' + jabatanYangDiganti + ' a.n. ' + namaPlh;

      tasks.push({
        tipe: 'PLH',
        jabatan_penandatangan: 'Ketua',
        kode_klasifikasi: 'KP7.4',
        kepada: namaPlh,
        uraian: uraianPLH,
        nip_pejabat_asal: String(plhTarget.nip || ''),
        plh_nip: String(plhTarget.plh_nip || ''),
        plh_nama: namaPlh,
        tgl_surat: tglSuratToday
      });
    }

    const payloadN8n = {
      event: 'ST_TERPADU',
      id_st: String(idST),
      tanggal_surat: tglSuratToday,
      callback_url: verifiedExecUrl,
      secret_key: webhookSecret,
      tasks: tasks,
      timestamp: new Date().toISOString()
    };

    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'X-Transkep-Key': webhookSecret
      },
      payload: JSON.stringify(payloadN8n),
      muteHttpExceptions: true
    };

    const resp = UrlFetchApp.fetch(webhookUrl, options);
    Logger.log("✅ [n8n ST Trigger] Webhook ST Terpadu (" + tasks.length + " tasks) terkirim. Respon code: " + resp.getResponseCode());
  } catch (err) {
    Logger.log("⚠️ [n8n ST Trigger Error] " + err.toString());
  }
}

/**
 * Helper Sinkronisasi Nomor Resmi ke Cloud Firestore (surat_tugas_documents)
 * Memastikan UI Realtime Listener di Browser langsung memperbarui nomor ST, SPD, & Plh (0ms)
 */
function syncFirestoreSuratTugasNumbers_(idST, nomorST, ekstra, pesertaList) {
  try {
    const updates = {};
    if (nomorST && String(nomorST).trim() !== '') {
      updates.nomor = String(nomorST).trim();
    }
    if (ekstra) {
      updates.data_ekstra = typeof ekstra === 'string' ? ekstra : JSON.stringify(ekstra);
    }
    if (pesertaList) {
      updates.peserta = typeof pesertaList === 'string' ? pesertaList : JSON.stringify(pesertaList);
    }
    if (Object.keys(updates).length === 0) return;

    if (typeof firestoreRestPatch_ === 'function') {
      firestoreRestPatch_('surat_tugas_documents', idST, updates);
      return;
    }

    const baseUrl = 'https://firestore.googleapis.com/v1/projects/transkep-314c0/databases/(default)/documents/surat_tugas_documents/' + encodeURIComponent(String(idST).trim());
    const masks = [];
    const fields = {};
    if (updates.nomor !== undefined) {
      masks.push('updateMask.fieldPaths=nomor');
      fields.nomor = { stringValue: updates.nomor };
    }
    if (updates.data_ekstra !== undefined) {
      masks.push('updateMask.fieldPaths=data_ekstra');
      fields.data_ekstra = { stringValue: updates.data_ekstra };
    }
    if (updates.peserta !== undefined) {
      masks.push('updateMask.fieldPaths=peserta');
      fields.peserta = { stringValue: updates.peserta };
    }
    const token = (typeof getFirebaseServiceAccessToken_ === 'function') ? getFirebaseServiceAccessToken_() : null;
    const opts = {
      method: 'patch',
      contentType: 'application/json',
      payload: JSON.stringify({ fields: fields }),
      muteHttpExceptions: true
    };
    if (token) opts.headers = { Authorization: 'Bearer ' + token };
    UrlFetchApp.fetch(baseUrl + '?' + masks.join('&'), opts);
  } catch (errFs) {
    Logger.log("⚠️ [Firestore ST Sync Warning] " + errFs.toString());
  }
}

/**
 * Helper Fallback: Ambil dokumen Surat Tugas dari Cloud Firestore jika belum masuk ke st_log
 */
function fetchFirestoreSuratTugasRow_(idST) {
  try {
    let rec = (typeof firestoreRestGet_ === 'function') ? firestoreRestGet_('surat_tugas_documents', idST) : null;
    if (!rec) {
      const url = 'https://firestore.googleapis.com/v1/projects/transkep-314c0/databases/(default)/documents/surat_tugas_documents/' + encodeURIComponent(String(idST).trim());
      const token = (typeof getFirebaseServiceAccessToken_ === 'function') ? getFirebaseServiceAccessToken_() : null;
      const opts = { method: 'get', muteHttpExceptions: true };
      if (token) opts.headers = { Authorization: 'Bearer ' + token };
      const resp = UrlFetchApp.fetch(url, opts);
      if (resp.getResponseCode() !== 200) return null;
      const doc = JSON.parse(resp.getContentText());
      const f = doc.fields || {};
      rec = {};
      Object.keys(f).forEach(function(k) {
        if (f[k] && f[k].stringValue !== undefined) rec[k] = String(f[k].stringValue);
      });
    }
    const s = function(k) { return (rec[k] !== undefined && rec[k] !== null) ? String(rec[k]) : ''; };
    return [
      s('id') || String(idST),
      s('waktu') || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss'),
      s('nomor'),
      s('menimbang'),
      s('dasar'),
      s('tujuan'),
      s('tempat'),
      s('tgl_mulai'),
      s('tgl_selesai'),
      s('jam'),
      s('peserta') || '[]',
      s('pejabat_ttd'),
      s('status') || 'DISETUJUI',
      s('data_ekstra') || '{}'
    ];
  } catch (e) {
    return null;
  }
}

/**
 * Callback API dari n8n untuk memperbarui Nomor Surat Tugas, SPD, dan Plh murni pada Cloud Firestore
 */
function updateNomorSuratTugasFromExternal_(payload) {
  try {
    const idST = payload ? (payload.id_st || payload.id) : '';
    if (!payload || !idST) {
      return { status: 'error', message: "Parameter 'id_st' wajib disertakan." };
    }

    const scriptProps = PropertiesService.getScriptProperties();
    const configuredKey = String(scriptProps.getProperty("TRANSKEP_WEBHOOK_KEY") || "").trim();
    if (!configuredKey) {
      return { status: 'error', message: "TRANSKEP_WEBHOOK_KEY belum dikonfigurasi di ScriptProperties." };
    }
    const incomingKey = String(payload.secret_key || '').trim();
    const isKeyMatch = (typeof constantTimeEquals_ === 'function')
      ? constantTimeEquals_(incomingKey, configuredKey)
      : (incomingKey !== '' && incomingKey === configuredKey);
    if (!incomingKey || !isKeyMatch) {
      return { status: 'error', message: "Akses ditolak: Secret Key tidak valid." };
    }

    // 1. Ambil dokumen ST murni dari Cloud Firestore (fallback sementara ke snapshot CacheService)
    let targetRow = fetchFirestoreSuratTugasRow_(idST);
    if (!targetRow) {
      try {
        const rawSnap = CacheService.getScriptCache().get('st_snap_' + String(idST).trim());
        if (rawSnap) {
          const parsedSnap = JSON.parse(rawSnap);
          if (Array.isArray(parsedSnap) && parsedSnap.length >= 14) {
            targetRow = parsedSnap;
          }
        }
      } catch (eSnap) {}
    }
    if (!targetRow) {
      return { status: 'error', message: "Surat Tugas dengan ID " + idST + " tidak ditemukan di Cloud Firestore." };
    }

    // 2. Update Nomor ST, Data Ekstra (nomor_spd & nomor_plh), serta Data Peserta (plh_results) secara in-memory
    const nomorStBaru = (payload.nomor_st && String(payload.nomor_st).trim() !== '')
      ? String(payload.nomor_st).trim()
      : '';

    let ekstra = {};
    try {
      ekstra = JSON.parse(targetRow[13] || '{}');
    } catch (e) {}

    if (payload.nomor_spd && String(payload.nomor_spd).trim() !== '') {
      ekstra.nomor_spd = String(payload.nomor_spd).trim();
    }
    if (payload.nomor_plh && String(payload.nomor_plh).trim() !== '') {
      ekstra.nomor_plh = String(payload.nomor_plh).trim();
    }

    let pesertaList = [];
    try {
      pesertaList = JSON.parse(targetRow[10] || '[]');
    } catch (e) {}

    let parsedPlhResults = payload.plh_results;
    if (typeof parsedPlhResults === 'string') {
      try { parsedPlhResults = JSON.parse(parsedPlhResults); } catch (e) { parsedPlhResults = []; }
    }

    if (parsedPlhResults && Array.isArray(parsedPlhResults)) {
      for (let r = 0; r < parsedPlhResults.length; r++) {
        const item = parsedPlhResults[r];
        for (let p = 0; p < pesertaList.length; p++) {
          if (pesertaList[p].plh_nip && String(pesertaList[p].plh_nip).trim() === String(item.plh_nip).trim()) {
            pesertaList[p].nomor_plh = item.nomor_plh;
          }
        }
      }
    }

    // Sinkronkan nomor resmi langsung ke Cloud Firestore agar UI Browser update otomatis (0ms)
    syncFirestoreSuratTugasNumbers_(idST, nomorStBaru, ekstra, pesertaList);
    try {
      CacheService.getScriptCache().remove('transkep_smart_routing_st_v1');
    } catch (eCache) {}

    // 3. Kompilasi Headless PDF Resmi (ST, SPD, & Plh) untuk Disuntikkan ke MYSIMS
    let pdfStRes = { pdf_base64: '', pdf_filename: '' };
    let pdfSpdRes = { pdf_base64: '', pdf_filename: '' };
    const plhPdfList = [];

    try {
      // Ambil snapshot record terupdate
      const updatedRecord = [...targetRow];
      if (nomorStBaru) updatedRecord[2] = nomorStBaru;
      updatedRecord[10] = JSON.stringify(pesertaList);
      updatedRecord[13] = JSON.stringify(ekstra);

      // A. Kompilasi PDF Surat Tugas
      if (typeof generateSuratTugasPdfBase64_ === 'function') {
        pdfStRes = generateSuratTugasPdfBase64_(updatedRecord, pesertaList, ekstra, payload.nomor_st);
      }

      // B. Kompilasi PDF SPD (jika ada nomor SPD atau ada peserta dengan fasilitas SPD)
      const hasSpd = (payload.nomor_spd && String(payload.nomor_spd).trim() !== '') ||
                     pesertaList.some(function(p) { return p.get_spd === true; });
      if (hasSpd && typeof generateSpdPdfBase64_ === 'function') {
        pdfSpdRes = generateSpdPdfBase64_(updatedRecord, pesertaList, ekstra, payload.nomor_spd);
      }

      // C. Kompilasi PDF Surat Penunjukan Plh (untuk setiap pejabat yang dinas & tunjuk Plh)
      if (typeof generatePlhPdfBase64_ === 'function') {
        let plhTargets = [];
        if (payload.plh_results) {
          if (Array.isArray(payload.plh_results)) {
            plhTargets = payload.plh_results;
          } else if (typeof payload.plh_results === 'string') {
            try { plhTargets = JSON.parse(payload.plh_results); } catch (e) { plhTargets = []; }
          }
        }
        if (!plhTargets || plhTargets.length === 0) {
          plhTargets = pesertaList.filter(function(p) { return p.plh_nip && String(p.plh_nip).trim() !== ''; });
        }

        for (let t = 0; t < plhTargets.length; t++) {
          const target = plhTargets[t];
          const noPlhItem = target.nomor_plh || payload.nomor_plh || (ekstra ? ekstra.nomor_plh : '') || '';
          const singlePlhPdf = generatePlhPdfBase64_(updatedRecord, target, ekstra, noPlhItem);
          plhPdfList.push({
            nip_pejabat_asal: target.nip_pejabat_asal || target.nip || '',
            plh_nip: target.plh_nip || '',
            plh_nama: target.plh_nama || '',
            nomor_plh: noPlhItem,
            pdf_base64: singlePlhPdf.pdf_base64,
            pdf_filename: singlePlhPdf.pdf_filename
          });
        }
      }
    } catch (errPdf) {
      Logger.log("⚠️ [n8n ST Callback PDF Error] Gagal kompilasi PDF: " + errPdf.toString());
    }

    Logger.log("✅ [n8n ST Callback] Sukses update ST ID: " + idST + " -> ST: " + payload.nomor_st + ", SPD: " + payload.nomor_spd + " (PDFs ready: ST=" + (pdfStRes.pdf_base64 ? 'OK' : 'NO') + ", SPD=" + (pdfSpdRes.pdf_base64 ? 'OK' : 'NO') + ", PLH=" + plhPdfList.length + ")");
    return {
      status: 'success',
      message: 'Nomor Surat Tugas terpadu berhasil diperbarui & PDF resmi siap disuntikkan.',
      id_st: idST,
      nomor_st: payload.nomor_st || '',
      nomor_spd: payload.nomor_spd || '',
      nomor_plh: payload.nomor_plh || '',
      pdf_st: pdfStRes,
      pdf_spd: pdfSpdRes,
      pdf_plh_list: plhPdfList
    };
  } catch (err) {
    Logger.log("❌ [n8n ST Callback Error] " + err.toString());
    return { status: 'error', message: err.toString() };
  }
}