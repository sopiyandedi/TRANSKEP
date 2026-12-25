// ==========================================
// FILE: rekapitulasi.gs
// Deskripsi: Backend Controller untuk Rekapitulasi & Mesin Auto-Routing (Eskalasi/Delegasi)
// ==========================================

function parseRoutingDate_(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
  const s = String(val).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  const idFmt = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (idFmt) {
    const d = new Date(Number(idFmt[3]), Number(idFmt[2]) - 1, Number(idFmt[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(s);
  return isNaN(fallback.getTime()) ? null : new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}

function getSmartRouting(atasanNip, pejabatNip, tglMulai, tglSelesai, userNip, clientToken) {
  try {
    if (!cekOtorisasi(userNip, clientToken)) return { status: 'error', message: 'Akses Ditolak: Sesi tidak valid.' };

    const normNip = function(v) {
      if (typeof normalizeNipKey_ === 'function') return normalizeNipKey_(v);
      return String(v || '').replace(/['"\s]/g, '').trim();
    };

    const ss = getDB();
    const userSheet = ss.getSheetByName('user_data');
    const cutiSheet = ss.getSheetByName('cuti_log');

    const users = readUserSheetDecrypted_(userSheet);
    const cutis = cutiSheet ? readCutiSheetDecrypted_(cutiSheet) : [];

    let userList = [];
    for (let i = 1; i < users.length; i++) {
      userList.push({ nip: normNip(users[i][0]), nama: users[i][1], jabatan: users[i][2] });
    }

    let absences = [];
    for (let i = 1; i < cutis.length; i++) {
      if (cutis[i][7] === 'Disetujui') {
        let hist = cutis[i][16] || '{}';
        let plh = '';
        try { let p = JSON.parse(hist); plh = normNip(p.plh_nip || ''); } catch (e) {}
        if (!plh) {
          const rawCol13 = String(cutis[i][12] || '').trim();
          if (/^'?\d{10,20}$/.test(rawCol13)) {
            plh = normNip(rawCol13);
          }
        }
        const cStart = parseRoutingDate_(cutis[i][4]);
        const cEnd = parseRoutingDate_(cutis[i][5]) || cStart;
        if (cStart && cEnd) {
          absences.push({
            nip: normNip(cutis[i][2]),
            start: cStart,
            end: cEnd,
            plh_nip: plh,
            jenis: 'Cuti (' + cutis[i][3] + ')'
          });
        }
      }
    }

    // Baca Surat Tugas aktif murni dari Cloud Firestore (surat_tugas_documents) dengan cache 60 detik
    let stDocs = [];
    const stCacheKey = 'transkep_smart_routing_st_v1';
    let loadedFromCache = false;
    try {
      const cachedSt = CacheService.getScriptCache().get(stCacheKey);
      if (cachedSt) {
        const parsedCache = JSON.parse(cachedSt);
        if (Array.isArray(parsedCache)) {
          stDocs = parsedCache;
          loadedFromCache = true;
        }
      }
    } catch (eCache) {}

    if (!loadedFromCache && typeof firestoreRestListCollection_ === 'function') {
      const fsRes = firestoreRestListCollection_('surat_tugas_documents');
      if (fsRes && fsRes.ok && Array.isArray(fsRes.documents)) {
        const compactSt = [];
        for (let i = 0; i < fsRes.documents.length; i++) {
          const st = fsRes.documents[i];
          if (!st) continue;
          const statusUp = String(st.status || 'DISETUJUI').trim().toUpperCase();
          if (statusUp === 'DIBATALKAN' || statusUp === 'DITOLAK') continue;
          compactSt.push({
            tgl_mulai: String(st.tgl_mulai || ''),
            tgl_selesai: String(st.tgl_selesai || ''),
            status: statusUp,
            peserta: st.peserta
          });
        }
        stDocs = compactSt;
        try {
          CacheService.getScriptCache().put(stCacheKey, JSON.stringify(compactSt), 60);
        } catch (ePut) {}
      }
    }

    for (let i = 0; i < stDocs.length; i++) {
      const st = stDocs[i];
      const statusUp = String(st.status || 'DISETUJUI').trim().toUpperCase();
      if (statusUp === 'DIBATALKAN' || statusUp === 'DITOLAK') continue;
      const sStart = parseRoutingDate_(st.tgl_mulai);
      const sEnd = parseRoutingDate_(st.tgl_selesai) || sStart;
      if (!sStart || !sEnd) continue;

      let pArr = [];
      if (Array.isArray(st.peserta)) {
        pArr = st.peserta;
      } else if (typeof st.peserta === 'string' && st.peserta.trim()) {
        try {
          const parsedP = JSON.parse(st.peserta);
          if (Array.isArray(parsedP)) pArr = parsedP;
        } catch (e) {}
      }
      pArr.forEach(function(p) {
        if (!p || typeof p !== 'object') return;
        const pNip = normNip(p.nip);
        if (!pNip) return;
        absences.push({
          nip: pNip,
          start: sStart,
          end: sEnd,
          plh_nip: normNip(p.plh_nip || ''),
          jenis: 'Dinas Luar'
        });
      });
    }

    // Helper: Cek Irisan Tanggal
    function checkOverlap(tMulai, tSelesai, aStart, aEnd) {
      let ts = parseRoutingDate_(tMulai);
      let te = parseRoutingDate_(tSelesai) || ts;
      let as = parseRoutingDate_(aStart);
      let ae = parseRoutingDate_(aEnd) || as;
      if (!ts || !te || !as || !ae) return false;
      ts.setHours(0, 0, 0, 0);
      te.setHours(23, 59, 59, 999);
      as.setHours(0, 0, 0, 0);
      ae.setHours(23, 59, 59, 999);
      return (ts <= ae) && (te >= as);
    }

    // Helper: Cari NIP berdasarkan Nama Jabatan
    function getRoleNip(roleName) {
      let found = userList.find(u => String(u.jabatan).toLowerCase() === roleName.toLowerCase());
      if (!found) found = userList.find(u => String(u.jabatan).toLowerCase().includes(roleName.toLowerCase()));
      return found ? found.nip : null;
    }

    let routingMessages = [];

    // Mesin Utama: Resolve (Eskalasi / Delegasi)
    function resolvePejabat(currentNip, typeName) {
      let resolvedNip = normNip(currentNip);
      let loopCount = 0;

      while (loopCount < 3) { // Maks 3 lompatan agar tidak infinite loop
        loopCount++;
        let userObj = userList.find(u => u.nip === resolvedNip);
        if (!userObj) break;

        let isAbsent = false;
        let assignedPlh = '';
        let absenceReason = '';

        // Cek apakah Pejabat saat ini absen di tanggal tersebut
        for (let a of absences) {
          if (a.nip === resolvedNip && checkOverlap(tglMulai, tglSelesai, a.start, a.end)) {
            isAbsent = true;
            assignedPlh = a.plh_nip;
            absenceReason = a.jenis;
            break;
          }
        }

        if (!isAbsent) break; // Pejabat hadir, stop pencarian!

        let jab = String(userObj.jabatan).toLowerCase();

        // LOGIKA A & B: Eskalasi Naik Tingkat
        if (jab.includes('panitera muda') || jab.includes('panmud')) {
          let paniteraNip = getRoleNip('panitera');
          if (paniteraNip && paniteraNip !== resolvedNip) {
            routingMessages.push(`- <b>${typeName}</b> dialihkan (naik) ke Panitera karena Panitera Muda sedang ${absenceReason}.`);
            resolvedNip = paniteraNip;
            continue; // Ulang loop untuk mengecek apakah Panitera juga absen
          }
        } else if (jab.includes('kepala sub bagian') || jab.includes('kasubbag')) {
          let sekNip = getRoleNip('sekretaris');
          if (sekNip && sekNip !== resolvedNip) {
            routingMessages.push(`- <b>${typeName}</b> dialihkan (naik) ke Sekretaris karena Kasubbag sedang ${absenceReason}.`);
            resolvedNip = sekNip;
            continue;
          }
        }

        // LOGIKA C: Delegasi ke Plh
        if (assignedPlh) {
          let plhObj = userList.find(u => u.nip === assignedPlh);
          let plhName = plhObj ? plhObj.nama : 'Pejabat PLH';
          routingMessages.push(`- <b>${typeName}</b> dialihkan ke ${plhName} (selaku Plh), karena ${userObj.nama} sedang ${absenceReason}.`);
          resolvedNip = assignedPlh;
        } else {
          routingMessages.push(`- <b>Peringatan:</b> ${userObj.nama} sedang ${absenceReason} namun belum ada Plh di sistem.`);
          break; // Mentok, berhenti.
        }
      }

      return resolvedNip;
    }

    let finalAtasan = resolvePejabat(atasanNip, 'Atasan Langsung');
    let finalPejabat = resolvePejabat(pejabatNip, 'Pejabat Berwenang');

    return {
      status: 'success',
      data: {
        atasan_nip: finalAtasan,
        pejabat_nip: finalPejabat,
        pesan: routingMessages.length > 0 ? routingMessages.join('<br>') : ''
      }
    };
  } catch (err) {
    return { status: 'error', message: err.toString() };
  }
}