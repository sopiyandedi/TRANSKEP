// =========================================================================
// FILE: modules/sk/sk_doc_parser.js (Utilitas Bersama Ekstraksi SK Word & PDF)
// DESKRIPSI: Parsing .docx (Mammoth), .doc (Binary OLE), dan .pdf (PDF.js X/Y)
//            serta pencocokan otomatis Nama/NIP/Jabatan Pegawai TRANSKEP.
// =========================================================================

(function (global) {
  'use strict';

  const MONTH_MAP = {
    januari: '01', jan: '01',
    februari: '02', pebruari: '02', feb: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05', may: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', aug: '08', agu: '08', ags: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', oct: '10', okt: '10',
    november: '11', nopember: '11', nov: '11',
    desember: '12', dec: '12', des: '12'
  };

  function stripTitles(s) {
    const preCleaned = String(s || '')
      .replace(/\b(?:S|M|A)\s*\.\s*(?:Sy|Ag|H\.I|H|E|T|Kom|Pd|Sos|Ip|Si|Ak|Psi|Km|Kn|Md|Ab|Tr)\b\.?/gi, ' ')
      .replace(/\b(drs|dra|dr|ir|prof|kh|ust|h|hj|sh|mh|sag|ssi|ssy|sip|se|st|mt|sak|skom|mkom|spd|mpd|skm|mkn|skep|ns|apt|amd|ab|mm|ma|shi|mhi|ak|ca|spsi|mpsi|sthi|mth)\b\.?/gi, ' ');
    return preCleaned
      .replace(/[^a-zA-Z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  const SK_LOWER_WORDS = new Set([
    'dan', 'di', 'ke', 'dari', 'pada', 'untuk', 'yang', 'atau', 'sebagai',
    'dalam', 'atas', 'serta', 'tentang', 'oleh', 'terhadap', 'antara', 'dengan', 'guna', 'secara'
  ]);
  const SK_UPPER_ACRONYMS = new Set([
    'TI', 'IT', 'TIK', 'PTSP', 'ZI', 'WBK', 'WBBM', 'SK', 'SOP', 'MA', 'RI',
    'SIWAS', 'SIPP', 'BMN', 'SAKIP', 'PPID', 'ASN', 'PPPK', 'PNS', 'PA', 'KPA',
    'PNBP', 'SPBE', 'DIPA', 'ATK', 'UU', 'PP', 'PERMA', 'SEMA', 'SIMARI', 'APM',
    'SMAP', 'PTWP', 'IKAHI', 'IPASPI', 'DHARMAYUKTI',
    'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'
  ]);

  function formatCleanTitleCase(rawText) {
    const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const tokens = clean.split(' ');
    return tokens.map((tok, idx) => {
      const mTok = tok.match(/^([("'`/\[]*)(.*?)([)"'`/\].,;:]*)$/);
      const lead = mTok ? mTok[1] : '';
      const core = mTok ? mTok[2] : tok;
      const trail = mTok ? mTok[3] : '';
      if (!core) return tok;

      if (core.includes('-') && !/^-+$/.test(core)) {
        const sub = core.split('-').map((part) => {
          const up = part.toUpperCase();
          if (SK_UPPER_ACRONYMS.has(up)) return up;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        }).join('-');
        return lead + sub + trail;
      }

      const up = core.toUpperCase();
      const low = core.toLowerCase();
      if (SK_UPPER_ACRONYMS.has(up)) return lead + up + trail;
      if (idx > 0 && SK_LOWER_WORDS.has(low) && !lead.includes(':')) {
        return lead + low + trail;
      }
      return lead + low.charAt(0).toUpperCase() + low.slice(1) + trail;
    }).join(' ').replace(/\s+/g, ' ').trim();
  }

  function formatCleanSkTitle(rawTitle) {
    let clean = String(rawTitle || '')
      .replace(/\.(pdf|docx?)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return '';
    clean = clean
      .replace(/(?:\s+(?:pada|di(?:\s+lingkungan)?)\s+)?Pengadilan\s+Agama\s+Indramayu\.?\s*$/i, '')
      .replace(/[.\s,;:-]+$/, '')
      .trim();
    return formatCleanTitleCase(clean);
  }

  function parseIndoDateToIso(dateStr) {
    if (!dateStr) return '';
    const clean = String(dateStr)
      .replace(/\b(19|20)\s+(\d{2})\b/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

    const m = clean.match(/(\d{1,2})\s*[-\/\s]\s*([a-zA-Z]+)\s*[-\/\s]\s*(\d{4})/);
    if (m) {
      const dd = String(m[1]).padStart(2, '0');
      const mm = MONTH_MAP[m[2].toLowerCase()];
      const yyyy = m[3];
      if (mm) return `${yyyy}-${mm}-${dd}`;
    }

    const mNumeric = clean.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
    if (mNumeric) {
      const dd = parseInt(mNumeric[1], 10);
      const mm = parseInt(mNumeric[2], 10);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        return `${mNumeric[3]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      }
    }
    return '';
  }

  function extractLegacyDocStream(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    let raw = '';
    const CHUNK = 8192;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      raw += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
    }

    let startIdx = -1;
    const bjbjIdx = raw.indexOf('bjbj');
    if (bjbjIdx !== -1) {
      const afterFib = raw.slice(bjbjIdx + 100);
      const matchStart = afterFib.search(/(KETUA|SEKRETARIS|KEPUTUSAN|PENGADILAN\s+AGAMA|MAHKAMAH\s+AGUNG)/i);
      if (matchStart !== -1) {
        startIdx = bjbjIdx + 100 + matchStart;
      }
    }
    if (startIdx === -1) {
      startIdx = raw.search(/(KEPUTUSAN\s+(KETUA|SEKRETARIS)|KETUA\s+PENGADILAN\s+AGAMA)/i);
    }
    if (startIdx === -1) return '';

    let slice = raw.slice(startIdx);
    const nullRun = slice.indexOf('\x00\x00\x00\x00');
    if (nullRun !== -1) {
      slice = slice.slice(0, nullRun);
    }

    return slice.replace(/[\x00-\x06\x08\x0B\x0C\x0E-\x1F]/g, '');
  }

  /**
   * Mencocokkan 1 baris personil hasil ekstraksi dokumen terhadap daftar pegawai TRANSKEP.
   * Memperbarui row secara in-place dan menambahkan metadata status pencocokan.
   */
  function autoMatchPegawaiRow(row, usersList) {
    if (!row) return row;
    const uList = Array.isArray(usersList) ? usersList : [];
    const rawNama = String(row.nama || '').trim();
    const rawNipHint = String(row.nip || '').replace(/['"\s.-]/g, '').trim();
    const rawJabDinas = String(row.jabatan_dinas || '').trim();

    row.source_nama = row.source_nama || rawNama;
    row.source_jabatan_dinas = row.source_jabatan_dinas || rawJabDinas;
    row.match_status = 'unmatched';
    row.match_label = 'Perlu Cek Admin';

    if (uList.length === 0) return row;

    // 1. Cek jika ada NIP 18 digit eksplisit (di row.nip atau terselip di teks nama)
    const nipInNama = rawNama.match(/\b(19\d{16}|20\d{16})\b/);
    const explicitNip = /^\d{18}$/.test(rawNipHint) ? rawNipHint : (nipInNama ? nipInNama[1] : '');
    if (explicitNip) {
      const byNip = uList.find(u => String(u.nip).trim() === explicitNip);
      if (byNip) {
        row.nip = byNip.nip;
        row.nama = byNip.nama;
        if (!row.jabatan_dinas || row.jabatan_dinas === '-') row.jabatan_dinas = byNip.jabatan || '-';
        row.match_status = 'matched';
        row.match_label = 'NIP Cocok';
        return row;
      }
    }

    // 2. Pencocokan Nama Pegawai (jika bukan 'noname' / kosong)
    const cleanedNama = rawNama.replace(/NIP\.?\s*[\d\s.-]+$/i, '').trim();
    if (cleanedNama && cleanedNama.toLowerCase() !== 'noname' && cleanedNama !== '-') {
      let matchedUser = uList.find(u => (u.nama || '').toLowerCase().trim() === cleanedNama.toLowerCase());
      let exactHit = !!matchedUser;
      if (!matchedUser) {
        const targetCore = stripTitles(cleanedNama);
        if (targetCore.length >= 3) {
          const coreCandidates = uList.filter(u => {
            const uCore = stripTitles(u.nama);
            return uCore && (uCore === targetCore || uCore.includes(targetCore) || targetCore.includes(uCore));
          });
          if (coreCandidates.length === 1) {
            matchedUser = coreCandidates[0];
          } else if (coreCandidates.length > 1) {
            // Pilih kandidat dengan panjang inti nama terdekat
            matchedUser = coreCandidates.sort((a, b) => {
              const da = Math.abs(stripTitles(a.nama).length - targetCore.length);
              const db = Math.abs(stripTitles(b.nama).length - targetCore.length);
              return da - db;
            })[0];
          }
        }
      }
      if (matchedUser) {
        row.nip = matchedUser.nip;
        row.nama = matchedUser.nama;
        if (!row.jabatan_dinas || row.jabatan_dinas === '-') row.jabatan_dinas = matchedUser.jabatan || '-';
        row.match_status = 'matched';
        row.match_label = exactHit ? 'Nama Persis' : 'Nama Cocok';
        return row;
      }
    }

    // 3. Fallback jabatan tunggal spesifik apabila nama masih 'noname' atau kosong
    if ((!cleanedNama || cleanedNama.toLowerCase() === 'noname') && rawJabDinas) {
      const jabLower = rawJabDinas.toLowerCase().trim();
      const candidates = uList.filter(u => {
        const uJab = (u.jabatan || '').toLowerCase().trim();
        if (!uJab) return false;
        if (jabLower === 'wakil ketua') return uJab === 'wakil ketua';
        if (jabLower === 'ketua') return uJab === 'ketua';
        if (jabLower === 'panitera') return uJab === 'panitera';
        if (jabLower === 'sekretaris') return uJab === 'sekretaris';
        return uJab === jabLower;
      });
      if (candidates.length === 1) {
        row.nip = candidates[0].nip;
        row.nama = candidates[0].nama;
        row.match_status = 'matched';
        row.match_label = 'Jabatan Cocok';
      }
    }

    return row;
  }

  /**
   * Memetakan indeks kolom header tabel Lampiran I SK secara adaptif.
   */
  function mapLampiranColumnIndices(headerCells) {
    let idxNo = -1, idxNama = -1, idxDinas = -1, idxTim = -1, idxExtra = -1;
    const headersObj = {
      no: 'No',
      nama: 'Nama',
      jabatan_dinas: 'Jabatan Dalam Dinas',
      jabatan_tim: 'Jabatan Tim',
      extra: 'Keterangan'
    };

    const assigned = new Set();

    // Pass 1: Cocokkan kolom spesifik (No, Nama, Jabatan Tim/SK, Jabatan Dinas/Kedinasan) dengan batas kata utuh
    headerCells.forEach((hText, cIdx) => {
      const hLow = String(hText || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (!hLow) return;
      if (idxNo === -1 && /^(?:no|nomor|urut)\b/.test(hLow)) {
        idxNo = cIdx;
        headersObj.no = hText || 'No';
        assigned.add(cIdx);
      } else if (idxNama === -1 && /\bnama\b/.test(hLow)) {
        idxNama = cIdx;
        headersObj.nama = hText || 'Nama';
        assigned.add(cIdx);
      } else if (idxTim === -1 && (
        /\b(?:tim|kedudukan|peran|penugasan|dalam\s+sk|kepanitiaan|panitia|sk)\b/.test(hLow)
      )) {
        idxTim = cIdx;
        headersObj.jabatan_tim = hText || 'Jabatan Tim';
        assigned.add(cIdx);
      } else if (idxDinas === -1 && /\b(?:dinas|kedinasan|struktural)\b/.test(hLow)) {
        idxDinas = cIdx;
        headersObj.jabatan_dinas = hText || 'Jabatan Dalam Dinas';
        assigned.add(cIdx);
      }
    });

    // Pass 2: Fallback untuk kolom "Jabatan" generik / Pangkat & kolom sisa (Keterangan)
    if (idxDinas === -1) {
      let jabIdx = headerCells.findIndex((hText, cIdx) => {
        if (assigned.has(cIdx)) return false;
        const hLow = String(hText || '').toLowerCase().replace(/\s+/g, ' ').trim();
        return /\bjabatan\b/.test(hLow) && !/\b(?:pangkat|gol\.?|golongan|ket\.?|keterangan)\b/.test(hLow);
      });
      if (jabIdx === -1) {
        jabIdx = headerCells.findIndex((hText, cIdx) => {
          if (assigned.has(cIdx)) return false;
          const hLow = String(hText || '').toLowerCase().replace(/\s+/g, ' ').trim();
          return /\bpangkat\b/.test(hLow);
        });
      }
      if (jabIdx !== -1) {
        idxDinas = jabIdx;
        headersObj.jabatan_dinas = headerCells[jabIdx] || 'Jabatan Dalam Dinas';
        assigned.add(jabIdx);
      }
    }

    headerCells.forEach((hText, cIdx) => {
      if (idxExtra === -1 && !assigned.has(cIdx)) {
        idxExtra = cIdx;
        headersObj.extra = hText || 'Keterangan';
        assigned.add(cIdx);
      }
    });

    if (idxNama !== -1 && idxDinas === -1 && idxTim === -1 && headerCells.length >= 4) {
      idxDinas = 2;
      idxTim = 3;
    } else if (idxNama !== -1 && idxTim !== -1 && idxDinas === -1 && headerCells.length >= 3) {
      idxDinas = headerCells.findIndex((_, i) => i !== idxNo && i !== idxNama && i !== idxTim);
    }

    return { idxNo, idxNama, idxDinas, idxTim, idxExtra, headersObj };
  }

  function parseHtmlTablesForLampiran(htmlText, usersList) {
    if (!htmlText || typeof DOMParser === 'undefined') return null;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, 'text/html');
      const tables = Array.from(doc.querySelectorAll('table'));
      for (const tbl of tables) {
        const trs = Array.from(tbl.querySelectorAll('tr'));
        if (trs.length < 2) continue;

        let headerRowIdx = -1;
        let headerCells = [];
        for (let r = 0; r < Math.min(3, trs.length); r++) {
          const cells = Array.from(trs[r].querySelectorAll('th, td')).map(c => (c.textContent || '').replace(/\s+/g, ' ').trim());
          const joined = cells.join(' ').toLowerCase();
          const looksLikeProse =
            /^(?:membaca|menimbang|mengingat|memperhatikan|menetapkan|pertama|kesatu|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|bahwa|salinan|tembusan)\b/.test(joined) ||
            /\b(?:menunjuk|mengangkat|menugaskan|mencabut|yang\s+namanya|tersebut\s+dalam|dipandang\s+cakap|sebagai\s+berikut|adalah\s+sebagai)\b/.test(joined) ||
            cells.some(c => c.length > 48 || c.split(/\s+/).filter(Boolean).length > 7);
          if (looksLikeProse) continue;
          if (
            (/\bnama\b/.test(joined) && /\b(?:jabatan|kedudukan|tim|peran|pangkat|gol\.?|golongan|ket\.?|keterangan|dinas|kedinasan)\b/.test(joined)) ||
            (/^(?:no|nomor)\b/.test(joined) && /\bnama\b/.test(joined))
          ) {
            headerRowIdx = r;
            headerCells = cells;
            break;
          }
        }
        if (headerRowIdx === -1) continue;

        // Tangani header tabel 2 baris (colspan / rowspan, misal JABATAN -> DALAM DINAS | DALAM SK)
        if (headerRowIdx + 1 < trs.length) {
          const topCellEls = Array.from(trs[headerRowIdx].querySelectorAll('th, td'));
          const hasMergedSpan = topCellEls.some(c => {
            const cs = parseInt((c.getAttribute && c.getAttribute('colspan')) || '1', 10);
            const rs = parseInt((c.getAttribute && c.getAttribute('rowspan')) || '1', 10);
            return cs > 1 || rs > 1;
          });
          if (hasMergedSpan) {
            const subCellEls = Array.from(trs[headerRowIdx + 1].querySelectorAll('th, td'));
            const expandedHeaders = [];
            let subIdx = 0;
            topCellEls.forEach(tc => {
              const cs = Math.max(1, parseInt((tc.getAttribute && tc.getAttribute('colspan')) || '1', 10));
              const topText = (tc.textContent || '').replace(/\s+/g, ' ').trim();
              if (cs > 1) {
                for (let k = 0; k < cs; k++) {
                  const subEl = subCellEls[subIdx++];
                  const subText = subEl ? (subEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
                  expandedHeaders.push(subText || topText);
                }
              } else {
                expandedHeaders.push(topText);
              }
            });
            if (subIdx > 0 && expandedHeaders.length > 0) {
              headerCells = expandedHeaders;
              headerRowIdx += 1;
            }
          }
        }

        const { idxNo, idxNama, idxDinas, idxTim, idxExtra, headersObj } = mapLampiranColumnIndices(headerCells);
        const extractedRows = [];
        let lastJabatanTim = 'Anggota';

        const numCols = Math.max(headerCells.length, 4);
        const occupiedGrid = [];
        const getCellLines = (cell) => {
          if (!cell) return [''];
          const pList = Array.from(cell.querySelectorAll('p, li'));
          if (pList.length > 1) {
            return pList.map(p => (p.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
          }
          return [(cell.textContent || '').replace(/\s+/g, ' ').trim()];
        };
        const getJoinedCellText = (cell) => {
          if (!cell) return '';
          const pList = Array.from(cell.querySelectorAll('p, li'));
          if (pList.length > 0) {
            return pList.map(p => (p.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          }
          return (cell.textContent || '').replace(/\s+/g, ' ').trim();
        };

        for (let r = headerRowIdx + 1; r < trs.length; r++) {
          const rawCells = Array.from(trs[r].querySelectorAll('td, th'));
          if (rawCells.length === 0) continue;

          const rowEntries = new Array(numCols).fill(null);
          let rawPtr = 0;
          for (let c = 0; c < numCols; c++) {
            if (occupiedGrid[r] && occupiedGrid[r][c]) {
              rowEntries[c] = occupiedGrid[r][c];
              continue;
            }
            if (rawPtr >= rawCells.length) break;
            const cell = rawCells[rawPtr++];
            const rs = Math.max(1, parseInt((cell.getAttribute && cell.getAttribute('rowspan')) || '1', 10));
            const cs = Math.max(1, parseInt((cell.getAttribute && cell.getAttribute('colspan')) || '1', 10));
            const baseEntry = { cell, rowspan: rs, colspan: cs, fromRowSpan: false };
            for (let cc = 0; cc < cs && (c + cc) < numCols; cc++) {
              rowEntries[c + cc] = baseEntry;
              if (rs > 1) {
                for (let rr = 1; rr < rs; rr++) {
                  if (!occupiedGrid[r + rr]) occupiedGrid[r + rr] = [];
                  occupiedGrid[r + rr][c + cc] = { cell, rowspan: rs, colspan: cs, fromRowSpan: true };
                }
              }
            }
            c += (cs - 1);
          }

          if (rawCells.length < 2 && !rowEntries.some(e => e && e.fromRowSpan)) continue;

          const pickEntry = (colIdx) => (colIdx >= 0 && colIdx < rowEntries.length) ? rowEntries[colIdx] : null;
          const namaEntry = pickEntry(idxNama !== -1 ? idxNama : 1);
          const dinasEntry = pickEntry(idxDinas !== -1 ? idxDinas : 2);
          const timEntry = pickEntry(idxTim !== -1 ? idxTim : 3);
          const extraEntry = idxExtra !== -1 ? pickEntry(idxExtra) : null;

          const namaLines = getCellLines(namaEntry && namaEntry.cell);
          const dinasLines = getCellLines(dinasEntry && dinasEntry.cell);
          const timLines = getCellLines(timEntry && timEntry.cell);
          const extraLines = extraEntry ? getCellLines(extraEntry.cell) : [''];

          const timFullJoined = getJoinedCellText(timEntry && timEntry.cell);
          const extraFullJoined = getJoinedCellText(extraEntry && extraEntry.cell);
          const isTimMergedOrSinglePerson =
            (timEntry && (timEntry.rowspan > 1 || timEntry.fromRowSpan)) ||
            namaLines.length <= 1 ||
            timLines.length !== namaLines.length;

          const maxSubRows = Math.max(namaLines.length, dinasLines.length);
          for (let s = 0; s < maxSubRows; s++) {
            const nm = namaLines[s] !== undefined ? namaLines[s] : (namaLines[0] || '');
            const dn = dinasLines[s] !== undefined ? dinasLines[s] : (dinasLines[0] || '');
            let tm = isTimMergedOrSinglePerson
              ? timFullJoined
              : (timLines[s] !== undefined ? timLines[s] : timFullJoined);
            const ex = (extraLines.length === namaLines.length && extraLines[s] !== undefined)
              ? extraLines[s]
              : extraFullJoined;

            if (tm) lastJabatanTim = tm;
            else tm = lastJabatanTim;

            if (nm || dn) {
              const rowObj = {
                nama: nm,
                nip: '',
                jabatan_dinas: dn,
                jabatan_tim: tm || 'Anggota',
                extra: ex
              };
              autoMatchPegawaiRow(rowObj, usersList);
              extractedRows.push(rowObj);
            }
          }
        }

        if (extractedRows.length > 0) {
          return {
            headers: headersObj,
            show_extra: idxExtra !== -1,
            rows: extractedRows
          };
        }
      }
    } catch (e) {
      console.warn('[SkDocParser] HTML Table parse warning:', e);
    }
    return null;
  }

  /**
   * Mengekstrak metadata utama SK (pejabat, nomor, judul, tanggal ISO) dari teks naskah utama.
   */
  function extractCoreSkMetadata(fullPlainText, fileName) {
    const normPlain = String(fullPlainText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\x07+/g, '\t');
    const lampIdx = normPlain.search(/(?:^|\n)\s*Lampiran\s+(?:I|1)\b/i);
    const mainPart = lampIdx !== -1 ? normPlain.slice(0, lampIdx) : normPlain;
    const lampiranPart = lampIdx !== -1 ? normPlain.slice(lampIdx) : '';

    let pejabatPembuat = 'KETUA PENGADILAN AGAMA INDRAMAYU';
    if (/KEPUTUSAN\s+SEKRETARIS\s+PENGADILAN\s+AGAMA\s+INDRAMAYU/i.test(mainPart)) {
      pejabatPembuat = 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU';
    } else if (/KEPUTUSAN\s+KETUA\s+PENGADILAN\s+AGAMA\s+INDRAMAYU/i.test(mainPart)) {
      pejabatPembuat = 'KETUA PENGADILAN AGAMA INDRAMAYU';
    }

    let noSk = '';
    const noMatch = mainPart.match(/Nomor\s*:\s*([^\n\t]+)/i) || normPlain.match(/Nomor\s*:\s*([^\n\t]+)/i);
    if (noMatch && noMatch[1]) {
      const cand = noMatch[1]
        .replace(/\b(19|20)\s+(\d{2})\b/g, '$1$2')
        .replace(/\s*\/\s*/g, '/')
        .replace(/\s*-\s*/g, '-')
        .replace(/\s*\.\s*/g, '.')
        .replace(/\s+/g, ' ')
        .trim();
      if (cand && cand !== '-' && !/^\.{3,}$/.test(cand)) {
        noSk = cand;
        if (/\/SEK\./i.test(noSk) && !/\/KPA\./i.test(noSk)) {
          pejabatPembuat = 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU';
        }
      }
    }

    let judulSk = '';
    const tentangMatch = mainPart.match(/TENTANG\s*\n+([\s\S]*?)(?=\n\s*(?:KETUA|SEKRETARIS)\s+PENGADILAN\s+AGAMA|\n\s*Mem(?:b|eb)aca\b|\n\s*Menimbang\b|\n\s*Mengingat\b)/i);
    if (tentangMatch && tentangMatch[1].trim()) {
      const rawJudul = tentangMatch[1]
        .split(/\n+/)
        .map(s => s.trim())
        .filter(Boolean)
        .join(' ');
      judulSk = formatCleanSkTitle(rawJudul);
    } else if (fileName) {
      judulSk = formatCleanSkTitle(String(fileName).replace(/[_]+/g, ' '));
    }

    const findDateInText = (txt) => {
      if (!txt) return '';
      const norm = String(txt)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\b(19|20)\s+(\d{2})\b/g, '$1$2')
        .replace(/\s+/g, ' ');
      return parseIndoDateToIso(norm);
    };

    let tglSkIso = '';
    const tryPadaSlice = (haystack) => {
      if (!haystack) return '';
      const rx = /Pada\s+(?:tanggal|tgl\.?)/ig;
      let m;
      while ((m = rx.exec(haystack)) !== null) {
        const hit = findDateInText(haystack.slice(m.index, m.index + 160));
        if (hit) return hit;
      }
      return '';
    };
    tglSkIso = tryPadaSlice(mainPart) || tryPadaSlice(normPlain);

    if (!tglSkIso) {
      const detRx = /Ditetapkan\s+di\b/ig;
      let dm;
      while ((dm = detRx.exec(mainPart)) !== null) {
        const hit = findDateInText(mainPart.slice(Math.max(0, dm.index - 40), dm.index + 200));
        if (hit) { tglSkIso = hit; break; }
      }
    }
    if (!tglSkIso && lampiranPart) {
      const lampIdxTgl = lampiranPart.search(/Tanggal\s*[:\t]/i);
      if (lampIdxTgl !== -1) {
        tglSkIso = findDateInText(lampiranPart.slice(lampIdxTgl, lampIdxTgl + 120));
      }
    }
    if (!tglSkIso) {
      const footerAnchor = mainPart.search(/(?:ASLI\s+Keputusan|Kelima\s*:|Keempat\s*:|Ditetapkan\s+di|Tembusan\s*:)/i);
      const tailSlice = footerAnchor !== -1 ? mainPart.slice(footerAnchor) : mainPart.slice(Math.max(0, mainPart.length - 500));
      tglSkIso = findDateInText(tailSlice);
    }

    return {
      pejabat_pembuat: pejabatPembuat,
      no_sk: noSk,
      judul_sk: judulSk,
      tgl_sk: tglSkIso,
      mainPart,
      lampiranPart
    };
  }

  /**
   * Mendeteksi apakah byte PDF sudah membawa tanda tangan kriptografis (/Type /Sig & /ByteRange).
   */
  function detectEmbeddedPdfSignature(pdfBytes) {
    try {
      const arr = (pdfBytes instanceof Uint8Array) ? pdfBytes : new Uint8Array(pdfBytes);
      let ascii = '';
      const CHUNK = 8192;
      for (let i = 0; i < arr.length; i += CHUNK) {
        ascii += String.fromCharCode.apply(null, arr.subarray(i, Math.min(i + CHUNK, arr.length)));
      }
      const hasSigDict = /\/Type\s*\/Sig\b/.test(ascii);
      const hasByteRange = /\/ByteRange\s*\[\s*\d+\s+\d+\s+\d+\s+\d+\s*\]/.test(ascii);
      const hasSubFilter = /\/SubFilter\s*\/(?:adbe\.pkcs7|ETSI\.CAdES)/.test(ascii);
      const isBsreIssuer = /Balai\s+(?:Besar\s+)?Sertifikasi\s+Elektronik|BSrE|BSSN|Adobe\.PPKLite/i.test(ascii);
      return {
        signed: hasSigDict && hasByteRange && hasSubFilter,
        isBsre: hasSigDict && hasByteRange && /BSrE|Balai\s+(?:Besar\s+)?Sertifikasi\s+Elektronik|BSSN/i.test(ascii),
        isExternalOrSigned: (hasSigDict && hasByteRange) || isBsreIssuer
      };
    } catch (e) {
      return { signed: false, isBsre: false, isExternalOrSigned: false };
    }
  }

  /**
   * Mengelompokkan item teks PDF.js menjadi baris visual berurutan atas-ke-bawah dengan koordinat X/Y.
   */
  function groupPdfTextItemsToRows(items) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const tokens = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !it.str) continue;
      const rawText = String(it.str).replace(/\u00a0/g, ' ');
      if (!rawText.trim()) continue;
      const tr = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      const x = Number(tr[4]) || 0;
      const y = Number(tr[5]) || 0;
      const w = Number(it.width) || (rawText.length * 4);
      tokens.push({
        x, y, endX: x + w,
        text: rawText.trim(),
        leadSpace: /^\s/.test(rawText),
        trailSpace: /\s$/.test(rawText)
      });
    }
    if (tokens.length === 0) return [];

    // Sort top-to-bottom (Y besar di atas pada koordinat PDF), lalu kiri-ke-kanan (X kecil)
    tokens.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 4.2) return b.y - a.y;
      return a.x - b.x;
    });

    const rows = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow.y - tok.y) <= 4.2) {
        lastRow.tokens.push(tok);
        lastRow.y = (lastRow.y + tok.y) / 2;
      } else {
        rows.push({ y: tok.y, tokens: [tok] });
      }
    }

    rows.forEach(r => {
      r.tokens.sort((a, b) => a.x - b.x);
      let line = '';
      for (let i = 0; i < r.tokens.length; i++) {
        const cur = r.tokens[i];
        if (i === 0) {
          line = cur.text;
        } else {
          const prev = r.tokens[i - 1];
          const gap = cur.x - prev.endX;
          if (gap > 14) {
            line += '\t' + cur.text;
          } else if (prev.trailSpace || cur.leadSpace || gap >= 1.35) {
            line += ' ' + cur.text;
          } else {
            line += cur.text;
          }
        }
      }
      r.text = line.replace(/\s+/g, ' ').trim();
      r.tabText = line.trim();
    });

    return rows;
  }

  /**
   * Mengekstrak segmen garis horizontal dan vertikal tabel dari operator grafis PDF.js (`page.getOperatorList()`).
   * Mendukung garis stroke maupun rectangle tipis hasil ekspor MS Word / Chrome / PDF-lib.
   */
  function extractPdfPageGridLines(opList, customOps) {
    const OPS = customOps || (global.pdfjsLib && global.pdfjsLib.OPS) || {
      save: 10, restore: 11, transform: 12,
      moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17,
      closePath: 18, rectangle: 19,
      stroke: 20, closeStroke: 21, fill: 22, eoFill: 23,
      fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27,
      endPath: 28, clip: 29, eoClip: 30, constructPath: 91
    };
    const emptyRes = { hLines: [], vLines: [] };
    if (!opList || !Array.isArray(opList.fnArray) || !Array.isArray(opList.argsArray)) return emptyRes;

    const mulMat = (m1, m2) => [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
    const applyPt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let curX = 0, curY = 0, startX = 0, startY = 0;
    let pendingLines = [];
    let pendingRects = [];
    const rawH = [];
    const rawV = [];

    const pushLineSeg = (x1, y1, x2, y2) => {
      const dx = Math.abs(x2 - x1);
      const dy = Math.abs(y2 - y1);
      if (dy <= 1.8 && dx >= 10) {
        rawH.push({ y: (y1 + y2) / 2, x1: Math.min(x1, x2), x2: Math.max(x1, x2) });
      } else if (dx <= 1.8 && dy >= 8) {
        rawV.push({ x: (x1 + x2) / 2, y1: Math.min(y1, y2), y2: Math.max(y1, y2) });
      }
    };

    const commitPath = (paintMode) => {
      // paintMode: 'stroke' | 'fill' | 'fillStroke'
      if (paintMode === 'stroke' || paintMode === 'fillStroke') {
        pendingLines.forEach(l => pushLineSeg(l.x1, l.y1, l.x2, l.y2));
        pendingRects.forEach(rc => {
          if (rc.h <= 4.0 && rc.w >= 10) {
            rawH.push({ y: (rc.minY + rc.maxY) / 2, x1: rc.minX, x2: rc.maxX });
          } else if (rc.w <= 4.0 && rc.h >= 8) {
            rawV.push({ x: (rc.minX + rc.maxX) / 2, y1: rc.minY, y2: rc.maxY });
          } else if (rc.w >= 10 && rc.h >= 8) {
            rawH.push({ y: rc.maxY, x1: rc.minX, x2: rc.maxX });
            rawH.push({ y: rc.minY, x1: rc.minX, x2: rc.maxX });
            rawV.push({ x: rc.minX, y1: rc.minY, y2: rc.maxY });
            rawV.push({ x: rc.maxX, y1: rc.minY, y2: rc.maxY });
          }
        });
      } else if (paintMode === 'fill') {
        // MS Word mencetak border tabel sebagai rectangle tipis terisi (fill)
        pendingRects.forEach(rc => {
          if (rc.h <= 4.0 && rc.w >= 10) {
            rawH.push({ y: (rc.minY + rc.maxY) / 2, x1: rc.minX, x2: rc.maxX });
          } else if (rc.w <= 4.0 && rc.h >= 8) {
            rawV.push({ x: (rc.minX + rc.maxX) / 2, y1: rc.minY, y2: rc.maxY });
          }
        });
      }
      pendingLines = [];
      pendingRects = [];
    };

    const handlePathOp = (subOp, a0, a1, a2, a3, a4, a5) => {
      if (subOp === OPS.moveTo) {
        const pt = applyPt(ctm, a0, a1);
        curX = pt[0]; curY = pt[1];
        startX = curX; startY = curY;
      } else if (subOp === OPS.lineTo) {
        const pt = applyPt(ctm, a0, a1);
        pendingLines.push({ x1: curX, y1: curY, x2: pt[0], y2: pt[1] });
        curX = pt[0]; curY = pt[1];
      } else if (subOp === OPS.curveTo) {
        const pt = applyPt(ctm, a4, a5);
        curX = pt[0]; curY = pt[1];
      } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
        const pt = applyPt(ctm, a2, a3);
        curX = pt[0]; curY = pt[1];
      } else if (subOp === OPS.closePath) {
        if (Math.hypot(curX - startX, curY - startY) >= 8) {
          pendingLines.push({ x1: curX, y1: curY, x2: startX, y2: startY });
        }
        curX = startX; curY = startY;
      } else if (subOp === OPS.rectangle) {
        const p1 = applyPt(ctm, a0, a1);
        const p2 = applyPt(ctm, a0 + a2, a1);
        const p3 = applyPt(ctm, a0 + a2, a1 + a3);
        const p4 = applyPt(ctm, a0, a1 + a3);
        const xs = [p1[0], p2[0], p3[0], p4[0]];
        const ys = [p1[1], p2[1], p3[1], p4[1]];
        const minX = Math.min.apply(null, xs);
        const maxX = Math.max.apply(null, xs);
        const minY = Math.min.apply(null, ys);
        const maxY = Math.max.apply(null, ys);
        pendingRects.push({ minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY });
      }
    };

    const fnArr = opList.fnArray;
    const argsArr = opList.argsArray;
    for (let i = 0; i < fnArr.length; i++) {
      const fn = fnArr[i];
      const args = argsArr[i] || [];
      if (fn === OPS.save) {
        stack.push(ctm.slice());
      } else if (fn === OPS.restore) {
        if (stack.length > 0) ctm = stack.pop();
      } else if (fn === OPS.transform) {
        if (args.length >= 6) ctm = mulMat(ctm, args);
      } else if (fn === OPS.moveTo || fn === OPS.lineTo || fn === OPS.curveTo || fn === OPS.curveTo2 || fn === OPS.curveTo3 || fn === OPS.closePath || fn === OPS.rectangle) {
        handlePathOp(fn, args[0], args[1], args[2], args[3], args[4], args[5]);
      } else if (fn === OPS.constructPath) {
        const subOps = Array.isArray(args[0]) ? args[0] : [];
        const coords = Array.isArray(args[1]) || ArrayBuffer.isView(args[1]) ? args[1] : [];
        let ptr = 0;
        for (let s = 0; s < subOps.length; s++) {
          const sop = subOps[s];
          if (sop === OPS.moveTo || sop === OPS.lineTo) {
            handlePathOp(sop, coords[ptr], coords[ptr + 1]);
            ptr += 2;
          } else if (sop === OPS.curveTo) {
            handlePathOp(sop, coords[ptr], coords[ptr + 1], coords[ptr + 2], coords[ptr + 3], coords[ptr + 4], coords[ptr + 5]);
            ptr += 6;
          } else if (sop === OPS.curveTo2 || sop === OPS.curveTo3) {
            handlePathOp(sop, coords[ptr], coords[ptr + 1], coords[ptr + 2], coords[ptr + 3]);
            ptr += 4;
          } else if (sop === OPS.closePath) {
            handlePathOp(sop);
          } else if (sop === OPS.rectangle) {
            handlePathOp(sop, coords[ptr], coords[ptr + 1], coords[ptr + 2], coords[ptr + 3]);
            ptr += 4;
          }
        }
      } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
        if (fn === OPS.closeStroke && Math.hypot(curX - startX, curY - startY) >= 8) {
          pendingLines.push({ x1: curX, y1: curY, x2: startX, y2: startY });
        }
        commitPath('stroke');
      } else if (fn === OPS.fill || fn === OPS.eoFill) {
        commitPath('fill');
      } else if (fn === OPS.fillStroke || fn === OPS.eoFillStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) {
        commitPath('fillStroke');
      } else if (fn === OPS.endPath || fn === OPS.clip || fn === OPS.eoClip) {
        pendingLines = [];
        pendingRects = [];
      }
    }

    // Gabungkan segmen kolinear yang benar-benar bersentuhan/overlap (gap <= 3.5pt)
    const mergeAxisSegs = (segs, axisKey, startKey, endKey) => {
      const sorted = segs.slice().sort((a, b) => (a[axisKey] - b[axisKey]) || (a[startKey] - b[startKey]));
      const out = [];
      for (let i = 0; i < sorted.length; i++) {
        const cur = sorted[i];
        let merged = false;
        for (let j = out.length - 1; j >= 0; j--) {
          const prev = out[j];
          if (Math.abs(prev[axisKey] - cur[axisKey]) > 2.0) {
            if (cur[axisKey] - prev[axisKey] > 2.0) break;
            continue;
          }
          if (cur[startKey] <= prev[endKey] + 3.5 && cur[endKey] >= prev[startKey] - 3.5) {
            prev[axisKey] = (prev[axisKey] + cur[axisKey]) / 2;
            prev[startKey] = Math.min(prev[startKey], cur[startKey]);
            prev[endKey] = Math.max(prev[endKey], cur[endKey]);
            merged = true;
            break;
          }
        }
        if (!merged) {
          out.push({ [axisKey]: cur[axisKey], [startKey]: cur[startKey], [endKey]: cur[endKey] });
        }
      }
      return out;
    };

    return {
      hLines: mergeAxisSegs(rawH, 'y', 'x1', 'x2'),
      vLines: mergeAxisSegs(rawV, 'x', 'y1', 'y2')
    };
  }

  /**
   * Mengekstrak baris-baris tabel Lampiran I dari array halaman berisi baris X/Y hasil PDF.js.
   */
  function extractLampiranMembersFromPdfPages(pagesRows, usersList, pagesGrid) {
    if (!Array.isArray(pagesRows) || pagesRows.length === 0) return [];

    let colLayout = null;
    const rawEntries = [];
    let lastJabatanTim = 'Anggota';

    const joinTokensSmart = (toks) => {
      if (!toks || toks.length === 0) return '';
      const sorted = toks.slice().sort((a, b) => a.x - b.x);
      let out = sorted[0].text;
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const cur = sorted[i];
        const gap = cur.x - prev.endX;
        if (prev.trailSpace || cur.leadSpace || gap >= 1.35) {
          out += ' ' + cur.text;
        } else {
          out += cur.text;
        }
      }
      return out.replace(/\s+/g, ' ').trim();
    };

    const mergeKerningPhrases = (tokens) => {
      if (!Array.isArray(tokens) || tokens.length === 0) return [];
      const sorted = tokens.slice().sort((a, b) => a.x - b.x);
      const phrases = [];
      for (let i = 0; i < sorted.length; i++) {
        const tk = sorted[i];
        const prev = phrases[phrases.length - 1];
        if (prev && (tk.x - prev.endX) < 1.35 && !prev.trailSpace && !tk.leadSpace) {
          prev.text += tk.text;
          prev.endX = Math.max(prev.endX, tk.endX);
          prev.trailSpace = tk.trailSpace;
        } else {
          phrases.push({
            x: tk.x,
            endX: tk.endX,
            text: tk.text,
            leadSpace: tk.leadSpace,
            trailSpace: tk.trailSpace
          });
        }
      }
      return phrases;
    };

    const clusterHeaderTokens = (tokens, maxGap = 18) => {
      const phrases = mergeKerningPhrases(tokens);
      const clusters = [];
      for (let i = 0; i < phrases.length; i++) {
        const ph = phrases[i];
        const prev = clusters[clusters.length - 1];
        if (prev && (ph.x - prev.endX) <= maxGap) {
          prev.text += ' ' + ph.text;
          prev.endX = Math.max(prev.endX, ph.endX);
        } else {
          clusters.push({ x: ph.x, endX: ph.endX, text: ph.text });
        }
      }
      return clusters;
    };

    const isHeaderContinuationRow = (nextRow) => {
      if (!nextRow || !nextRow.text) return false;
      const t = nextRow.text.trim();
      if (/^\d{1,3}\.?\s+\S/.test(t)) return false;
      if (/\b(?:19|20)\d{6}\s*\d{6}\s*\d\s*\d{3}\b/.test(t)) return false;
      if (/\b(?:s\.h|s\.ag|s\.sy|m\.h|s\.e|s\.t|s\.m|drs\.)\b/i.test(t)) return false;
      if (/\b(?:wakil\s+ketua|panitera|sekretaris|kasubag|analis|arsiparis)\b/i.test(t)) return false;
      return /\b(?:no\.?|nomor|dinas|kedinasan|tim|dalam\s*sk|kepanitiaan|panitia|kedudukan|peran|ket\.?|keterangan|jabatan|pangkat|gol\.?|ruang)\b/i.test(t);
    };

    const isStopRow = (row, allPageRows, rowIdx, pageGrid, collectedRows) => {
      const low = (row.text || '').toLowerCase();
      const firstTokX = row.tokens && row.tokens[0] ? row.tokens[0].x : 0;
      if (
        /^(?:ditetapkan\s+di|pada\s+tanggal|lampiran\s+(?:ii|iii|iv|2|3|4)|tembusan|salinan\s+keputusan)\b/i.test(low) ||
        /^(?:plt\.?\s+|plh\.?\s+|wakil\s+)?(?:ketua|sekretaris)\s+pengadilan\s+agama\b/i.test(low)
      ) {
        return true;
      }

      if (firstTokX >= 230 && /^(?:ketua|sekretaris)\s*,?\s*$/i.test(low)) {
        // 1. Pengaman Grid Tabel: jika masih ada >= 2 garis horizontal lebar di bawah baris ini, masih di dalam kotak tabel
        if (pageGrid && Array.isArray(pageGrid.hLines)) {
          const wideLinesBelow = pageGrid.hLines.filter(hl => (hl.x2 - hl.x1) >= 80 && hl.y < (row.y - 2));
          if (wideLinesBelow.length >= 2) {
            return false;
          }
        }

        // 2. Pengaman Lookahead Baris Pegawai: jika masih ada baris bernomor pegawai di 12 baris berikutnya sebelum penutup
        if (Array.isArray(allPageRows) && typeof rowIdx === 'number') {
          for (let j = rowIdx + 1; j < Math.min(allPageRows.length, rowIdx + 13); j++) {
            const nextR = allPageRows[j];
            const nextLow = String(nextR && nextR.text ? nextR.text : '').trim().toLowerCase();
            if (!nextLow) continue;
            if (/^(?:ditetapkan\s+di|pada\s+tanggal|lampiran\s+(?:ii|iii|iv|2|3|4)|tembusan|salinan\s+keputusan)\b/i.test(nextLow)) {
              break;
            }
            const nextFirstX = (nextR.tokens && nextR.tokens[0]) ? nextR.tokens[0].x : 0;
            if (nextFirstX < 120 && /^\d{1,3}\.?\s+[A-Za-z]/i.test(nextR.text.trim())) {
              return false;
            }
          }
        }

        // 3. Pengaman Jarak & Koma: kata jabatan tunggal tanpa koma yang berjarak < 16pt dari baris tabel di atasnya adalah sel kolom Tim/Dinas
        if (!/,\s*$/.test(low) && Array.isArray(collectedRows) && collectedRows.length > 0) {
          const prevY = collectedRows[collectedRows.length - 1].y;
          if ((prevY - row.y) < 16) {
            return false;
          }
        }

        return true;
      }

      return false;
    };

    const buildBounds = (headerLevels, dataRowsSample) => {
      if (!Array.isArray(headerLevels) || headerLevels.length === 0) return null;
      let combined = [];
      const subClusters = [];

      headerLevels.forEach((lvlClusters, lvlIdx) => {
        lvlClusters.forEach(c => {
          combined.push({ ...c, level: lvlIdx });
          if (lvlIdx > 0 && /\b(?:dinas|kedinasan|tim|dalam\s*sk|kepanitiaan|panitia|kedudukan|peran)\b/i.test(c.text)) {
            subClusters.push(c);
          }
        });
      });

      if (subClusters.length > 0) {
        const subMinX = Math.min(...subClusters.map(s => s.x));
        const subMaxX = Math.max(...subClusters.map(s => s.endX));
        combined = combined.filter(c => {
          if (c.level === 0 && /^jabatan(\s+dalam)?$/i.test(c.text.trim())) {
            return c.endX < (subMinX - 15) || c.x > (subMaxX + 15);
          }
          return true;
        });
      }

      combined.sort((a, b) => a.x - b.x);
      if (combined.length < 2) return null;

      // Tolak bila ada klaster teks menyerupai kalimat prosa diktum (bukan label kolom tabel)
      const hasProseCluster = combined.some(c => {
        const txt = String(c.text || '').trim();
        const words = txt.split(/\s+/).filter(Boolean);
        return txt.length > 48 || words.length > 7 || (/[:;]$/.test(txt) && words.length >= 3);
      });
      if (hasProseCluster) return null;

      const mapped = mapLampiranColumnIndices(combined.map(c => c.text));
      if (mapped.idxNama === -1 && mapped.idxNo === -1) return null;

      const cols = combined.map((c, idx) => {
        let minX = idx === 0 ? -Infinity : (combined[idx - 1].endX + c.x) / 2;
        let maxX = idx === combined.length - 1 ? Infinity : (c.endX + combined[idx + 1].x) / 2;
        let role = 'extra';
        if (idx === mapped.idxNo) role = 'no';
        else if (idx === mapped.idxNama) role = 'nama';
        else if (idx === mapped.idxDinas) role = 'dinas';
        else if (idx === mapped.idxTim) role = 'tim';
        return { idx, minX, maxX, x: c.x, endX: c.endX, role, headerText: c.text };
      });

      // Kalibrasi batas kolom No | Nama saat header NAMA rata tengah di kolom lebar
      if (cols.length >= 2 && cols[0].role === 'no' && cols[1].role === 'nama') {
        const cappedBound = Math.min(cols[0].maxX, cols[0].endX + 8);
        cols[0].maxX = cappedBound;
        cols[1].minX = cappedBound;

        if (Array.isArray(dataRowsSample) && dataRowsSample.length > 0) {
          const rightLimit = cols[2] ? cols[2].minX : Infinity;
          let maxNoEndX = -Infinity;
          let minNamaX = Infinity;
          for (let i = 0; i < dataRowsSample.length; i++) {
            const phrases = mergeKerningPhrases(dataRowsSample[i].tokens || []);
            for (let j = 0; j < phrases.length; j++) {
              const ph = phrases[j];
              if (/^\d{1,3}\.?$/.test(ph.text) && ph.x <= cols[0].endX + 12) {
                if (ph.endX > maxNoEndX) maxNoEndX = ph.endX;
              } else if (!/^\d{1,3}\.?$/.test(ph.text) && ph.x > cols[0].endX && ph.x < rightLimit) {
                if (ph.x < minNamaX) minNamaX = ph.x;
              }
            }
          }
          if (maxNoEndX > -Infinity && minNamaX < Infinity && minNamaX > maxNoEndX + 2) {
            const dataBound = (maxNoEndX + minNamaX) / 2;
            cols[0].maxX = dataBound;
            cols[1].minX = dataBound;
          }
        }
      }

      return cols;
    };

    const assignTokenToCol = (cols, tokenCenterX) => {
      for (let i = 0; i < cols.length; i++) {
        if (tokenCenterX >= cols[i].minX && tokenCenterX < cols[i].maxX) {
          return cols[i].role;
        }
      }
      return cols[cols.length - 1].role;
    };

    const isNipText = (s) => {
      const clean = String(s || '').trim();
      if (!clean) return false;
      return /^NIP\.?\s*[\d\s.-]{6,}/i.test(clean) || /^\d{18}$/.test(clean.replace(/\s+/g, ''));
    };

    const flushPageRows = (pageTableRows) => {
      if (!pageTableRows || pageTableRows.length === 0) return;

      const anchors = [];
      for (let i = 0; i < pageTableRows.length; i++) {
        const r = pageTableRows[i];
        if (r.cNama && !isNipText(r.cNama)) {
          const lastAnchorIdx = anchors.length > 0 ? anchors[anchors.length - 1] : -1;
          const isWrappedNama = !r.hasValidNo && lastAnchorIdx >= 0 && !r.cDinas && !r.cTim &&
            !/[,]/.test(r.cNama) && (pageTableRows[lastAnchorIdx].y - r.y) <= 18;
          if (!isWrappedNama) {
            anchors.push(i);
          }
        } else if (r.hasValidNo && !r.cNama && r.cDinas) {
          const lastAnchorIdx = anchors.length > 0 ? anchors[anchors.length - 1] : -1;
          const prevAnchor = lastAnchorIdx >= 0 ? pageTableRows[lastAnchorIdx] : null;
          const belongsToPrevNamedRow = prevAnchor && prevAnchor.cNama && !prevAnchor.hasValidNo && (prevAnchor.y - r.y) <= 16 &&
            !pageTableRows.slice(lastAnchorIdx + 1, i).some(mid => mid.hasValidNo);
          if (!belongsToPrevNamedRow) {
            anchors.push(i);
          }
        }
      }

      if (anchors.length === 0) return;

      const groups = anchors.map(() => []);

      for (let j = 0; j < anchors[0]; j++) {
        if ((pageTableRows[j].y - pageTableRows[anchors[0]].y) <= 40) {
          groups[0].push(pageTableRows[j]);
        }
      }

      for (let a = 0; a < anchors.length - 1; a++) {
        const aIdx = anchors[a];
        const nextIdx = anchors[a + 1];
        groups[a].push(pageTableRows[aIdx]);

        let minSplit = aIdx;
        for (let k = aIdx + 1; k < nextIdx; k++) {
          const rk = pageTableRows[k];
          if ((pageTableRows[aIdx].y - rk.y) > 20) break;
          if (isNipText(rk.cNama) || (rk.cNama && !isNipText(rk.cNama) && !rk.cDinas && !rk.cTim && !rk.hasValidNo)) {
            minSplit = k;
          } else {
            break;
          }
        }

        let bestSplit = minSplit;
        let maxGap = -Infinity;
        for (let m = minSplit; m < nextIdx; m++) {
          let gap = pageTableRows[m].y - pageTableRows[m + 1].y;
          const nextRow = pageTableRows[m + 1];
          const curRow = pageTableRows[m];
          const isTimContinuationOnly = nextRow && nextRow.cTim && !nextRow.cNama && !nextRow.cDinas && !nextRow.hasValidNo &&
            curRow && curRow.cTim && !curRow.cNama && m > aIdx;
          if (isTimContinuationOnly && (curRow.y - nextRow.y) <= 16) {
            gap -= 4;
          }
          if (gap >= maxGap) {
            maxGap = gap;
            bestSplit = m;
          }
        }

        for (let k = aIdx + 1; k <= bestSplit; k++) {
          groups[a].push(pageTableRows[k]);
        }
        for (let k = bestSplit + 1; k < nextIdx; k++) {
          groups[a + 1].push(pageTableRows[k]);
        }
      }

      const lastA = anchors[anchors.length - 1];
      const lastGroup = groups[groups.length - 1];
      lastGroup.push(pageTableRows[lastA]);
      let prevY = pageTableRows[lastA].y;
      for (let k = lastA + 1; k < pageTableRows.length; k++) {
        if ((prevY - pageTableRows[k].y) <= 28) {
          lastGroup.push(pageTableRows[k]);
          prevY = pageTableRows[k].y;
        } else {
          break;
        }
      }

      groups.forEach(g => {
        const namaParts = [];
        const dinasParts = [];
        const timParts = [];
        let nipDigits = '';

        g.forEach(r => {
          if (r.cNama) {
            if (isNipText(r.cNama)) {
              const digits = r.cNama.replace(/\D/g, '');
              if (digits.length === 18) nipDigits = digits;
            } else {
              namaParts.push(r.cNama);
            }
          }
          if (r.cDinas) dinasParts.push(r.cDinas);
          if (r.cTim) timParts.push(r.cTim);
        });

        const nama = namaParts.join(' ').replace(/\s+/g, ' ').trim();
        const jabDinas = dinasParts.join(' ').replace(/\s+/g, ' ').trim();
        let roleTim = timParts.join(' ').replace(/\s+/g, ' ').trim();
        if (roleTim) lastJabatanTim = roleTim;
        else roleTim = lastJabatanTim;

        if (nama || jabDinas) {
          rawEntries.push({
            nama,
            nip: nipDigits,
            jabatan_dinas: jabDinas,
            jabatan_tim: roleTim || 'Anggota'
          });
        }
      });
    };

    const clusterCoords = (vals, tol = 2.5, desc = false) => {
      if (!vals || vals.length === 0) return [];
      const sorted = vals.slice().sort((a, b) => desc ? (b - a) : (a - b));
      const clusters = [];
      for (let i = 0; i < sorted.length; i++) {
        const v = sorted[i];
        const last = clusters[clusters.length - 1];
        if (last && Math.abs(last.val - v) <= tol) {
          last.sum += v;
          last.cnt += 1;
          last.val = last.sum / last.cnt;
        } else {
          clusters.push({ val: v, sum: v, cnt: 1 });
        }
      }
      return clusters.map(c => c.val);
    };

    const calibrateColsWithVerticalLines = (cols, gridLines, headerY) => {
      if (!cols || cols.length < 2 || !gridLines || !Array.isArray(gridLines.vLines) || gridLines.vLines.length === 0) {
        return cols;
      }
      const nextCols = cols.map(c => ({ ...c }));
      const relevantV = gridLines.vLines.filter(vl => {
        const len = vl.y2 - vl.y1;
        return len >= 30 && vl.y2 >= (headerY - 40);
      });
      if (relevantV.length === 0) return nextCols;

      // Kelompokkan garis vertikal berdekatan (mis. sejajar antar halaman bagian) lalu jumlahkan panjangnya
      const vGroups = [];
      relevantV.slice().sort((a, b) => a.x - b.x).forEach(vl => {
        const last = vGroups[vGroups.length - 1];
        if (last && Math.abs(last.x - vl.x) <= 2.5) {
          last.totalLen += (vl.y2 - vl.y1);
        } else {
          vGroups.push({ x: vl.x, totalLen: (vl.y2 - vl.y1) });
        }
      });

      for (let k = 0; k < nextCols.length - 1; k++) {
        const leftC = nextCols[k];
        const rightC = nextCols[k + 1];
        const leftMid = (leftC.x + leftC.endX) / 2;
        const rightMid = (rightC.x + rightC.endX) / 2;
        const cands = vGroups.filter(vg => vg.x > leftMid && vg.x < rightMid && vg.totalLen >= 30);
        if (cands.length > 0) {
          const targetMid = (leftC.endX + rightC.x) / 2;
          cands.sort((a, b) => Math.abs(a.x - targetMid) - Math.abs(b.x - targetMid));
          const splitX = cands[0].x;
          leftC.maxX = splitX;
          rightC.minX = splitX;
        }
      }
      return nextCols;
    };

    const collectHorizontalBoundsInSpan = (hLines, spanX1, spanX2, yLow, yHigh) => {
      const width = Math.max(20, spanX2 - spanX1);
      const minOverlap = Math.min(35, width * 0.35);
      const ys = [];
      for (let i = 0; i < hLines.length; i++) {
        const hl = hLines[i];
        if (hl.y < yLow || hl.y > yHigh) continue;
        const ov = Math.min(hl.x2, spanX2) - Math.max(hl.x1, spanX1);
        if (ov >= minOverlap) ys.push(hl.y);
      }
      return clusterCoords(ys, 2.5, true);
    };

    const flushPageRowsWithGrid = (pageTableRows, cols, gridLines, tableTopHintY) => {
      if (!pageTableRows || pageTableRows.length === 0 || !cols || !gridLines || !Array.isArray(gridLines.hLines) || gridLines.hLines.length < 3) {
        return false;
      }
      const namaCol = cols.find(c => c.role === 'nama');
      if (!namaCol) return false;

      const minRowY = pageTableRows[pageTableRows.length - 1].y - 30;
      const maxRowY = Math.max(pageTableRows[0].y + 24, tableTopHintY || (pageTableRows[0].y + 24));

      const tableHLines = gridLines.hLines.filter(hl => hl.y >= minRowY && hl.y <= maxRowY && (hl.x2 - hl.x1) >= 40);
      if (tableHLines.length < 3) return false;

      const globalMinX = Math.min.apply(null, tableHLines.map(hl => hl.x1));
      const globalMaxX = Math.max.apply(null, tableHLines.map(hl => hl.x2));

      const resolveSpan = (c) => ({
        x1: isFinite(c.minX) ? c.minX : globalMinX,
        x2: isFinite(c.maxX) ? c.maxX : globalMaxX
      });

      const namaSpan = resolveSpan(namaCol);
      const namaYs = collectHorizontalBoundsInSpan(tableHLines, namaSpan.x1, namaSpan.x2, minRowY, maxRowY);
      const validNoCount = pageTableRows.filter(r => r.hasValidNo).length;

      // Wajib memiliki minimal beberapa batas baris agar bukan sekadar kotak luar borderless
      if (namaYs.length < 3 && !(validNoCount <= 1 && namaYs.length >= 2)) {
        return false;
      }

      const rowCenterY = (r) => r.y + 3.5;
      const isRowInCellY = (r, botY, topY) => {
        const cy = rowCenterY(r);
        return cy >= botY && cy < topY;
      };

      const cells = [];
      for (let i = 0; i < namaYs.length - 1; i++) {
        const yTop = namaYs[i];
        const yBot = namaYs[i + 1];
        if ((yTop - yBot) < 8) continue;

        const rowsInCell = pageTableRows.filter(r => isRowInCellY(r, yBot, yTop));
        if (rowsInCell.length === 0) continue;

        const namaParts = [];
        const dinasParts = [];
        let nipDigits = '';
        rowsInCell.forEach(r => {
          if (r.cNama) {
            if (isNipText(r.cNama)) {
              const digits = r.cNama.replace(/\D/g, '');
              if (digits.length === 18) nipDigits = digits;
            } else {
              namaParts.push(r.cNama);
            }
          }
          if (r.cDinas) dinasParts.push(r.cDinas);
        });

        const nama = namaParts.join(' ').replace(/\s+/g, ' ').trim();
        const jabDinas = dinasParts.join(' ').replace(/\s+/g, ' ').trim();
        if (nama || jabDinas) {
          cells.push({ yTop, yBot, yMid: (yTop + yBot) / 2, nama, nip: nipDigits, jabDinas });
        }
      }

      if (cells.length === 0 || (validNoCount >= 3 && cells.length < Math.ceil(validNoCount * 0.6))) {
        return false;
      }

      const dinasCol = cols.find(c => c.role === 'dinas');
      const timCol = cols.find(c => c.role === 'tim');
      const dinasSpan = dinasCol ? resolveSpan(dinasCol) : null;
      const timSpan = timCol ? resolveSpan(timCol) : null;
      const dinasYs = dinasSpan ? collectHorizontalBoundsInSpan(tableHLines, dinasSpan.x1, dinasSpan.x2, minRowY, maxRowY) : [];
      const timYs = timSpan ? collectHorizontalBoundsInSpan(tableHLines, timSpan.x1, timSpan.x2, minRowY, maxRowY) : [];

      const findEnclosingSpan = (boundYs, yMid, fallbackTop, fallbackBot) => {
        if (!boundYs || boundYs.length < 2) return { top: fallbackTop, bot: fallbackBot };
        let topY = null;
        let botY = null;
        for (let b = 0; b < boundYs.length; b++) {
          if (boundYs[b] >= yMid - 0.5) topY = boundYs[b];
          if (boundYs[b] <= yMid + 0.5 && botY === null) botY = boundYs[b];
        }
        return {
          top: topY !== null ? topY : fallbackTop,
          bot: botY !== null ? botY : fallbackBot
        };
      };

      cells.forEach(cell => {
        let finalDinas = cell.jabDinas;
        if (!finalDinas && dinasYs.length >= 2) {
          const dBox = findEnclosingSpan(dinasYs, cell.yMid, cell.yTop, cell.yBot);
          finalDinas = pageTableRows
            .filter(r => r.cDinas && isRowInCellY(r, dBox.bot, dBox.top))
            .map(r => r.cDinas)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        }

        const tBox = findEnclosingSpan(timYs, cell.yMid, cell.yTop, cell.yBot);
        let roleTim = pageTableRows
          .filter(r => r.cTim && isRowInCellY(r, tBox.bot, tBox.top))
          .map(r => r.cTim)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (roleTim) lastJabatanTim = roleTim;
        else roleTim = lastJabatanTim;

        rawEntries.push({
          nama: cell.nama,
          nip: cell.nip,
          jabatan_dinas: finalDinas,
          jabatan_tim: roleTim || 'Anggota'
        });
      });

      return true;
    };

    const flushPageSmart = (pageTableRows, pageIdx, tableTopHintY) => {
      if (!pageTableRows || pageTableRows.length === 0) return;
      const gridLines = Array.isArray(pagesGrid) ? pagesGrid[pageIdx] : null;
      if (flushPageRowsWithGrid(pageTableRows, colLayout, gridLines, tableTopHintY)) {
        return;
      }
      flushPageRows(pageTableRows);
    };

    let stopped = false;
    for (let pIdx = 0; pIdx < pagesRows.length && !stopped; pIdx++) {
      const rows = pagesRows[pIdx] || [];
      const pageTableRows = [];
      const pageGrid = Array.isArray(pagesGrid) ? pagesGrid[pIdx] : null;
      let pageTableTopHintY = rows.length > 0 ? rows[0].y + 16 : Infinity;

      if (colLayout && pageGrid && rows.length > 0) {
        colLayout = calibrateColsWithVerticalLines(colLayout, pageGrid, rows[0].y + 20);
      }

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const low = row.text.toLowerCase();

        // Cek apakah baris ini adalah header tabel Lampiran (termasuk header 2 baris)
        // Gunakan batas kata utuh agar diktum "Ketiga : Menunjuk Pegawai yang namanya..." tidak terbaca sebagai header ("ket" + "nama")
        const isProseOrDiktumRow =
          /^(?:membaca|menimbang|mengingat|memperhatikan|menetapkan|pertama|kesatu|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|bahwa|salinan|tembusan)\b/i.test(low) ||
          /\b(?:menunjuk|mengangkat|menugaskan|mencabut|yang\s+namanya|tersebut\s+dalam|dipandang\s+cakap|sebagai\s+berikut|adalah\s+sebagai)\b/i.test(low) ||
          (low.length > 90 && !/^(?:no|nomor)\b/i.test(low));
        const isHeaderCandidate =
          !isProseOrDiktumRow && (
            (/\bnama\b/i.test(low) && /\b(?:jabatan|kedudukan|tim|peran|pangkat|gol\.?|golongan|ket\.?|keterangan|dinas|kedinasan|no\.?|nomor)\b/i.test(low)) ||
            (/^(?:no|nomor)\b/i.test(low) && /\bnama\b/i.test(low))
          );

        if (isHeaderCandidate) {
          const headerLevels = [clusterHeaderTokens(row.tokens)];
          let absorbedOffsets = 0;
          for (let offset = 1; offset <= 2 && (rIdx + offset) < rows.length; offset++) {
            const nextRow = rows[rIdx + offset];
            if ((row.y - nextRow.y) <= 38 && isHeaderContinuationRow(nextRow)) {
              headerLevels.push(clusterHeaderTokens(nextRow.tokens));
              absorbedOffsets = offset;
            } else {
              break;
            }
          }

          const dataStartIdx = rIdx + absorbedOffsets + 1;
          const dataSample = [];
          for (let s = dataStartIdx; s < Math.min(rows.length, dataStartIdx + 15); s++) {
            if (isStopRow(rows[s], rows, s, pageGrid, null)) break;
            dataSample.push(rows[s]);
          }

          const parsedLayout = buildBounds(headerLevels, dataSample);
          if (parsedLayout) {
            if (pageTableRows.length > 0) {
              flushPageSmart(pageTableRows, pIdx, pageTableTopHintY);
              pageTableRows.length = 0;
            }
            colLayout = calibrateColsWithVerticalLines(parsedLayout, pageGrid, row.y);
            pageTableTopHintY = rows[rIdx + absorbedOffsets].y - 2;
            rIdx += absorbedOffsets;
            continue;
          }
        }

        if (!colLayout) continue;

        // Lewati nomor baris kolom jika Word mencetak baris angka header "1  2  3  4" tepat di bawah header tabel
        if (pageTableRows.length === 0 && rawEntries.length === 0 && /^1\s+2(\s+3)?(\s+4)?(\s+5)?$/.test(row.text)) {
          continue;
        }

        // Hentikan bila masuk blok tanda tangan atau Lampiran II setelah tabel anggota sudah ditemukan
        if ((rawEntries.length > 0 || pageTableRows.length > 0) && isStopRow(row, rows, rIdx, pageGrid, pageTableRows)) {
          stopped = true;
          break;
        }

        // Abaikan nomor halaman footer tunggal di bawah halaman PDF
        if (/^(?:-\s*)?\d{1,2}(?:\s*-)?$/.test(low) && row.y < 70) {
          continue;
        }

        // Petakan frasa baris ini ke kolom berdasarkan titik tengah X
        const buckets = { no: [], nama: [], dinas: [], tim: [], extra: [] };
        const phrases = mergeKerningPhrases(row.tokens || []);
        for (let t = 0; t < phrases.length; t++) {
          const ph = phrases[t];
          const centerX = (ph.x + ph.endX) / 2;
          const colRole = assignTokenToCol(colLayout, centerX);
          buckets[colRole].push(ph);
        }

        const cNo = joinTokensSmart(buckets.no);
        const cNama = joinTokensSmart(buckets.nama);
        const cDinas = joinTokensSmart(buckets.dinas);
        const cTim = joinTokensSmart(buckets.tim);
        const cExtra = joinTokensSmart(buckets.extra);

        if (cNo || cNama || cDinas || cTim || cExtra) {
          pageTableRows.push({
            y: row.y,
            cNo,
            cNama,
            cDinas,
            cTim,
            cExtra,
            hasValidNo: /^\d{1,3}\.?$/.test(cNo)
          });
        }
      }

      flushPageSmart(pageTableRows, pIdx, pageTableTopHintY);
    }

    return rawEntries.map(r => autoMatchPegawaiRow({ ...r }, usersList));
  }

  /**
   * Fallback ekstraktor anggota dari teks diktum SK (misal SK penunjukan langsung tanpa tabel Lampiran).
   */
  function extractDiktumMembersFromText(fullPlainText, usersList) {
    const normPlain = String(fullPlainText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const uList = Array.isArray(usersList) ? usersList : [];

    const startM = normPlain.search(/(?:MEMUTUSKAN\b|Menetapkan\s*:|(?:Pertama|Kesatu|Kedua)\s*:)/i);
    let body = startM !== -1 ? normPlain.slice(startM) : normPlain;
    const stopM = body.search(/\n\s*(?:Ditetapkan\s+di|ASLI\s+Keputusan|Tembusan\s*:)/i);
    if (stopM !== -1) body = body.slice(0, stopM);
    if (!body || body.trim().length < 15) return [];

    const diktumBlocks = body
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .split(/(?=\b(?:Pertama|Kesatu|Kedua|Ketiga|Keempat|Kelima|Keenam|Ketujuh|Kedelapan)\s*:)/i)
      .map(c => c.trim())
      .filter(Boolean);

    const clauses = [];
    diktumBlocks.forEach((blk) => {
      const subParts = blk
        .split(/;(?!\s*(?:Nama|NIP|Pangkat|Golongan|Gol\.|Jabatan|Unit|Alamat|Nomor|No\.?\s*HP)\s*:)/i)
        .map(s => s.trim())
        .filter(Boolean);
      subParts.forEach((part) => {
        if (clauses.length > 0 && /\bsebagai\s+berikut\s*$/i.test(clauses[clauses.length - 1])) {
          clauses[clauses.length - 1] = clauses[clauses.length - 1] + '; ' + part;
        } else {
          clauses.push(part);
        }
      });
    });

    const isDirectiveClause = (cl) =>
      /(?:menunjuk|mengangkat|menetapkan|menugaskan|memerintahkan|mempercayakan|saudara|nip\.?\s*:?\s*\d|\bnama\s*:)/i.test(cl);

    const extractRoleFromClause = (cl) => {
      const mRole = cl.match(/\bsebagai\s+(?!berikut\b|tersebut\b|dimaksud\b|mana\b)([^.;:\n]+)/i);
      if (mRole && mRole[1]) {
        const cleanR = mRole[1]
          .replace(/\s+(?:terhitung\s+mulai|sejak\s+tanggal|dengan\s+ketentuan|sebagai\s+berikut).*$/i, '')
          .trim();
        if (cleanR) return formatCleanTitleCase(cleanR);
      }
      const mDirectRole = cl.match(/\b(?:Mengangkat|Menunjuk|Menugaskan|Menetapkan)\s+([^.;:\n]+?)(?=\s+(?:di\s+Lingkungan|pada\s+Pengadilan|Pengadilan\s+Agama)|\s*,?\s*sebagai\s+berikut\b|\s+\bNama\s*:)/i);
      if (mDirectRole && mDirectRole[1]) {
        const candRole = mDirectRole[1].replace(/[,\s]+$/, '').trim();
        if (candRole.length >= 3 && !/^(?:saudara|sdra\.?|sdri\.?|sdr\.?|bapak|ibu|pegawai|keputusan|ketua|sekretaris|yang\s+namanya)\b/i.test(candRole)) {
          return formatCleanTitleCase(candRole);
        }
      }
      return 'Petugas / Pengelola';
    };

    const results = [];
    const seenKeys = new Set();

    const pushMemberRow = (rowObj) => {
      autoMatchPegawaiRow(rowObj, uList);
      const dedupeKey = rowObj.nip
        ? ('nip:' + rowObj.nip)
        : ('raw:' + stripTitles(rowObj.source_nama || rowObj.nama));
      if (!dedupeKey || dedupeKey === 'raw:' || seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      results.push(rowObj);
    };

    const candidateClauses = clauses.filter(isDirectiveClause);
    const scanClauses = candidateClauses.length > 0 ? candidateClauses : clauses;

    scanClauses.forEach((clause) => {
      if (/^\s*(?:Pertama|Kesatu)?\s*:?\s*Mencabut\b/i.test(clause) && !/menunjuk|mengangkat|menugaskan/i.test(clause)) {
        return;
      }

      const roleLabel = extractRoleFromClause(clause);
      const clauseNoTitles = ' ' + stripTitles(clause) + ' ';
      let matchedInClause = 0;

      const nipMatches = clause.match(/\b(?:19|20)\d{6}\s*\d{6}\s*\d\s*\d{3}\b/g) || [];
      nipMatches.forEach((rawNip) => {
        const nip18 = rawNip.replace(/\s+/g, '');
        if (!/^\d{18}$/.test(nip18)) return;
        const u = uList.find(x => String(x.nip || '').trim() === nip18);
        if (u) {
          pushMemberRow({ nama: u.nama, nip: u.nip, jabatan_dinas: u.jabatan || '', jabatan_tim: roleLabel });
          matchedInClause++;
        }
      });

      if (uList.length > 0) {
        uList.forEach((u) => {
          const core = stripTitles(u.nama);
          if (!core) return;
          if (String(u.role || '').toLowerCase() === 'admin' && (core === 'admin' || core === 'administrator')) return;
          const wordCount = core.split(' ').filter(Boolean).length;
          if (wordCount === 1 && core.length < 5) return;
          if (wordCount >= 1 && clauseNoTitles.includes(' ' + core + ' ')) {
            pushMemberRow({ nama: u.nama, nip: u.nip, jabatan_dinas: u.jabatan || '', jabatan_tim: roleLabel });
            matchedInClause++;
          }
        });
      }

      if (matchedInClause === 0) {
        const namaRx = /\bNama\s*:\s*([A-Z][A-Za-z'.,\s-]{2,80}?)(?=\s+(?:NIP\b|N\.I\.P\b|Pangkat\b|Golongan\b|Gol\.?|Jabatan\b|Unit\b|Alamat\b|Nomor\b|No\.?\s*HP\b|Tempat\b|Tgl\b|Tanggal\b)|[;\n]|$)/gi;
        const namaMatches = [];
        let nmMatch;
        while ((nmMatch = namaRx.exec(clause)) !== null) {
          namaMatches.push(nmMatch);
        }
        namaMatches.forEach((m, idx) => {
          const extractedName = (m[1] || '').replace(/[,\s]+$/, '').trim();
          if (!extractedName || extractedName.length < 3 || /^(?:yang\s+namanya|keputusan|ketua|pengadilan)/i.test(extractedName)) return;
          const sliceStart = m.index + m[0].length;
          const sliceEnd = (idx + 1 < namaMatches.length) ? namaMatches[idx + 1].index : clause.length;
          const tailSlice = clause.slice(sliceStart, sliceEnd);
          const mNip = tailSlice.match(/\b((?:19|20)\d{6}\s*\d{6}\s*\d\s*\d{3})\b/);
          const extractedNip = mNip ? mNip[1].replace(/\s+/g, '') : '';
          const mJab = tailSlice.match(/\bJabatan\s*:\s*([^;\n]+?)(?=\s+(?:Alamat\b|Nomor\b|No\.?\s*HP\b|Unit\b|Nama\b|Ketiga\b|Keempat\b)|[;\n]|$)/i);
          const extractedJab = mJab ? mJab[1].replace(/[,\s]+$/, '').trim() : '';
          pushMemberRow({ nama: extractedName, nip: extractedNip, jabatan_dinas: extractedJab, jabatan_tim: roleLabel });
          matchedInClause++;
        });
      }

      if (matchedInClause === 0) {
        const mName = clause.match(/(?:Menunjuk|Mengangkat|Menugaskan)\s+(?:saudara|sdra\.?|sdri\.?|sdr\.?|bapak|ibu|pegawai)?\s+([A-Z][A-Za-z'.,\s-]{3,80}?)(?=\s+(?:NIP\b|Pangkat\b|Gol\.?|Jabatan\b|Unit\b|pada\s+Pengadilan|sebagai\b)|[;\n]|$)/i);
        if (mName && mName[1]) {
          const extractedName = mName[1].replace(/[,\s]+$/, '').trim();
          if (extractedName && extractedName.length >= 4 && !/^(?:yang\s+namanya|keputusan|ketua|pengadilan)/i.test(extractedName)) {
            pushMemberRow({ nama: extractedName, nip: '', jabatan_dinas: '', jabatan_tim: roleLabel });
          }
        }
      }
    });

    return results;
  }

  function configurePdfJsWorker() {
    if (typeof global.pdfjsLib !== 'undefined' && global.pdfjsLib.GlobalWorkerOptions) {
      if (!global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
      }
    }
  }

  /**
   * Ekstraksi penuh file PDF (Save As PDF dari MS Word) via PDF.js.
   */
  async function parsePdfFile(arrayBuffer, fileName, usersList) {
    if (typeof global.pdfjsLib === 'undefined' && typeof global.ensureVendorLibs === 'function') {
      await global.ensureVendorLibs(['pdfjs']);
    }
    if (typeof global.pdfjsLib === 'undefined') {
      throw new Error('Pustaka pembaca PDF (pdf.js) belum dimuat.');
    }
    configurePdfJsWorker();

    const sigInfo = detectEmbeddedPdfSignature(arrayBuffer);
    const bytesCopy = new Uint8Array(arrayBuffer).slice(0);
    const loadingTask = global.pdfjsLib.getDocument({ data: bytesCopy, isEvalSupported: false });
    const pdfDoc = await loadingTask.promise;

    const pagesRows = [];
    const pagesGrid = [];
    const pageTexts = [];
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      let gridLines = { hLines: [], vLines: [] };
      if (typeof page.getOperatorList === 'function') {
        try {
          const opList = await page.getOperatorList();
          gridLines = extractPdfPageGridLines(opList);
        } catch (eOp) {
          gridLines = { hLines: [], vLines: [] };
        }
      }
      const rows = groupPdfTextItemsToRows(tc.items || []);
      pagesRows.push(rows);
      pagesGrid.push(gridLines);
      pageTexts.push(rows.map(r => r.text).join('\n'));
    }

    const fullText = pageTexts.join('\n');
    const cleanTextLen = fullText.replace(/\s+/g, '').length;
    const hasReadableText = cleanTextLen >= 40;

    const meta = extractCoreSkMetadata(fullText, fileName);
    let members = hasReadableText ? extractLampiranMembersFromPdfPages(pagesRows, usersList, pagesGrid) : [];
    if (hasReadableText && members.length === 0) {
      members = extractDiktumMembersFromText(fullText, usersList);
    }

    return {
      sourceType: 'pdf',
      numPages: pdfDoc.numPages,
      hasReadableText,
      sigInfo,
      pejabat_pembuat: meta.pejabat_pembuat,
      no_sk: meta.no_sk,
      judul_sk: meta.judul_sk,
      tgl_sk: meta.tgl_sk,
      members
    };
  }

  /**
   * Ekstraksi penuh file Word (.docx atau .doc) via Mammoth.js / OLE binary stream.
   */
  async function parseWordFile(arrayBuffer, fileName, usersList) {
    const uint8 = new Uint8Array(arrayBuffer);
    const isDocxZip = uint8.length >= 2 && uint8[0] === 0x50 && uint8[1] === 0x4B;
    const isDocOle = uint8.length >= 4 && uint8[0] === 0xD0 && uint8[1] === 0xCF && uint8[2] === 0x11 && uint8[3] === 0xE0;

    let rawText = '';
    let htmlText = '';
    if (isDocxZip) {
      if (typeof global.mammoth === 'undefined') {
        throw new Error('Pustaka pembaca Word (Mammoth.js) belum termuat.');
      }
      const [txtRes, htmlRes] = await Promise.all([
        global.mammoth.extractRawText({ arrayBuffer }),
        global.mammoth.convertToHtml({ arrayBuffer })
      ]);
      rawText = txtRes.value || '';
      htmlText = htmlRes.value || '';
    } else if (isDocOle) {
      rawText = extractLegacyDocStream(arrayBuffer);
    } else {
      throw new Error('Format berkas Word tidak dikenali (pastikan .docx atau .doc yang valid).');
    }

    const meta = extractCoreSkMetadata(rawText, fileName);
    let members = [];

    const parsedTable = htmlText ? parseHtmlTablesForLampiran(htmlText, usersList) : null;
    if (parsedTable && Array.isArray(parsedTable.rows)) {
      members = parsedTable.rows;
    } else if (rawText.includes('\x07')) {
      const lampBellIdx = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').search(/(?:^|\n)\s*Lampiran\s+(?:I|1)\b/i);
      const lampBell = lampBellIdx !== -1 ? rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(lampBellIdx) : rawText;
      const tableStartIdx = lampBell.search(/No\x07/i);
      if (tableStartIdx !== -1) {
        const rawRows = lampBell.slice(tableStartIdx).split(/\x07\x07/);
        let lastRole = 'Anggota';
        rawRows.forEach((rStr, idx) => {
          if (idx === 0 || !rStr.includes('\x07')) return;
          const cells = rStr.split('\x07').map(c => c.trim());
          if (cells.length >= 3) {
            const isNumCol = /^\d+$/.test(cells[0]);
            const nama = isNumCol ? (cells[1] || '') : (cells[0] || '');
            const jabDinas = isNumCol ? (cells[2] || '') : (cells[1] || '');
            let jabTim = isNumCol ? (cells[3] || '') : (cells[2] || '');
            if (jabTim) lastRole = jabTim;
            else jabTim = lastRole;
            if (nama || jabDinas) {
              const rObj = { nama, nip: '', jabatan_dinas: jabDinas, jabatan_tim: jabTim || 'Anggota' };
              autoMatchPegawaiRow(rObj, usersList);
              members.push(rObj);
            }
          }
        });
      }
    }
    if (members.length === 0 && rawText.trim().length >= 20) {
      members = extractDiktumMembersFromText(rawText, usersList);
    }

    return {
      sourceType: isDocxZip ? 'docx' : 'doc',
      hasReadableText: rawText.trim().length >= 20,
      rawText,
      htmlText,
      pejabat_pembuat: meta.pejabat_pembuat,
      no_sk: meta.no_sk,
      judul_sk: meta.judul_sk,
      tgl_sk: meta.tgl_sk,
      members
    };
  }

  /**
   * Mengonversi hasil anggota parser menjadi pasangan daftar member valid (siap simpan) + item belum cocok (untuk cek Admin).
   */
  function splitMatchedMembersForForm(parsedRows) {
    const matched = [];
    const unmatched = [];
    const seenNip = new Set();

    (parsedRows || []).forEach((r, idx) => {
      const peran = String(r.jabatan_tim || r.peran || 'Anggota').trim() || 'Anggota';
      const cleanNip = String(r.nip || '').trim();
      if (cleanNip && r.match_status === 'matched') {
        if (!seenNip.has(cleanNip)) {
          seenNip.add(cleanNip);
          matched.push({
            nip: cleanNip,
            peran,
            _matchLabel: r.match_label || 'Cocok NIP',
            _sourceNama: r.source_nama || r.nama || ''
          });
        }
      } else {
        unmatched.push({
          uid: 'unm_' + Date.now() + '_' + idx,
          source_nama: r.source_nama || r.nama || '(Tanpa Nama)',
          source_jabatan: r.source_jabatan_dinas || r.jabatan_dinas || '-',
          peran,
          selectedNip: ''
        });
      }
    });

    return { matched, unmatched };
  }

  // =========================================================================
  // EKSTRAKTOR KHUSUS DOKUMEN SOP (Standar AP / PermenPAN-RB)
  // =========================================================================

  const SOP_NOISE_ACTORS = /^(no|nomor|kegiatan|uraian|aktivitas|mutu\s*baku|kelengkapan|waktu|output|ket|keterangan|pelaksana|pihak\s*terkait|disahkan\s*oleh|dasar\s*hukum|kualifikasi|keterkaitan|peralatan|peringatan|pencatatan|-|\d+)$/i;

  function normalizeJabatanText(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/\bkasubbag\b/g, 'kepala sub bagian')
      .replace(/\bpanmud\b/g, 'panitera muda')
      .replace(/\bptip\b/g, 'perencanaan ti dan pelaporan')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Mencocokkan label pelaksana SOP (Nama, NIP, Jabatan tunggal, atau Kelompok Grup).
   */
  function matchSopActor(actorLabel, roleDesc, usersList) {
    const label = String(actorLabel || '').replace(/\s+/g, ' ').trim();
    const roleText = String(roleDesc || '').replace(/\s+/g, ' ').trim();
    const low = label.toLowerCase();
    const uList = Array.isArray(usersList) ? usersList : [];

    // 1. Cek Kelompok / Tag Grup TRANSKEP
    let groupTag = '';
    if (/(?:semua|seluruh)\s+(?:pegawai|aparatur)/i.test(low)) {
      groupTag = '[TAG:SEMUA_PEGAWAI]';
    } else if (/^(?:kelompok\s+)?hakim\b/i.test(low) && !/hakim\s+pengawas/i.test(low)) {
      groupTag = '[TAG:HAKIM]';
    } else if (/^(?:kelompok|bagian)?\s*kepaniteraan\b/i.test(low)) {
      groupTag = '[TAG:KEPANITERAAN]';
    } else if (/^(?:kelompok|bagian)?\s*kesekretariatan\b/i.test(low)) {
      groupTag = '[TAG:KESEKRETARIATAN]';
    }

    if (groupTag) {
      return {
        nip: groupTag,
        nama: label,
        jabatan_dinas: 'Kelompok Jabatan',
        jabatan_tim: roleText || 'Sesuai Tupoksi',
        source_nama: label,
        source_jabatan_dinas: 'Kelompok Jabatan',
        match_status: 'matched',
        match_label: 'Grup Cocok'
      };
    }

    // 2. Cek kecocokan Nama / NIP pegawai
    const rowObj = {
      nama: label,
      nip: '',
      jabatan_dinas: label,
      jabatan_tim: roleText || label || 'Pelaksana'
    };
    autoMatchPegawaiRow(rowObj, uList);
    if (rowObj.match_status === 'matched') {
      return rowObj;
    }

    // 3. Cek kecocokan Jabatan Struktural/Fungsional tunggal di usersList
    const normActor = normalizeJabatanText(label);
    if (normActor.length >= 4 && uList.length > 0) {
      const nonAdminUsers = uList.filter(u => String(u.role || '').toLowerCase() !== 'admin');
      const exactJabMatches = nonAdminUsers.filter(u => normalizeJabatanText(u.jabatan) === normActor);
      const uniqueMatches = exactJabMatches.length > 0
        ? exactJabMatches
        : nonAdminUsers.filter(u => {
            const uj = normalizeJabatanText(u.jabatan);
            return uj && (uj === normActor || (normActor.length >= 8 && uj.includes(normActor)));
          });

      if (uniqueMatches.length === 1) {
        const u = uniqueMatches[0];
        return {
          nip: u.nip,
          nama: u.nama,
          jabatan_dinas: u.jabatan || label,
          jabatan_tim: roleText || label || 'Pelaksana',
          source_nama: label,
          source_jabatan_dinas: u.jabatan || label,
          match_status: 'matched',
          match_label: 'Jabatan Cocok'
        };
      }
    }

    return rowObj;
  }

  /**
   * Mengekstrak metadata utama dokumen SOP: Judul, Nomor SOP, Tanggal Pembuatan, Tanggal Revisi, Tanggal Efektif.
   */
  function extractCoreSopMetadata(fullPlainText, fileName) {
    const normPlain = String(fullPlainText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\x07+/g, '\t');

    const cleanVal = (raw) => String(raw || '')
      .replace(/^[:\t\s]+/, '')
      .split(/\t/)[0]
      .replace(/\s+/g, ' ')
      .trim();

    let nomorSop = '';
    const mNomor = normPlain.match(/(?:NOMOR\s+SOP|NO\.?\s*SOP)\s*[:\t]*([^\n\r]+)/i);
    if (mNomor && mNomor[1]) {
      const cand = cleanVal(mNomor[1])
        .replace(/\s+(?:TANGGAL\s+PEMBUATAN|TANGGAL\s+REVISI|TANGGAL\s+EFEKTIF).*$/i, '')
        .replace(/\b(19|20)\s+(\d{2})\b/g, '$1$2')
        .replace(/\s*\/\s*/g, '/')
        .replace(/\s*-\s*/g, '-')
        .trim();
      if (cand && cand !== '-' && !/^\.{3,}$/.test(cand)) {
        nomorSop = cand;
      }
    }
    if (!nomorSop) {
      const mCode = normPlain.match(/\b(SOP\/[A-Z0-9._\/-]+)\b/i);
      if (mCode) nomorSop = mCode[1].trim();
    }

    const extractSopDateField = (labelRx) => {
      const idx = normPlain.search(labelRx);
      if (idx === -1) return '';
      const mHead = normPlain.slice(idx).match(labelRx);
      const after = normPlain.slice(idx + (mHead ? mHead[0].length : 0), idx + 120)
        .split(/(?:TANGGAL\s+PEMBUATAN|TANGGAL\s+REVISI|TANGGAL\s+EFEKTIF|DISAHKAN\s+OLEH|NOMOR\s+SOP)/i)[0] || '';
      const single = after.replace(/^[:\t\s]+/, '').split(/\t/)[0].replace(/[\r\n]+/g, ' ').trim();
      if (!single || /^-$/.test(single)) return '';
      return parseIndoDateToIso(single);
    };

    const tanggalPembuatan = extractSopDateField(/TANGGAL\s+PEMBUATAN\s*[:\t]*/i);
    const tanggalRevisi = extractSopDateField(/TANGGAL\s+REVISI\s*[:\t]*/i);
    const tanggalEfektif = extractSopDateField(/TANGGAL\s+EFEKTIF\s*[:\t]*/i);

    let judulSop = '';
    const mNama = normPlain.match(/(?:NAMA\s+SOP|JUDUL\s+(?:DOKUMEN\s+)?SOP)\s*[:\t]*\n?([^\n\r]+(?:\n(?!(?:DASAR|KUALIFIKASI|KETERKAITAN|PERALATAN|PERINGATAN|PENCATATAN|NOMOR|TANGGAL|DISAHKAN)\b)[^\n\r]+)?)/i);
    if (mNama && mNama[1]) {
      const candJudul = mNama[1]
        .replace(/^[:\t\s]+/, '')
        .split(/\n+/)
        .map(s => cleanVal(s))
        .filter(s => s && !/^(?:NOMOR\s+SOP|TANGGAL\s+)/i.test(s))
        .join(' ')
        .replace(/\.(pdf|docx?)$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (candJudul && candJudul !== '-' && candJudul.length >= 4) {
        const withPrefix = /^sop\b/i.test(candJudul) ? candJudul : ('SOP ' + candJudul);
        judulSop = formatCleanSkTitle(withPrefix);
      }
    }
    if (!judulSop) {
      const mLineSop = normPlain.match(/(?:^|\n)\s*((?:SOP|STANDAR\s+OPERASIONAL\s+PROSEDUR)\s+[A-Z0-9][^\n\r]{4,120})/i);
      if (mLineSop && mLineSop[1] && !/^(?:NOMOR\s+SOP)/i.test(mLineSop[1].trim())) {
        judulSop = formatCleanSkTitle(mLineSop[1]);
      } else if (fileName) {
        judulSop = formatCleanSkTitle(String(fileName).replace(/[_]+/g, ' '));
      }
    }

    return {
      judul_sop: judulSop,
      nomor_sop: nomorSop,
      tanggal_pembuatan: tanggalPembuatan,
      tanggal_revisi: tanggalRevisi,
      tanggal_efektif: tanggalEfektif
    };
  }

  /**
   * Mengekstrak daftar pelaksana dari HTML Word SOP (tabel flowchart PermenPAN atau tabel daftar pelaksana).
   */
  function extractSopPelaksanaFromHtml(htmlText, usersList) {
    if (!htmlText || typeof DOMParser === 'undefined') return [];
    const foundLabels = [];
    const seen = new Set();
    const pushActor = (txt, role) => {
      const clean = String(txt || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length < 3 || SOP_NOISE_ACTORS.test(clean)) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      foundLabels.push({ label: clean, role: role || 'Pelaksana' });
    };

    try {
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const tables = Array.from(doc.querySelectorAll('table'));
      for (const tbl of tables) {
        const trs = Array.from(tbl.querySelectorAll('tr'));
        if (trs.length < 2) continue;

        // Pola A: Tabel Flowchart SOP (baris 0 memuat sel "Pelaksana", baris 1 berisi subkolom Jabatan/Pelaksana)
        for (let r = 0; r < Math.min(3, trs.length - 1); r++) {
          const cellsTop = Array.from(trs[r].querySelectorAll('th, td'));
          const pelIdx = cellsTop.findIndex(c => /pelaksana/i.test((c.textContent || '').trim()));
          if (pelIdx !== -1) {
            const pelCell = cellsTop[pelIdx];
            const colspan = Math.max(1, parseInt(pelCell.getAttribute('colspan') || '1', 10));
            let colOffset = 0;
            for (let k = 0; k < pelIdx; k++) {
              colOffset += Math.max(1, parseInt(cellsTop[k].getAttribute('colspan') || '1', 10));
            }
            // Hitung jumlah kolom sebelum Pelaksana di baris berikutnya (karena sel No/Kegiatan sering rowspan=2)
            const subCells = Array.from(trs[r + 1].querySelectorAll('th, td'));
            if (colspan > 1 && subCells.length >= colspan) {
              for (let s = 0; s < colspan && s < subCells.length; s++) {
                const subTxt = (subCells[s].textContent || '').replace(/\s+/g, ' ').trim();
                pushActor(subTxt, subTxt);
              }
            } else {
              // Bila tidak ada colspan eksplisit, ambil sel antara kolom Kegiatan s.d. Kelengkapan/Mutu Baku
              subCells.forEach((sc, sIdx) => {
                const subTxt = (sc.textContent || '').replace(/\s+/g, ' ').trim();
                if (!SOP_NOISE_ACTORS.test(subTxt) && sIdx >= Math.max(0, pelIdx - colOffset)) {
                  pushActor(subTxt, subTxt);
                }
              });
            }
          }
        }
      }

      // Pola B: Jika belum ketemu di header flowchart, cek tabel Nama/Jabatan/Pelaksana vertikal (memakai helper Lampiran)
      if (foundLabels.length === 0) {
        const tblVert = parseHtmlTablesForLampiran(htmlText, usersList);
        if (tblVert && Array.isArray(tblVert.rows) && tblVert.rows.length > 0) {
          return tblVert.rows;
        }
      }
    } catch (e) {
      console.warn('[SkDocParser] SOP HTML Pelaksana parse warning:', e);
    }

    return foundLabels.map(it => matchSopActor(it.label, it.role, usersList));
  }

  /**
   * Mengekstrak daftar pelaksana SOP dari baris koordinat X/Y halaman PDF (Save As PDF).
   */
  function extractSopPelaksanaFromPdfPages(pagesRows, fullPlainText, usersList) {
    const foundLabels = [];
    const seen = new Set();
    const pushActor = (txt, role) => {
      const clean = String(txt || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length < 3 || SOP_NOISE_ACTORS.test(clean)) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      foundLabels.push({ label: clean, role: role || 'Pelaksana' });
    };

    // 1. Cari header flowchart PDF ("Pelaksana" pada baris header, lalu sub-header jabatan tepat di bawahnya)
    for (let pIdx = 0; pIdx < (pagesRows || []).length; pIdx++) {
      const rows = pagesRows[pIdx] || [];
      for (let rIdx = 0; rIdx < rows.length - 1; rIdx++) {
        const row = rows[rIdx];
        const low = row.text.toLowerCase();
        if (low.includes('pelaksana') && (low.includes('kegiatan') || low.includes('no') || low.includes('mutu'))) {
          const kegTok = row.tokens.find(t => /kegiatan|aktivitas|uraian/i.test(t.text));
          const pelTok = row.tokens.find(t => /pelaksana/i.test(t.text));
          const mutuTok = row.tokens.find(t => /mutu|kelengkapan|waktu|output|ket/i.test(t.text));

          const minX = kegTok ? (kegTok.endX + 10) : (pelTok ? pelTok.x - 90 : 120);
          const maxX = mutuTok ? (mutuTok.x - 8) : Infinity;

          // Periksa hingga 2 baris tepat di bawah baris header "Pelaksana"
          for (let subOffset = 1; subOffset <= 2 && (rIdx + subOffset) < rows.length; subOffset++) {
            const subRow = rows[rIdx + subOffset];
            const subLow = subRow.text.toLowerCase();
            if (/^1\b/.test(subLow) && subRow.tokens.length <= 2) break;
            const candidateTokens = subRow.tokens.filter(tk => tk.x >= minX && tk.x < maxX);
            if (candidateTokens.length > 0 && candidateTokens.some(tk => !SOP_NOISE_ACTORS.test(tk.text))) {
              // Gabungkan token sangat dekat (jarak <= 10pt) dalam 1 kotak kolom pelaksana yang sama
              const colChips = [];
              candidateTokens.forEach(tk => {
                const prev = colChips[colChips.length - 1];
                if (prev && (tk.x - prev.endX) <= 10) {
                  prev.text += ' ' + tk.text;
                  prev.endX = Math.max(prev.endX, tk.endX);
                } else {
                  colChips.push({ x: tk.x, endX: tk.endX, text: tk.text });
                }
              });
              colChips.forEach(ch => pushActor(ch.text, ch.text));
              break;
            }
          }
          if (foundLabels.length > 0) break;
        }
      }
      if (foundLabels.length > 0) break;
    }

    // 2. Fallback: cek apakah SOP memakai format tabel vertikal Nama/Jabatan
    if (foundLabels.length === 0) {
      const vertRows = extractLampiranMembersFromPdfPages(pagesRows, usersList);
      if (vertRows && vertRows.length > 0) {
        return vertRows;
      }
    }

    // 3. Fallback: cek daftar teks "Pelaksana : A, B, C" atau "Pihak Terkait : A, B"
    if (foundLabels.length === 0 && fullPlainText) {
      const mList = String(fullPlainText).match(/(?:Pelaksana|Pihak\s+Terkait)\s*[:\t]+([^\n\r]+)/i);
      if (mList && mList[1]) {
        mList[1].split(/[,;•]+/).forEach(part => pushActor(part, part));
      }
    }

    return foundLabels.map(it => matchSopActor(it.label, it.role, usersList));
  }

  /**
   * Ekstraksi penuh file PDF SOP (Save As PDF dari MS Word) via PDF.js.
   */
  async function parseSopPdfFile(arrayBuffer, fileName, usersList) {
    if (typeof global.pdfjsLib === 'undefined' && typeof global.ensureVendorLibs === 'function') {
      await global.ensureVendorLibs(['pdfjs']);
    }
    if (typeof global.pdfjsLib === 'undefined') {
      throw new Error('Pustaka pembaca PDF (pdf.js) belum dimuat.');
    }
    configurePdfJsWorker();

    const sigInfo = detectEmbeddedPdfSignature(arrayBuffer);
    const bytesCopy = new Uint8Array(arrayBuffer).slice(0);
    const loadingTask = global.pdfjsLib.getDocument({ data: bytesCopy, isEvalSupported: false });
    const pdfDoc = await loadingTask.promise;

    const pagesRows = [];
    const pageTexts = [];
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      const rows = groupPdfTextItemsToRows(tc.items || []);
      pagesRows.push(rows);
      pageTexts.push(rows.map(r => r.text).join('\n'));
    }

    const fullText = pageTexts.join('\n');
    const hasReadableText = fullText.replace(/\s+/g, '').length >= 40;
    const meta = extractCoreSopMetadata(fullText, fileName);
    const members = hasReadableText ? extractSopPelaksanaFromPdfPages(pagesRows, fullText, usersList) : [];

    return {
      sourceType: 'pdf',
      numPages: pdfDoc.numPages,
      hasReadableText,
      sigInfo,
      ...meta,
      members
    };
  }

  /**
   * Ekstraksi penuh file Word SOP (.docx / .doc) via Mammoth.js / OLE binary stream.
   */
  async function parseSopWordFile(arrayBuffer, fileName, usersList) {
    const uint8 = new Uint8Array(arrayBuffer);
    const isDocxZip = uint8.length >= 2 && uint8[0] === 0x50 && uint8[1] === 0x4B;
    const isDocOle = uint8.length >= 4 && uint8[0] === 0xD0 && uint8[1] === 0xCF && uint8[2] === 0x11 && uint8[3] === 0xE0;

    let rawText = '';
    let htmlText = '';
    if (isDocxZip) {
      if (typeof global.mammoth === 'undefined') {
        throw new Error('Pustaka pembaca Word (Mammoth.js) belum termuat.');
      }
      const [txtRes, htmlRes] = await Promise.all([
        global.mammoth.extractRawText({ arrayBuffer }),
        global.mammoth.convertToHtml({ arrayBuffer })
      ]);
      rawText = txtRes.value || '';
      htmlText = htmlRes.value || '';
    } else if (isDocOle) {
      rawText = extractLegacyDocStream(arrayBuffer);
    } else {
      throw new Error('Format berkas Word tidak dikenali (pastikan .docx atau .doc yang valid).');
    }

    const meta = extractCoreSopMetadata(rawText, fileName);
    let members = htmlText ? extractSopPelaksanaFromHtml(htmlText, usersList) : [];
    if (members.length === 0) {
      const mList = rawText.match(/(?:Pelaksana|Pihak\s+Terkait)\s*[:\t]+([^\n\r]+)/i);
      if (mList && mList[1]) {
        members = mList[1].split(/[,;•]+/)
          .map(p => p.trim())
          .filter(p => p.length >= 3 && !SOP_NOISE_ACTORS.test(p))
          .map(p => matchSopActor(p, p, usersList));
      }
    }

    return {
      sourceType: isDocxZip ? 'docx' : 'doc',
      hasReadableText: rawText.trim().length >= 20,
      rawText,
      htmlText,
      ...meta,
      members
    };
  }

  const SkDocParser = {
    parseIndoDateToIso,
    extractLegacyDocStream,
    autoMatchPegawaiRow,
    mapLampiranColumnIndices,
    parseHtmlTablesForLampiran,
    formatCleanSkTitle,
    extractDiktumMembersFromText,
    extractCoreSkMetadata,
    detectEmbeddedPdfSignature,
    groupPdfTextItemsToRows,
    extractPdfPageGridLines,
    extractLampiranMembersFromPdfPages,
    configurePdfJsWorker,
    parsePdfFile,
    parseWordFile,
    splitMatchedMembersForForm,
    matchSopActor,
    extractCoreSopMetadata,
    extractSopPelaksanaFromHtml,
    extractSopPelaksanaFromPdfPages,
    parseSopPdfFile,
    parseSopWordFile
  };

  global.SkDocParser = SkDocParser;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SkDocParser;
  }
})(typeof window !== 'undefined' ? window : global);
