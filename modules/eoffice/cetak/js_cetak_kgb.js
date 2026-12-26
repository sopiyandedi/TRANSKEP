// ==========================================
// FILE: js_cetak_kgb.js (Modular Print Engine KGB)
// DESKRIPSI: Mesin Render & Cetak Instan (0ms) Formulir SK KGB PA Indramayu
// STANDAR: 1 Orang = 1 Dokumen Presisi Legal (21,6 cm x 35,6 cm)
// MARGIN RESMI: Atas 0.9 cm | Bawah 1.0 cm | Kiri 2.0 cm | Kanan 1.6 cm
// ==========================================

(function (global) {
  'use strict';

  // ==========================================
  // KONFIGURASI CSS & TATA LETAK CETAK KGB LEGAL
  // ==========================================
  var KGB_PRINT_CONFIG = {
    fontFamily: "'Bookman Old Style', 'Times New Roman', serif",
    fontSize: "12pt",
    lineHeight: "1.4",
    paperSize: "Legal (21,6 cm x 35,6 cm)",
    pageSizeCss: "216mm 356mm",
    pageMargin: "0mm",
    wrapperPadding: "9mm 16mm 10mm 20mm", // Atas: 0.9cm (9mm), Kanan: 1.6cm (16mm), Bawah: 1.0cm (10mm), Kiri: 2.0cm (20mm)
    marginTop: "9mm",
    marginBottom: "10mm",
    marginLeft: "20mm",
    marginRight: "16mm",
    jarakTtd: "64px",
    kopBorderBottom: "2px solid #000000"
  };

  /**
   * Helper: Menghapus seluruh gelar akademik & keagamaan untuk nama Ketua (Item 7)
   */
  function stripGelarKgb(nama) {
    if (!nama) return '';
    var s = String(nama).trim();
    if (!s || s === '-') return '-';
    // Hapus gelar depan: H., Hj., Drs., Dra., Dr., K.H., Prof., Ir., dll
    s = s.replace(/^(?:(?:H\.|Hj\.|Drs\.|Dra\.|Dr\.|K\.H\.|Prof\.|Ir\.|H|Hj|Drs|Dra|Dr|Prof|Ir)\s+)+/gi, '');
    // Hapus gelar belakang berulang setelah koma: , S.Ag., S.H., M.H., dll
    while (/,\s*[^,]+$/.test(s)) {
      var m = s.match(/,\s*([^,]+)$/);
      if (m) {
        var cand = m[1].trim();
        if (/^[A-Za-z.\s]+$/.test(cand) && cand.length < 25) {
          s = s.substring(0, s.lastIndexOf(',')).trim();
        } else {
          break;
        }
      } else {
        break;
      }
    }
    return s.trim();
  }

  /**
   * Helper: Menyingkat kata "Tingkat I" pada penulisan pangkat menjadi "Tk. I"
   */
  function abbreviatePangkatKgb(pangkatStr) {
    if (!pangkatStr) return '';
    return String(pangkatStr).replace(/\bTingkat\s+I\b(?!\w)/gi, 'Tk. I').trim();
  }

  /**
   * Helper: Menghapus golongan & ruang dari nama pangkat serta menyingkat "Tingkat I" -> "Tk. I"
   * (contoh: "Penata Tingkat I (III/d)" -> "Penata Tk. I")
   */
  function stripGolonganRuangKgb(pangkatStr) {
    if (!pangkatStr || pangkatStr === '-') return '-';
    var s = String(pangkatStr).trim();
    // Hapus format dalam kurung: (III/d), (IV/a), [III/d], dsb.
    s = s.replace(/\s*[\(\[\{]\s*(?:I{1,3}|IV|V)\s*\/\s*[a-eA-E]\s*[\)\]\}]/gi, '');
    // Hapus format tanpa kurung setelah koma, strip, atau slash: ", III/d", " - III/d", "/ III/d", " III/d"
    s = s.replace(/(?:[\s,\-\/]+)?\b(?:I{1,3}|IV|V)\s*\/\s*[a-eA-E]\b/gi, '');
    // Hapus sisa tanda baca di akhir string
    s = s.replace(/[\s,\-\/\(\[\{]+$/, '').trim();
    s = abbreviatePangkatKgb(s);
    return s || '-';
  }

  var BULAN_INDO_KGB = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  var BULAN_ROMAWI_KGB = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  /**
   * Mengekstrak tanggal lahir ISO (YYYY-MM-DD) dari 8 digit awal NIP PNS (YYYYMMDD)
   */
  function extractBirthIsoFromNipKgb(nip) {
    if (!nip) return '';
    var digits = String(nip).replace(/[^0-9]/g, '');
    if (digits.length < 8) return '';
    var nY = parseInt(digits.substring(0, 4), 10);
    var nM = parseInt(digits.substring(4, 6), 10);
    var nD = parseInt(digits.substring(6, 8), 10);
    if (nY < 1940 || nY > 2010 || nM < 1 || nM > 12 || nD < 1 || nD > 31) return '';
    var probe = new Date(nY, nM - 1, nD);
    if (probe.getFullYear() !== nY || probe.getMonth() !== (nM - 1) || probe.getDate() !== nD) {
      return '';
    }
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return nY + '-' + pad(nM) + '-' + pad(nD);
  }

  /**
   * Format tanggal lahir murni angka dengan strip: DD-MM-YYYY (contoh: "06-07-1975")
   * Prioritas utama mengekstrak 8 digit pertama NIP (YYYYMMDD -> DD-MM-YYYY) agar konsisten & bebas data usang
   */
  function formatTglAngkaKgb(val, nip) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var nipIso = extractBirthIsoFromNipKgb(nip);
    if (nipIso) {
      var nipParts = nipIso.split('-');
      return nipParts[2] + '-' + nipParts[1] + '-' + nipParts[0];
    }

    var str = val ? String(val).trim() : '';

    // Jika sudah format DD-MM-YYYY murni angka
    if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
      return str;
    }

    var d, m, y;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      var parts = str.split('T')[0].split('-');
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
        return pad(d) + '-' + pad(m) + '-' + y;
      }
    } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
      var sParts = str.split('/');
      d = parseInt(sParts[0], 10);
      m = parseInt(sParts[1], 10);
      y = parseInt(sParts[2], 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
        return pad(d) + '-' + pad(m) + '-' + y;
      }
    } else if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(str)) {
      var dParts = str.split('-');
      d = parseInt(dParts[0], 10);
      m = parseInt(dParts[1], 10);
      y = parseInt(dParts[2], 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
        return pad(d) + '-' + pad(m) + '-' + y;
      }
    } else if (str) {
      // Coba periksa jika ada format teks nama bulan (contoh "24 Desember 2026")
      var lower = str.toLowerCase();
      var foundMonth = -1;
      for (var bi = 0; bi < BULAN_INDO_KGB.length; bi++) {
        if (lower.indexOf(BULAN_INDO_KGB[bi].toLowerCase()) !== -1) {
          foundMonth = bi + 1;
          break;
        }
      }
      var numMatches = str.match(/\d+/g);
      if (foundMonth !== -1 && numMatches && numMatches.length >= 2) {
        var dayCand = parseInt(numMatches[0], 10);
        var yearCand = parseInt(numMatches[numMatches.length - 1], 10);
        if (dayCand >= 1 && dayCand <= 31 && yearCand >= 1940 && yearCand <= 2099) {
          return pad(dayCand) + '-' + pad(foundMonth) + '-' + yearCand;
        }
      }
      var parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        return pad(parsed.getDate()) + '-' + pad(parsed.getMonth() + 1) + '-' + parsed.getFullYear();
      }
    }

    return str || '-';
  }

  /**
   * Format tanggal YYYY-MM-DD atau DD/MM/YYYY ke Bahasa Indonesia (contoh: "1 Desember 2026")
   */
  function formatTglCetakKgb(val) {
    if (!val) return '-';
    var str = String(val).trim();
    if (!str) return '-';

    // Jika sudah mengandung huruf bulan (misal "1 Oktober 2026"), kembalikan langsung
    if (/[a-zA-Z]{3,}/.test(str) && !str.includes('T')) {
      return str;
    }

    var d, m, y;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      var parts = str.split('T')[0].split('-');
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10) - 1;
      d = parseInt(parts[2], 10);
    } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
      var sParts = str.split('/');
      d = parseInt(sParts[0], 10);
      m = parseInt(sParts[1], 10) - 1;
      y = parseInt(sParts[2], 10);
    } else {
      var parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        d = parsed.getDate();
        m = parsed.getMonth();
        y = parsed.getFullYear();
      } else {
        return str;
      }
    }

    if (isNaN(d) || isNaN(m) || isNaN(y) || m < 0 || m > 11) return str;
    return d + ' ' + BULAN_INDO_KGB[m] + ' ' + y;
  }

  /**
   * Format angka nominal rupiah menjadi ribuan titik tanpa "Rp" atau ",-" ganda
   */
  function formatNominalGajiKgb(val) {
    if (val === null || val === undefined) return '-';
    var raw = String(val).trim();
    if (!raw) return '-';
    var digits = raw.replace(/[^0-9]/g, '');
    if (!digits) return raw;
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /**
   * Ekstrak bulan Romawi & tahun dari string tanggal surat / objek Date
   */
  function extractBulanTahunDariTanggalKgb(tglStr) {
    var now = new Date();
    var romawi = BULAN_ROMAWI_KGB[now.getMonth()];
    var tahun = String(now.getFullYear());

    if (!tglStr) return { bulan: romawi, tahun: tahun };

    if (tglStr instanceof Date && !isNaN(tglStr.getTime())) {
      var m = tglStr.getMonth();
      return {
        bulan: BULAN_ROMAWI_KGB[m] || romawi,
        tahun: String(tglStr.getFullYear())
      };
    }
    if (typeof tglStr === 'object' && tglStr.toDate && typeof tglStr.toDate === 'function') {
      try {
        var dObj = tglStr.toDate();
        if (dObj instanceof Date && !isNaN(dObj.getTime())) {
          return {
            bulan: BULAN_ROMAWI_KGB[dObj.getMonth()] || romawi,
            tahun: String(dObj.getFullYear())
          };
        }
      } catch (e) {}
    }

    var s = String(tglStr).trim();

    var yMatch = s.match(/\b(20\d{2})\b/);
    if (yMatch) tahun = yMatch[1];

    // Cek nama bulan Indonesia
    var lower = s.toLowerCase();
    for (var i = 0; i < BULAN_INDO_KGB.length; i++) {
      if (lower.indexOf(BULAN_INDO_KGB[i].toLowerCase()) !== -1) {
        romawi = BULAN_ROMAWI_KGB[i];
        return { bulan: romawi, tahun: tahun };
      }
    }

    // Cek YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      var mIdx = parseInt(s.split('-')[1], 10) - 1;
      if (mIdx >= 0 && mIdx <= 11) romawi = BULAN_ROMAWI_KGB[mIdx];
    } else {
      var dt = new Date(s);
      if (!isNaN(dt.getTime())) {
        romawi = BULAN_ROMAWI_KGB[dt.getMonth()] || romawi;
        tahun = String(dt.getFullYear());
      }
    }
    return { bulan: romawi, tahun: tahun };
  }

  function sanitizeNoKgbPlaceholder(val) {
    var s = String(val || '').trim();
    return (s === '...' || s === '......' || s === '-') ? '' : s;
  }

  function hasCleanKgbNumber(rec) {
    if (!rec || typeof rec !== 'object') return false;
    if (sanitizeNoKgbPlaceholder(rec.nokgb)) return true;
    var full = String(rec.nomor_surat || '').trim();
    if (full && /^\d+[^/]*\//.test(full) && full.indexOf('...') === -1) return true;
    return false;
  }

  function findLiveKgbFromVm(kgbObj) {
    if (!kgbObj || !global.vmEoffice || !Array.isArray(global.vmEoffice.rawKgbList)) return null;
    var targetId = String(kgbObj.id_kgb || kgbObj.id || '').trim();
    var targetNip = String(kgbObj.nip || '').replace(/['"\s]/g, '').trim();
    var list = global.vmEoffice.rawKgbList;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !hasCleanKgbNumber(item)) continue;
      if (targetId && String(item.id_kgb || item.id || '').trim() === targetId) return item;
    }
    if (targetNip) {
      for (var j = 0; j < list.length; j++) {
        var row = list[j];
        if (!row || !hasCleanKgbNumber(row)) continue;
        if (String(row.nip || '').replace(/['"\s]/g, '').trim() === targetNip &&
            String(row.status || '').toLowerCase() !== 'selesai') {
          return row;
        }
      }
    }
    return null;
  }

  /**
   * Memecah komponen Nomor Surat KGB menjadi { nokgb, bulan, tahun, full }
   * Bulan Romawi dan tahun otomatis mengikuti tanggal surat / tanggal cetak
   */
  function resolveNomorSuratKgb(kgbData, tglSuratRef) {
    var rawDate = tglSuratRef || (kgbData && (kgbData.tanggal_surat || kgbData.tanggal)) || new Date();
    var bt = extractBulanTahunDariTanggalKgb(rawDate);
    var nokgb = sanitizeNoKgbPlaceholder(kgbData && kgbData.nokgb);
    var bulan = bt.bulan;
    var tahun = bt.tahun;
    var full = String((kgbData && kgbData.nomor_surat) || '').trim();

    if (full) {
      if (full.indexOf('/') !== -1) {
        var segs = full.split('/');
        var firstSeg = sanitizeNoKgbPlaceholder(segs[0]);
        if (!nokgb && firstSeg) {
          nokgb = firstSeg;
        }
      } else if (!nokgb && /^\d+[A-Za-z.]*$/.test(full)) {
        nokgb = full;
      }
    }

    if (!nokgb) nokgb = '......';
    var assembled = nokgb + '/KPA.W10-A2/KP2.1.2/' + bulan + '/' + tahun;

    var isCustomFull = Boolean(full && full.indexOf('/') !== -1 && full.indexOf('KPA.W10-A2') === -1 && full !== '...' && full !== '......');

    return {
      nokgb: nokgb,
      bulan: bulan,
      tahun: tahun,
      full: isCustomFull ? full : assembled
    };
  }

  /**
   * Memecah Masa Kerja Golongan (contoh: "12 Tahun 4 Bulan") menjadi { tahun, bulan }
   */
  function resolveMasaKerjaKgb(tahunExplicit, bulanExplicit, combinedStr) {
    var thn = (tahunExplicit !== undefined && tahunExplicit !== null && String(tahunExplicit).trim() !== '')
      ? String(tahunExplicit).trim()
      : '';
    var bln = (bulanExplicit !== undefined && bulanExplicit !== null && String(bulanExplicit).trim() !== '')
      ? String(bulanExplicit).trim()
      : '';

    if (thn !== '') {
      return { tahun: thn, bulan: bln !== '' ? bln : '0' };
    }

    var raw = String(combinedStr || '').trim();
    if (!raw) return { tahun: '0', bulan: '0' };

    var mThn = raw.match(/(\d+)\s*(?:tahun|thn|th)/i);
    var mBln = raw.match(/(\d+)\s*(?:bulan|bln|bl)/i);

    if (mThn || mBln) {
      return {
        tahun: mThn ? mThn[1] : '0',
        bulan: mBln ? mBln[1] : '0'
      };
    }

    var nums = raw.match(/\d+/g);
    if (nums && nums.length > 0) {
      return {
        tahun: nums[0],
        bulan: nums.length > 1 ? nums[1] : '0'
      };
    }

    return { tahun: raw, bulan: '0' };
  }

  /**
   * Fungsi Utama Cetak Form SK KGB (0ms Client-Side Print / Save as PDF)
   * @param {Object} kgbObj - Objek data KGB dari tabel E-Office atau Modal Form
   */
  function printSuratKgb(kgbObj) {
    if (!kgbObj || typeof kgbObj !== 'object') {
      if (typeof showNotify === 'function') showNotify('Gagal Cetak', 'Data KGB tidak ditemukan.', 'error');
      return;
    }

    if (!hasCleanKgbNumber(kgbObj)) {
      var liveMatch = findLiveKgbFromVm(kgbObj);
      if (liveMatch) {
        kgbObj = Object.assign({}, kgbObj, {
          nokgb: liveMatch.nokgb || kgbObj.nokgb || '',
          nomor_surat: liveMatch.nomor_surat || kgbObj.nomor_surat || '',
          bulan_surat: liveMatch.bulan_surat || kgbObj.bulan_surat || '',
          tahun_surat: liveMatch.tahun_surat || kgbObj.tahun_surat || ''
        });
      }
    }

    var template = document.getElementById('template-cetak-kgb-container');
    if (!template) {
      if (typeof showNotify === 'function') showNotify('Template Belum Siap', 'Komponen cetak_kgb.html belum termuat di halaman.', 'error');
      return;
    }

    if (typeof showLoading === 'function') showLoading('Menyiapkan dokumen cetak SK KGB...');

    // Perkaya dengan profil pegawai dari state.usersList jika ada field kosong
    var uList = (global.vueState && global.vueState.usersList)
      ? global.vueState.usersList
      : (typeof state !== 'undefined' && state.usersList ? state.usersList : []);
    var userRef = Array.isArray(uList)
      ? uList.find(function (u) { return String(u.nip) === String(kgbObj.nip); })
      : null;
    var ketuaRef = Array.isArray(uList)
      ? uList.find(function (u) { return u.jabatan && u.jabatan.toLowerCase().indexOf('ketua') !== -1 && u.jabatan.toLowerCase().indexOf('wakil') === -1; })
      : null;

    var defaultKetua = ketuaRef ? String(ketuaRef.nama || '').trim() : '-';
    var tglSuratStr = formatTglCetakKgb(kgbObj.tanggal_surat || new Date());
    var noInfo = resolveNomorSuratKgb(kgbObj, tglSuratStr);
    var mkgLama = resolveMasaKerjaKgb(kgbObj.tahun_lama, kgbObj.bulan_lama, kgbObj.mkg_lama);
    var mkgBaru = resolveMasaKerjaKgb(kgbObj.tahun_baru, kgbObj.bulan_baru, kgbObj.mkg_baru);
    var mkgLamaText = (mkgLama.bulan && String(mkgLama.bulan).trim() !== '' && String(mkgLama.bulan).trim() !== '0')
      ? (mkgLama.tahun + ' Tahun ' + mkgLama.bulan + ' bulan')
      : (mkgLama.tahun + ' Tahun');

    var namaPegawai = kgbObj.nama_pegawai || (userRef ? userRef.nama : '') || '-';
    var nipPegawai = String(kgbObj.nip || (userRef ? userRef.nip : '') || '-');
    var tempatLahir = String(kgbObj.tempat_lahir || (userRef ? (userRef.tempat_lahir || userRef.tmpt_lahir) : '') || '').trim();
    var tglLahirRaw = kgbObj.tanggal_lahir || (userRef ? (userRef.tgl_lahir || userRef.tanggal_lahir) : '');
    // POIN 2: Format tanggal lahir murni angka saja DD-MM-YYYY (contoh: 24-12-2026)
    var tglLahirAngka = formatTglAngkaKgb(tglLahirRaw, nipPegawai);

    var rawPangkat = kgbObj.pangkat || (userRef ? userRef.pangkat : '') || '-';
    // POIN 3: Input pangkat saja, golongan dan ruang (seperti III/d) tidak diinput
    var pangkat = stripGolonganRuangKgb(rawPangkat);
    var golongan = kgbObj.golongan_baru || kgbObj.golongan || (userRef ? userRef.golongan : '') || '-';
    var golonganLama = kgbObj.golongan_lama || kgbObj.golongan || (userRef ? userRef.golongan : '') || '-';
    var jabatan = kgbObj.jabatan || (userRef ? userRef.jabatan : '') || '-';
    var unitKerja = kgbObj.unit_kerja || 'Pengadilan Agama Indramayu Kelas 1.A.';

    var gajiLamaStr = formatNominalGajiKgb(kgbObj.gaji_lama);
    var gajiBaruStr = formatNominalGajiKgb(kgbObj.gaji_baru);
    var hurufGaji = kgbObj.terbilang_gaji || (typeof terbilangRupiah === 'function' ? terbilangRupiah(kgbObj.gaji_baru) : '') || '-';

    var tglSkLamaStr = formatTglCetakKgb(kgbObj.tanggal_sk_lama);
    var tmtLamaStr = formatTglCetakKgb(kgbObj.tmt_lama);
    var tmtBaruStr = formatTglCetakKgb(kgbObj.tmt_baru);
    var tmtYadStr = formatTglCetakKgb(kgbObj.tmt_yad);
    var rawKetua = kgbObj.nama_ketua || kgbObj.nama_ttd || defaultKetua || '-';
    var namaTtd = stripGelarKgb(rawKetua); // ITEM 7: Nama Ketua harus tanpa gelar (Zulkifli)
    var dasarPp = kgbObj.dasar_pp || 'Peraturan Pemerintah Republik Indonesia Nomor : 05 Tahun 2024';

    var htmlContent = template.innerHTML;

    var _escKgb = function (v) {
      return (typeof window !== 'undefined' && typeof window.escHtml === 'function')
        ? window.escHtml(v)
        : String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    };
    var _safeQrUrl = '';
    if (kgbObj.tte_qr_url) {
      var rawQr = String(kgbObj.tte_qr_url).trim();
      if (/^https:\/\//i.test(rawQr) || /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawQr)) {
        _safeQrUrl = _escKgb(rawQr);
      }
    }

    // Jika nomor surat kustom penuh di luar pola standar, timpa blok gabungan terlebih dahulu
    if (kgbObj.nomor_surat && kgbObj.nomor_surat.indexOf('KPA.W10-A2') === -1 && kgbObj.nomor_surat.indexOf('...') === -1) {
      htmlContent = htmlContent.split('{{nokgb}}/KPA.W10-A2/KP2.1.2/{{bulan}}/{{tahun}}').join(_escKgb(kgbObj.nomor_surat));
    }

    var replacements = {
      '{{nokgb}}': _escKgb(noInfo.nokgb),
      '{{bulan}}': _escKgb(noInfo.bulan),
      '{{tahun}}': _escKgb(noInfo.tahun),
      '{{nomor_surat}}': _escKgb(noInfo.full),
      '{{tanggal}}': _escKgb(tglSuratStr),
      '{{tanggal_surat}}': _escKgb(tglSuratStr),
      '{{nama}}': _escKgb(namaPegawai),
      '{{nama_gelar}}': _escKgb(namaPegawai),
      '{{nama}}/{{tempat_tanggal_lahir}}': _escKgb((tglLahirAngka && tglLahirAngka !== '-') ? (namaPegawai + '/' + tglLahirAngka) : (namaPegawai + '/-')),
      '{{nama}}/{{tanggal_lahir}}': _escKgb((tglLahirAngka && tglLahirAngka !== '-') ? (namaPegawai + '/' + tglLahirAngka) : (namaPegawai + '/-')),
      '{{tempat_lahir}}': _escKgb(tempatLahir),
      '{{tempat_tanggal_lahir}}': _escKgb(tglLahirAngka),
      '{{tanggl lahir}}': _escKgb(tglLahirAngka),
      '{{tanggal lahir}}': _escKgb(tglLahirAngka),
      '{{tanggal_lahir}}': _escKgb(tglLahirAngka),
      '{{NIP}}': _escKgb(nipPegawai),
      '{{nip}}': _escKgb(nipPegawai),
      '{{pangkat}}': _escKgb(pangkat),
      '{{golongan_lama}}': _escKgb(golonganLama),
      '{{golongan_baru}}': _escKgb(golongan),
      '{{jabatan}}': _escKgb(jabatan),
      '{{unit_kerja}}': _escKgb(unitKerja),
      '{{gaji_lama}}': _escKgb(gajiLamaStr),
      '{{pejabat_lama}}': _escKgb(kgbObj.pejabat_lama || 'Ketua Pengadilan Agama Indramayu'),
      '{{tanggal_sk_lama}}': _escKgb(tglSkLamaStr),
      '{{nomor_sk_lama}}': _escKgb(kgbObj.nomor_sk_lama || '-'),
      '{{tmt_gaji_lama}}': _escKgb(tmtLamaStr),
      '{{tmt_lama}}': _escKgb(tmtLamaStr),
      '{{tahun_lama}}': _escKgb(mkgLama.tahun),
      '{{bulan_lama}}': _escKgb(mkgLama.bulan),
      '{{tahun_lama}} Tahun {{bulan_lama}} bulan': _escKgb(mkgLamaText),
      '{{mkg_lama_text}}': _escKgb(mkgLamaText),
      '{{gaji_baru}}': _escKgb(gajiBaruStr),
      '{{hurif_gaji}}': _escKgb(hurufGaji),
      '{{huruf_gaji}}': _escKgb(hurufGaji),
      '{{terbilang_gaji}}': _escKgb(hurufGaji),
      '{{tahun_baru}}': _escKgb(mkgBaru.tahun),
      '{{bulan_baru}}': _escKgb(mkgBaru.bulan),
      '{{golongan}}': _escKgb(golongan),
      '{{tmt_mulai}}': _escKgb(tmtBaruStr),
      '{{tmt_baru}}': _escKgb(tmtBaruStr),
      '{{tmt_datang}}': _escKgb(tmtYadStr),
      '{{tmt_yad}}': _escKgb(tmtYadStr),
      '{{dasar_pp}}': _escKgb(dasarPp),
      '{{nama_ttd}}': _escKgb(namaTtd),
      '{{nama_ketua}}': _escKgb(namaTtd),
      '{{tte_qr_slot}}': _safeQrUrl
        ? '<img src="' + _safeQrUrl + '" style="width:58px;height:58px;" alt="QR TTE">'
        : ''
    };

    for (var key in replacements) {
      if (Object.prototype.hasOwnProperty.call(replacements, key)) {
        htmlContent = htmlContent.split(key).join(replacements[key]);
      }
    }

    var docTitle = 'SK_KGB_' + String(namaPegawai).replace(/[^a-zA-Z0-9]/g, '_');
    var finalHTML = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + docTitle + '</title><style>@page{size:216mm 356mm;margin:0mm !important;}</style></head><body>' + htmlContent + '</body></html>';

    var iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    var doc = iframe.contentWindow.document;
    doc.open();
    doc.write(finalHTML);
    doc.close();

    setTimeout(function () {
      if (typeof hideLoading === 'function') hideLoading();
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(function () {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 3500);
    }, 800);
  }

  // Ekspos konfigurasi CSS, helper & fungsi cetak ke global window
  global.KGB_PRINT_CONFIG = KGB_PRINT_CONFIG;
  global.printSuratKgb = printSuratKgb;
  global.KgbPrintHelper = {
    formatTglCetakKgb: formatTglCetakKgb,
    formatTglAngkaKgb: formatTglAngkaKgb,
    extractBirthIsoFromNipKgb: extractBirthIsoFromNipKgb,
    abbreviatePangkatKgb: abbreviatePangkatKgb,
    stripGolonganRuangKgb: stripGolonganRuangKgb,
    formatNominalGajiKgb: formatNominalGajiKgb,
    extractBulanTahunDariTanggalKgb: extractBulanTahunDariTanggalKgb,
    resolveNomorSuratKgb: resolveNomorSuratKgb,
    resolveMasaKerjaKgb: resolveMasaKerjaKgb
  };

})(typeof window !== 'undefined' ? window : this);
