// ========================================================
// FILE: transkep-web/modules/sk/sk_builder.js
// CONTROLLER & STATE MIXIN: SMART SK BUILDER & REVISI ENGINE
// ========================================================

window.SkBuilderMixin = {
  data() {
    return {
      showModalSkBuilder: false,
      showModalSkRevisi: false,
      showKamusPlaceholder: false,
      builderStep: 1,
      activeLampiranIndex: 0,
      isSavingBuilder: false,
      isSubmittingRevisi: false,
      isParsingSkDocx: false,
      isDraggingSkWord: false,
      isSkBuilderFullscreen: false,
      isGeneratingGDoc: false,
      isRefreshingSkPdfMysims: false,
      showModalSkBatchMysims: false,
      skBatchQueue: [],
      isRunningSkBatchMysims: false,
      skBatchProgress: { current: 0, total: 0, success: 0, failed: 0 },
      targetRevisiDoc: null,
      duplicateSourceSkId: '',
      revisiMembers: [],
      revisiForm: {
        catatan: '',
        klausul_menimbang: ''
      },
      skPlaceholderList: [
        { tag: '{{PEJABAT_PEMBUAT}}', label: 'Pejabat Pembuat SK', desc: 'KETUA / SEKRETARIS PENGADILAN AGAMA INDRAMAYU' },
        { tag: '{{NOMOR_SK}}', label: 'Nomor Surat Keputusan', desc: 'Nomor lengkap SK (misal: 1056/KPA.W10-A2/SK.PW1.2.1/X/2026)' },
        { tag: '{{JUDUL_SK}}', label: 'Judul / Tentang SK', desc: 'Judul keputusan di bawah kata TENTANG' },
        { tag: '{{MEMBACA}}', label: 'Konsiderans Membaca', desc: 'Daftar butir Membaca (otomatis bernomor jika > 1)' },
        { tag: '{{MENIMBANG}}', label: 'Konsiderans Menimbang', desc: 'Daftar butir Menimbang (a., b., c., dst.)' },
        { tag: '{{MENGINGAT}}', label: 'Dasar Hukum Mengingat', desc: 'Daftar butir Mengingat (1., 2., 3., dst.)' },
        { tag: '{{MEMPERHATIKAN}}', label: ' bagian Memperhatikan', desc: 'Daftar butir Memperhatikan (1., 2., dst.)' },
        { tag: '{{MENETAPKAN}}', label: 'Kalimat Menetapkan', desc: 'KEPUTUSAN KETUA ... TENTANG ...' },
        { tag: '{{DIKTUM_FULL}}', label: 'Seluruh Diktum (Kesatu–Dst)', desc: 'Gabungan otomatis seluruh diktum Kesatu s.d. selesai' },
        { tag: '{{DIKTUM_KESATU}}', label: 'Isi Diktum Kesatu', desc: 'Khusus teks isi Diktum Kesatu (tersedia s.d. {{DIKTUM_KETUJUH}})' },
        { tag: '{{TEMPAT_SK}}', label: 'Tempat Ditetapkan', desc: 'Indramayu' },
        { tag: '{{TANGGAL_SK}}', label: 'Tanggal Titi Mangsa', desc: 'Tanggal format Indonesia (misal: 26 Oktober 2026)' },
        { tag: '{{JABATAN_TTD}}', label: 'Jabatan Penandatangan', desc: 'Ketua, / Sekretaris,' },
        { tag: '{{NAMA_TTD}}', label: 'Nama Pejabat TTD', desc: 'Nama lengkap dan gelar pejabat penandatangan' },
        { tag: '{{NIP_TTD}}', label: 'NIP Pejabat TTD', desc: 'NIP 18 digit pejabat penandatangan' },
        { tag: '{{TEMBUSAN}}', label: 'Daftar Salinan / Tembusan', desc: 'Daftar penerima salinan/tembusan SK (1., 2., dst.)' },
        { tag: '{{TABEL_LAMPIRAN_1}}', label: 'Tabel Lampiran I (Tim)', desc: 'Injeksi otomatis tabel daftar nama & jabatan tim' },
        { tag: '{{TEKS_LAMPIRAN_2}}', label: 'Teks Lampiran II (Tugas)', desc: 'Injeksi otomatis rincian uraian tugas tim' },
        { tag: '{{BAGAN_LAMPIRAN_3}}', label: 'Bagan Lampiran III (Struktur)', desc: 'Injeksi otomatis struktur organisasi tim' }
      ],
      skBuilderDoc: {
        id: '',
        no_sk: '',
        judul_sk: '',
        pj_sk: 'PJ. Kesekretariatan',
        tgl_sk: new Date().toISOString().split('T')[0],
        link_drive: '',
        template_gdoc_id: '',
        status: 'Aktif',
        versi_aktif: 1,
        naskah_utama: {
          kop: 'PENGADILAN AGAMA INDRAMAYU KELAS I A',
          pejabat_pembuat: 'KETUA PENGADILAN AGAMA INDRAMAYU',
          pejabat_penerbit_kode: 'ketua',
          kode_klasifikasi: 'HM3.1.1',
          ukuran_kertas: 'F4',
          mysims_auto_request: false,
          mysims_meta: { requested: false, idp: '', status: '', requested_at: '' },
          membaca: ['-'],
          menimbang: [
            'Bahwa dalam rangka memperlancar pelaksanaan tugas pokok dan fungsi, perlu dibentuk tim kerja yang terstruktur;',
            'Bahwa berdasarkan pertimbangan sebagaimana dimaksud, perlu menetapkan Keputusan Ketua Pengadilan Agama Indramayu.'
          ],
          mengingat: [
            'Undang-Undang Nomor 7 Tahun 1989 tentang Peradilan Agama sebagaimana telah diubah dengan UU No. 3 Tahun 2006 dan UU No. 50 Tahun 2009;',
            'Undang-Undang Nomor 5 Tahun 2014 tentang Aparatur Sipil Negara;',
            'Keputusan Ketua Mahkamah Agung Republik Indonesia tentang Pedoman Tata Naskah Dinas.'
          ],
          memperhatikan: ['-'],
          menetapkan: '',
          diktum: [
            { label: 'KESATU', isi: 'Membentuk dan menetapkan susunan Tim Kerja sebagaimana tercantum dalam Lampiran yang merupakan bagian tidak terpisahkan dari Keputusan ini;' },
            { label: 'KEDUA', isi: 'Tim Kerja bertugas dan bertanggung jawab langsung kepada Ketua Pengadilan Agama Indramayu;' },
            { label: 'KETIGA', isi: 'Keputusan ini mulai berlaku sejak tanggal ditetapkan dengan ketentuan apabila di kemudian hari terdapat kekeliruan di dalamnya akan diadakan perbaikan sebagaimana mestinya.' }
          ],
          tempat_sk: 'Indramayu',
          tgl_sk_teks: '',
          pejabat: {
            jabatan: 'Ketua,',
            nama: 'Drs. H. M. YAHYA, M.H.',
            nip: '196512311994031011'
          },
          tembusan: [
            'Yth. Ketua Pengadilan Tinggi Agama Bandung;',
            'Yang bersangkutan untuk dilaksanakan.'
          ]
        },
        lampiran: [],
        revisi_history: []
      }
    };
  },
  computed: {
    currentLampiran() {
      if (!this.skBuilderDoc || !Array.isArray(this.skBuilderDoc.lampiran)) return null;
      return this.skBuilderDoc.lampiran[this.activeLampiranIndex] || null;
    },
    activeLampiranList() {
      if (!this.skBuilderDoc || !Array.isArray(this.skBuilderDoc.lampiran)) return [];
      return this.skBuilderDoc.lampiran.filter(l => l && l.aktif !== false);
    },
    computedShowTtdNip() {
      const issuer = this.computedIssuerMeta || {};
      const jab = String((this.skBuilderDoc && this.skBuilderDoc.naskah_utama && this.skBuilderDoc.naskah_utama.pejabat && this.skBuilderDoc.naskah_utama.pejabat.jabatan) || issuer.jabatanTtd || '').trim();
      return issuer.kode !== 'ketua' && !/^ketua\b/i.test(jab);
    },
    computedJudulSkLines() {
      const raw = (this.skBuilderDoc && this.skBuilderDoc.judul_sk) ? this.skBuilderDoc.judul_sk : '[JUDUL KEPUTUSAN]';
      return this.splitSkJudulLines(raw);
    },
    computedMenetapkanText() {
      if (!this.skBuilderDoc || !this.skBuilderDoc.naskah_utama) return '';
      if (this.skBuilderDoc.naskah_utama.menetapkan && this.skBuilderDoc.naskah_utama.menetapkan.trim()) {
        return this.sanitizeSkJudulText(this.skBuilderDoc.naskah_utama.menetapkan).replace(/\n+/g, ' ');
      }
      const pjb = this.skBuilderDoc.naskah_utama.pejabat_pembuat || 'KETUA PENGADILAN AGAMA INDRAMAYU';
      const jdl = this.sanitizeSkJudulText(this.skBuilderDoc.judul_sk || '[JUDUL KEPUTUSAN]').replace(/\n+/g, ' ');
      return `KEPUTUSAN ${pjb} TENTANG ${jdl}.`.toUpperCase();
    },
    computedTglSkIndo() {
      if (!this.skBuilderDoc) return '....................';
      if (this.skBuilderDoc.naskah_utama && this.skBuilderDoc.naskah_utama.tgl_sk_teks && this.skBuilderDoc.naskah_utama.tgl_sk_teks.trim()) {
        return this.skBuilderDoc.naskah_utama.tgl_sk_teks.trim();
      }
      return this.formatIsoToIndoDate(this.skBuilderDoc.tgl_sk);
    },
    computedIssuerMeta() {
      const nu = (this.skBuilderDoc && this.skBuilderDoc.naskah_utama) ? this.skBuilderDoc.naskah_utama : {};
      return this.resolveIssuerMeta(nu.pejabat_pembuat, this.skBuilderDoc ? this.skBuilderDoc.no_sk : '', nu.pejabat_penerbit_kode);
    },
    computedNomorSkPreview() {
      const nu = (this.skBuilderDoc && this.skBuilderDoc.naskah_utama) ? this.skBuilderDoc.naskah_utama : {};
      const issuer = this.computedIssuerMeta;
      const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
      let cleanKode = String(nu.kode_klasifikasi || 'HM3.1.1').trim().replace(/^SK\./i, '').trim() || 'HM3.1.1';
      cleanKode = 'SK.' + cleanKode;
      let d = new Date();
      const rawTgl = this.skBuilderDoc ? this.skBuilderDoc.tgl_sk : '';
      if (rawTgl && /^\d{4}-\d{2}-\d{2}/.test(String(rawTgl))) {
        const p = String(rawTgl).split('-');
        d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
      }
      const monRoman = romanMonths[d.getMonth()] || 'I';
      return `.../${issuer.satker}/${cleanKode}/${monRoman}/${d.getFullYear()}`;
    },
    isSkMysimsLocked() {
      const nu = (this.skBuilderDoc && this.skBuilderDoc.naskah_utama) ? this.skBuilderDoc.naskah_utama : {};
      return Boolean(nu.mysims_meta && nu.mysims_meta.requested);
    },
    unnumberedSkList() {
      return (this.groupedSkData || []).filter(sk => this.isSkUnnumberedForMysims(sk));
    },
    selectedSkBatchCount() {
      return (this.skBatchQueue || []).filter(it => it && it.selected && it.status !== 'success').length;
    },
    hasFailedSkBatchItems() {
      return (this.skBatchQueue || []).some(it => it && it.status === 'error');
    }
  },
  methods: {
    // ----------------------------------------------------
    // 0. HELPER TANGGAL, AUTO-ROWS & DEFAULT SCHEMA
    // ----------------------------------------------------
    calcAutoRows(text, minRows = 2, charsPerLine = 88) {
      if (!text) return minRows;
      const str = String(text);
      const lines = str.split('\n');
      let totalRows = 0;
      lines.forEach(line => {
        totalRows += Math.max(1, Math.ceil((line.length || 1) / charsPerLine));
      });
      return Math.max(minRows, totalRows);
    },

    formatIsoToIndoDate(isoStr) {
      if (!isoStr || isoStr === '-') return '....................';
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const mIso = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (mIso) {
        const day = parseInt(mIso[3], 10);
        const mon = months[parseInt(mIso[2], 10) - 1] || '';
        return `${day} ${mon} ${mIso[1]}`;
      }
      return String(isoStr);
    },

    sanitizeSkJudulText(val) {
      return String(val || '')
        .replace(/\.(pdf|docx?)$/i, '')
        .replace(/\x0b/g, ' ')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/([A-Za-z0-9])(PADA\s+PENGADILAN\s+AGAMA\b|DI\s+LINGKUNGAN\s+PENGADILAN\s+AGAMA\b|DI\s+PENGADILAN\s+AGAMA\b)/gi, '$1 $2')
        .split('\n')
        .map(line => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
    },

    splitSkJudulLines(val) {
      const clean = this.sanitizeSkJudulText(val || '');
      if (!clean) return ['[JUDUL KEPUTUSAN]'];

      const MAX_AUTO = 44;
      const MAX_MANUAL = 50;
      const MAX_INSTANCE = 54;
      const isInstanceSeg = (s) => /^(?:(?:PADA|DI\s+LINGKUNGAN|DI)\s+PENGADILAN\s+(?:AGAMA|TINGGI)|PADA\s+MAHKAMAH\s+AGUNG)\b/i.test(String(s || '').trim());
      const STOP_WORDS = {
        DAN: 1, ATAU: 1, DI: 1, KE: 1, DARI: 1, PADA: 1, UNTUK: 1, ATAS: 1,
        DALAM: 1, TERHADAP: 1, SEBAGAI: 1, YANG: 1, DENGAN: 1, TENTANG: 1,
        NOMOR: 1, SERTA: 1, BAGI: 1, OLEH: 1, MELALUI: 1, BERDASARKAN: 1
      };
      const SEMANTIC_STARTS = {
        SATUAN: 1, PADA: 1, DI: 1, TAHUN: 1, PERIODE: 1, ATAS: 1, UNTUK: 1, DALAM: 1, MENUJU: 1
      };

      const splitInstanceClause = (seg) => {
        const s = String(seg || '').trim();
        const m = s.match(/^(.{4,}?\S)\s+((?:(?:PADA|DI\s+LINGKUNGAN|DI)\s+PENGADILAN\s+(?:AGAMA|TINGGI)|PADA\s+MAHKAMAH\s+AGUNG)\b.*)$/i);
        if (m && m[1] && m[2]) return [m[1].trim(), m[2].trim()];
        return [s];
      };

      const splitPeriodClause = (seg) => {
        const s = String(seg || '').trim();
        if (s.length <= 36) return [s];
        const m = s.match(/^(.{8,}?\S)\s+((?:TAHUN\s+ANGGARAN|TAHUN\s+\d{4}|PERIODE|MASA\s+BAKTI|SEMESTER|TRIWULAN)\b.*)$/i);
        if (m && m[1] && m[2]) return [m[1].trim(), m[2].trim()];
        return [s];
      };

      const splitSemanticPhrase = (seg, maxLen) => {
        const s = String(seg || '').trim();
        if (s.length <= maxLen) return [s];
        const m = s.match(/^(.{10,}?\S)\s+((?:SATUAN\s+KERJA|SATKER|UNIT\s+KERJA|DALAM\s+RANGKA|UNTUK|ATAS|MENUJU|BERBASIS|MELALUI|SEBAGAI)\b.*)$/i);
        if (m && m[1] && m[2]) {
          const left = m[1].trim();
          const right = m[2].trim();
          if (left.length >= 10 && right.length >= 10 && left.length <= maxLen && right.length <= maxLen) {
            return [left, right];
          }
        }
        return [s];
      };

      const balanceDp = (seg, maxLen) => {
        const s = String(seg || '').trim();
        if (s.length <= maxLen) return [s];
        const words = s.split(' ').filter(Boolean);
        if (words.length <= 1) return [s];
        const n = words.length;
        const lineLen = (i, j) => {
          let len = j - i;
          for (let t = i; t <= j; t++) len += words[t].length;
          return len;
        };

        const kBase = Math.max(2, Math.ceil(s.length / 38));
        const maxTryK = Math.min(n, kBase + 1);
        for (let k = kBase; k <= maxTryK; k++) {
          const target = s.length / k;
          const dp = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
          const prv = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(-1));
          dp[0][0] = 0;

          for (let r = 1; r <= k; r++) {
            for (let j = r; j <= n - (k - r); j++) {
              for (let i = r - 1; i < j; i++) {
                if (!Number.isFinite(dp[r - 1][i])) continue;
                const len = lineLen(i, j - 1);
                let cost = (len - target) * (len - target);
                if (len > maxLen) cost += (len - maxLen) * 120;
                if (i === j - 1 && len < 14) cost += 6000;
                if (r < k && STOP_WORDS[words[j - 1].toUpperCase()]) cost += 3500;
                if (r > 1 && SEMANTIC_STARTS[words[i].toUpperCase()]) cost -= 180;
                if (r > 1 && prv[r - 1][i] >= 0) {
                  const prevLen = lineLen(prv[r - 1][i], i - 1);
                  if (prevLen + 8 < len) cost += 120;
                }
                const total = dp[r - 1][i] + cost;
                if (total < dp[r][j]) {
                  dp[r][j] = total;
                  prv[r][j] = i;
                }
              }
            }
          }

          if (Number.isFinite(dp[k][n])) {
            const res = [];
            let cur = n;
            for (let r = k; r >= 1; r--) {
              const start = prv[r][cur];
              res.unshift(words.slice(start, cur).join(' '));
              cur = start;
            }
            if (!res.some(ln => ln.length > maxLen + 4) || k === maxTryK) {
              return res;
            }
          }
        }
        return [s];
      };

      const rawLines = clean.includes('\n') ? clean.split('\n').map(l => l.trim()).filter(Boolean) : [clean];
      const hasManual = clean.includes('\n');
      const out = [];
      rawLines.forEach((rawLn) => {
        const stage1a = splitInstanceClause(rawLn);
        stage1a.forEach((segA) => {
          if (hasManual && segA.length <= MAX_MANUAL) {
            out.push(segA);
            return;
          }
          const stage1b = splitPeriodClause(segA);
          stage1b.forEach((segB) => {
            const segMax = isInstanceSeg(segB) ? MAX_INSTANCE : MAX_AUTO;
            const stage1c = splitSemanticPhrase(segB, segMax);
            stage1c.forEach((segC) => {
              balanceDp(segC, segMax).forEach(finalLn => out.push(finalLn));
            });
          });
        });
      });
      return out.length > 0 ? out : [clean];
    },

    applySmartJudulLines() {
      if (!this.skBuilderDoc) return;
      const flat = this.sanitizeSkJudulText(this.skBuilderDoc.judul_sk || '').replace(/\n+/g, ' ').trim();
      if (!flat) return;
      this.skBuilderDoc.judul_sk = this.splitSkJudulLines(flat).join('\n');
      if (typeof window !== 'undefined' && typeof window.showNotify === 'function') {
        window.showNotify('Baris Judul Dirapikan', 'Susunan baris judul SK telah ditata otomatis.', 'success');
      }
    },

    sanitizeBaganJudul(judul, docJudul = '', tabelJudul = '') {
      const s = this.sanitizeSkJudulText(judul || '').replace(/\n+/g, ' ').trim();
      const isPollutedOrDefault = !s ||
        /^STRUKTUR\s+TIM\s+KERJA\b/i.test(s) ||
        /\b(?:URAIAN\s+TUGAS|TATA\s+KELOLA|URAIAN\s+JABATAN|PENERIMA\s+MANFAAT|SUMBER\s+DANA|MEMBERIKAN\s+ARAHAN|BERTANGGUNG\s+JAWAB)\b/i.test(s) ||
        s.length > 160 ||
        (/[;:]/.test(s) && !/^LAMPIRAN\s+[IVX0-9]+\s*:/i.test(s));
      if (isPollutedOrDefault) {
        const baseTitle = this.sanitizeSkJudulText(docJudul || tabelJudul || 'TIM KERJA')
          .replace(/\n+/g, ' ')
          .replace(/^\s*(?:SUSUNAN|STRUKTUR|URAIAN\s+TUGAS(?:\s+DAN\s+TATA\s+KELOLA)?)\s+/i, '')
          .trim();
        return ('STRUKTUR ' + (baseTitle || 'TIM KERJA')).toUpperCase();
      }
      return this.sanitizeSkJudulText(judul).toUpperCase();
    },

    sanitizeSkPrintField(val, type, fallback = '') {
      const s = String(val || '').trim();
      if (type === 'jabatan') {
        if (!s || /^M\s*E\s*M\s*U\s*T\s*U\s*S\s*K\s*A\s*N\b/i.test(s) || /^T\s*E\s*N\s*T\s*A\s*N\s*G\b/i.test(s)) {
          return fallback;
        }
        return s;
      }
      if (type === 'tgl_teks') {
        if (!s) return fallback;
        if (s.length > 35 || /\b(?:mengenai|tentang|dalam\s+rangka|keputusan|pejabat)\b/i.test(s) || !/\d{4}$/.test(s)) {
          const m = s.match(/(\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+\d{4})/i);
          return m ? m[1] : fallback;
        }
        return s;
      }
      return s || fallback;
    },

    parseIndoDateToIso(dateStr) {
      if (window.SkDocParser && typeof window.SkDocParser.parseIndoDateToIso === 'function') {
        return window.SkDocParser.parseIndoDateToIso(dateStr);
      }
      if (!dateStr) return '';
      const clean = String(dateStr).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
      return '';
    },

    onTglSkDateChange() {
      if (this.skBuilderDoc && this.skBuilderDoc.tgl_sk && this.skBuilderDoc.naskah_utama) {
        this.skBuilderDoc.naskah_utama.tgl_sk_teks = this.formatIsoToIndoDate(this.skBuilderDoc.tgl_sk);
      }
    },

    resolveIssuerMeta(pejabatPembuat, noSk = '', kodePenerbit = '') {
      const kp = String(kodePenerbit || '').toLowerCase().trim();
      const pb = String(pejabatPembuat || '').toUpperCase().trim();
      const ns = String(noSk || '').toUpperCase().trim();

      if (kp === 'wakil' || /WAKIL\s+KETUA/.test(pb) || /\/WKPA\./.test(ns)) {
        return {
          kode: 'wakil',
          satker: 'WKPA.W10-A2',
          upper: 'WAKIL KETUA PENGADILAN AGAMA INDRAMAYU',
          title: 'Wakil Ketua Pengadilan Agama Indramayu',
          jabatanTtd: 'Wakil Ketua,'
        };
      }
      if (kp === 'panitera' || /PANITERA/.test(pb) || /\/PAN\./.test(ns)) {
        return {
          kode: 'panitera',
          satker: 'PAN.PA.W10-A2',
          upper: 'PANITERA PENGADILAN AGAMA INDRAMAYU',
          title: 'Panitera Pengadilan Agama Indramayu',
          jabatanTtd: 'Panitera,'
        };
      }
      if (kp === 'sekretaris' || /SEKRETARIS/.test(pb) || /\/SEK\./.test(ns)) {
        return {
          kode: 'sekretaris',
          satker: 'SEK.PA.W10-A2',
          upper: 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU',
          title: 'Sekretaris Pengadilan Agama Indramayu',
          jabatanTtd: 'Sekretaris,'
        };
      }
      return {
        kode: 'ketua',
        satker: 'KPA.W10-A2',
        upper: 'KETUA PENGADILAN AGAMA INDRAMAYU',
        title: 'Ketua Pengadilan Agama Indramayu',
        jabatanTtd: 'Ketua,'
      };
    },

    getDefaultSignatoryByIssuer(pejabatPembuat) {
      const meta = this.resolveIssuerMeta(pejabatPembuat);
      const uList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
      if (meta.kode === 'wakil') {
        const wUser = uList.find(u => /\bwakil\s+ketua\b/i.test(u.jabatan || ''));
        return {
          jabatan: 'Wakil Ketua,',
          nama: wUser ? wUser.nama : '-',
          nip: wUser ? wUser.nip : ''
        };
      }
      if (meta.kode === 'panitera') {
        const panUser = uList.find(u => /^panitera\b/i.test((u.jabatan || '').trim()) && !/muda|pengganti/i.test(u.jabatan || ''));
        return {
          jabatan: 'Panitera,',
          nama: panUser ? panUser.nama : '-',
          nip: panUser ? panUser.nip : ''
        };
      }
      if (meta.kode === 'sekretaris') {
        const sekUser = uList.find(u => /\bsekretaris\b/i.test(u.jabatan || '') && !/kasubbag|staf/i.test(u.jabatan || ''));
        return {
          jabatan: 'Sekretaris,',
          nama: sekUser ? sekUser.nama : 'H. AHMAD SYAFI\'I, S.Ag.',
          nip: sekUser ? sekUser.nip : ''
        };
      }
      const ketuaUser = uList.find(u => /^ketua/i.test((u.jabatan || '').trim()) && !/wakil|panitera|muda/i.test(u.jabatan || ''));
      return {
        jabatan: 'Ketua,',
        nama: ketuaUser ? ketuaUser.nama : 'Drs. H. M. YAHYA, M.H.',
        nip: ketuaUser ? ketuaUser.nip : '196512311994031011'
      };
    },

    onPejabatPembuatChange() {
      if (!this.skBuilderDoc || !this.skBuilderDoc.naskah_utama) return;
      const meta = this.resolveIssuerMeta(this.skBuilderDoc.naskah_utama.pejabat_pembuat);
      const sig = this.getDefaultSignatoryByIssuer(meta.upper);
      this.skBuilderDoc.naskah_utama.pejabat_penerbit_kode = meta.kode;
      this.skBuilderDoc.naskah_utama.pejabat.jabatan = sig.jabatan;
      if (sig.nama && sig.nama !== '-') {
        this.skBuilderDoc.naskah_utama.pejabat.nama = sig.nama;
        this.skBuilderDoc.naskah_utama.pejabat.nip = sig.nip;
      } else if (!this.skBuilderDoc.naskah_utama.pejabat.nama || this.skBuilderDoc.naskah_utama.pejabat.nama.toLowerCase() === 'noname') {
        this.skBuilderDoc.naskah_utama.pejabat.nama = sig.nama;
        this.skBuilderDoc.naskah_utama.pejabat.nip = sig.nip;
      }
    },

    createDefaultThreeLampiran(judulSk = '') {
      const cleanTitle = (judulSk || 'TIM KERJA PENGADILAN AGAMA INDRAMAYU KELAS I A').replace(/\.(pdf|docx?)$/i, '').trim().toUpperCase();
      return [
        {
          id: 'lamp-1',
          slot_label: 'Daftar Nama Tim',
          judul: cleanTitle,
          tipe: 'tabel',
          orientasi: 'portrait',
          aktif: true,
          show_extra_col: false,
          show_nip: false,
          kolom_headers: {
            no: 'No',
            nama: 'Nama',
            jabatan_dinas: 'Jabatan Dalam Dinas',
            jabatan_tim: 'Jabatan Tim',
            extra: 'Keterangan'
          },
          data: [
            { nama: '', nip: '', jabatan_dinas: 'Wakil Ketua', jabatan_tim: 'Ketua Tim', extra: '' },
            { nama: '', nip: '', jabatan_dinas: 'Sekretaris', jabatan_tim: 'Sekretaris', extra: '' },
            { nama: '', nip: '', jabatan_dinas: 'Hakim', jabatan_tim: 'Anggota', extra: '' }
          ]
        },
        {
          id: 'lamp-2',
          slot_label: 'Uraian Tugas Tim',
          judul: 'URAIAN TUGAS ' + cleanTitle,
          tipe: 'teks',
          orientasi: 'portrait',
          aktif: false,
          data: '1. Merencanakan dan menyusun program kerja kegiatan tahun berjalan.\n2. Melaksanakan koordinasi teknis dan evaluasi pelaksanaan tugas secara berkala.\n3. Menyusun dan menyampaikan laporan hasil pelaksanaan tugas kepada Pimpinan Pengadilan Agama Indramayu.'
        },
        {
          id: 'lamp-3',
          slot_label: 'Struktur Tim',
          judul: 'STRUKTUR ' + cleanTitle,
          tipe: 'bagan_struktur',
          orientasi: 'portrait',
          aktif: true,
          data: {
            pengarah_list: [],
            ketua: { role: 'KETUA TIM', nama: '', nip: '', jabatan_dinas: 'Wakil Ketua' },
            sekretaris: { role: 'SEKRETARIS', nama: '', nip: '', jabatan_dinas: 'Sekretaris' },
            anggota_list: [
              { nama: '', nip: '', jabatan_dinas: 'Hakim' }
            ],
            level_1: [{ role: 'Pembina / Pengarah', nama: '', nip: '' }],
            level_2: [{ role: 'Ketua Tim', nama: '', nip: '' }],
            level_3: [{ role: 'Sekretaris', nama: '', nip: '' }],
            level_4: [{ role: 'Anggota', nama: '', nip: '' }]
          }
        }
      ];
    },

    normalizeSkBuilderDoc(rawDoc) {
      const d = rawDoc ? JSON.parse(JSON.stringify(rawDoc)) : {};
      const cleanJudul = this.sanitizeSkJudulText(d.judul_sk || '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();

      const nu = d.naskah_utama || {};
      const issuerMeta = this.resolveIssuerMeta(nu.pejabat_pembuat, d.no_sk, nu.pejabat_penerbit_kode);
      const sigDefault = this.getDefaultSignatoryByIssuer(nu.pejabat_pembuat || issuerMeta.upper);

      let extractedKodeKlas = String(nu.kode_klasifikasi || '').trim();
      if (!extractedKodeKlas && d.no_sk) {
        const mKode = String(d.no_sk).match(/\/(SK\.[^/]+)\//i);
        if (mKode) extractedKodeKlas = mKode[1].replace(/^SK\./i, '').trim();
      }
      const mysimsMetaRaw = (nu.mysims_meta && typeof nu.mysims_meta === 'object') ? nu.mysims_meta : {};

      let isoTgl = d.tgl_sk || new Date().toISOString().split('T')[0];
      const parsedIso = this.parseIndoDateToIso(isoTgl);
      if (parsedIso) isoTgl = parsedIso;

      const normalizedNu = {
        kop: nu.kop || 'PENGADILAN AGAMA INDRAMAYU KELAS I A',
        pejabat_pembuat: nu.pejabat_pembuat || issuerMeta.upper,
        pejabat_penerbit_kode: nu.pejabat_penerbit_kode || issuerMeta.kode,
        kode_klasifikasi: extractedKodeKlas || 'HM3.1.1',
        ukuran_kertas: 'F4',
        mysims_auto_request: Boolean(nu.mysims_auto_request),
        mysims_meta: {
          requested: Boolean(mysimsMetaRaw.requested),
          idp: String(mysimsMetaRaw.idp || ''),
          status: String(mysimsMetaRaw.status || ''),
          requested_at: String(mysimsMetaRaw.requested_at || '')
        },
        membaca: Array.isArray(nu.membaca) && nu.membaca.length > 0 ? nu.membaca : ['-'],
        menimbang: Array.isArray(nu.menimbang) && nu.menimbang.length > 0 ? nu.menimbang : [
          'Bahwa dalam rangka memperlancar pelaksanaan tugas pokok dan fungsi, perlu dibentuk tim kerja yang terstruktur;',
          'Bahwa nama-nama yang tercantum dalam Keputusan ini dipandang cakap dan mampu melaksanakan tugas;'
        ],
        mengingat: Array.isArray(nu.mengingat) && nu.mengingat.length > 0 ? nu.mengingat : [
          'Undang-Undang Nomor 7 Tahun 1989 tentang Peradilan Agama sebagaimana telah diubah dengan UU No. 3 Tahun 2006 dan UU No. 50 Tahun 2009;',
          'Undang-Undang Nomor 5 Tahun 2014 tentang Aparatur Sipil Negara;'
        ],
        memperhatikan: Array.isArray(nu.memperhatikan) && nu.memperhatikan.length > 0 ? nu.memperhatikan : ['-'],
        menetapkan: nu.menetapkan ? this.sanitizeSkJudulText(nu.menetapkan).replace(/\n+/g, ' ') : (cleanJudul ? `KEPUTUSAN ${nu.pejabat_pembuat || issuerMeta.upper} TENTANG ${cleanJudul.toUpperCase()}.` : ''),
        diktum: Array.isArray(nu.diktum) && nu.diktum.length > 0 ? nu.diktum : [
          { label: 'KESATU', isi: `Menetapkan Keputusan ${issuerMeta.title} tentang ${cleanJudul || 'Tim Kerja Pengadilan Agama Indramayu'};` },
          { label: 'KEDUA', isi: 'Menetapkan dan menunjuk nama-nama yang tercantum dalam lampiran Keputusan ini sebagai Tim Kerja pada Pengadilan Agama Indramayu Kelas I.A;' },
          { label: 'KETIGA', isi: 'Keputusan ini mulai berlaku sejak tanggal ditetapkan dengan ketentuan apabila di kemudian hari terdapat kekeliruan di dalamnya akan diadakan perbaikan sebagaimana mestinya.' }
        ],
        tempat_sk: nu.tempat_sk || 'Indramayu',
        tgl_sk_teks: this.sanitizeSkPrintField(nu.tgl_sk_teks, 'tgl_teks', this.formatIsoToIndoDate(isoTgl)),
        pejabat: {
          jabatan: this.sanitizeSkPrintField(nu.pejabat && nu.pejabat.jabatan, 'jabatan', sigDefault.jabatan),
          nama: (nu.pejabat && nu.pejabat.nama) ? nu.pejabat.nama : sigDefault.nama,
          nip: (nu.pejabat && nu.pejabat.nip !== undefined) ? nu.pejabat.nip : sigDefault.nip
        },
        tembusan: Array.isArray(nu.tembusan) && nu.tembusan.length > 0 ? nu.tembusan : [
          'Yth. Ketua Pengadilan Tinggi Agama Bandung;',
          'Yang bersangkutan untuk dilaksanakan.'
        ]
      };

      // Normalisasi 3 Lampiran Standar (Tabel, Teks Uraian Tugas, Bagan Struktur)
      let lampList = Array.isArray(d.lampiran) ? JSON.parse(JSON.stringify(d.lampiran)) : [];
      const defaults = this.createDefaultThreeLampiran(cleanJudul);

      if (lampList.length === 0) {
        lampList = defaults;
        // Jika baris SK memiliki members (dari form tambah SK biasa), konversi otomatis ke Lampiran I & III!
        if (Array.isArray(d.members) && d.members.length > 0) {
          lampList[0].data = this.convertMembersArrayToTableRows(d.members);
        }
      } else {
        // Pastikan setiap lampiran yang ada memiliki properti lengkap dan minimal tersedia 3 slot (Tabel, Teks, Bagan)
        let hasTabel = lampList.find(l => l.tipe === 'tabel');
        let hasTeks = lampList.find(l => l.tipe === 'teks');
        let hasBagan = lampList.find(l => l.tipe === 'bagan_struktur');

        if (!hasTabel) {
          hasTabel = defaults[0];
          if (Array.isArray(d.members) && d.members.length > 0) {
            hasTabel.data = this.convertMembersArrayToTableRows(d.members);
          }
          lampList.unshift(hasTabel);
        }
        if (!hasTeks) {
          hasTeks = defaults[1];
          // Sisipkan di urutan ke-2
          lampList.splice(1, 0, hasTeks);
        }
        if (!hasBagan) {
          hasBagan = defaults[2];
          lampList.push(hasBagan);
        }

        lampList.forEach(l => {
          if (l.aktif === undefined) l.aktif = true;
          l.orientasi = String(l.orientasi || 'portrait').toLowerCase() === 'landscape' ? 'landscape' : 'portrait';
          if (l.tipe === 'tabel') {
            l.slot_label = l.slot_label || 'Daftar Nama Tim';
            l.show_extra_col = !!l.show_extra_col;
            l.show_nip = !!l.show_nip;
            l.kolom_headers = Object.assign({
              no: 'No',
              nama: 'Nama',
              jabatan_dinas: 'Jabatan Dalam Dinas',
              jabatan_tim: 'Jabatan Tim',
              extra: 'Keterangan'
            }, l.kolom_headers || {});
            if (!Array.isArray(l.data)) l.data = [];
            l.data = l.data.map(r => ({
              nama: r.nama || '',
              nip: r.nip || '',
              jabatan_dinas: r.jabatan_dinas || '',
              jabatan_tim: r.jabatan_tim || 'Anggota',
              extra: r.extra || ''
            }));
          } else if (l.tipe === 'teks') {
            l.slot_label = l.slot_label || 'Uraian Tugas Tim';
            if (typeof l.data !== 'string') l.data = '';
          } else if (l.tipe === 'bagan_struktur') {
            l.slot_label = l.slot_label || 'Struktur Tim';
            l.judul = this.sanitizeBaganJudul(l.judul, cleanJudul, hasTabel ? hasTabel.judul : '');
            l.data = this.normalizeBaganData(l.data);
          }
        });
      }

      this.skBuilderDoc = {
        id: d.id || '',
        no_sk: (d.no_sk && d.no_sk !== '-') ? d.no_sk : '',
        judul_sk: cleanJudul,
        pj_sk: d.pj_sk || 'PJ. Kesekretariatan',
        tgl_sk: isoTgl,
        tgl_input: d.tgl_input || UtilitiesDateNow(),
        link_drive: d.link_drive || '',
        template_gdoc_id: d.template_gdoc_id || '',
        status: d.status || 'Aktif',
        versi_aktif: d.versi_aktif || 1,
        naskah_utama: normalizedNu,
        lampiran: lampList,
        members: Array.isArray(d.members) ? d.members : [],
        revisi_history: Array.isArray(d.revisi_history) ? d.revisi_history : []
      };

      // Sinkronkan bagan struktur jika masih kosong tapi tabel sudah terisi
      const baganLamp = this.skBuilderDoc.lampiran.find(l => l.tipe === 'bagan_struktur');
      if (baganLamp && (!baganLamp.data.ketua || !baganLamp.data.ketua.nama)) {
        this.syncBaganFromLampiranTabel(true);
      }
    },

    normalizeBaganData(rawBagan) {
      const b = (rawBagan && typeof rawBagan === 'object' && !Array.isArray(rawBagan)) ? rawBagan : {};
      const pengarahList = Array.isArray(b.pengarah_list) ? b.pengarah_list : [];
      const ketua = (b.ketua && typeof b.ketua === 'object')
        ? b.ketua
        : (Array.isArray(b.level_2) && b.level_2[0] ? { role: b.level_2[0].role || 'KETUA TIM', nama: b.level_2[0].nama || '', nip: b.level_2[0].nip || '', jabatan_dinas: '' } : { role: 'KETUA TIM', nama: '', nip: '', jabatan_dinas: '' });
      const sekretaris = (b.sekretaris && typeof b.sekretaris === 'object')
        ? b.sekretaris
        : (Array.isArray(b.level_3) && b.level_3[0] ? { role: b.level_3[0].role || 'SEKRETARIS', nama: b.level_3[0].nama || '', nip: b.level_3[0].nip || '', jabatan_dinas: '' } : { role: 'SEKRETARIS', nama: '', nip: '', jabatan_dinas: '' });
      const anggotaList = Array.isArray(b.anggota_list) && b.anggota_list.length > 0
        ? b.anggota_list
        : (Array.isArray(b.level_4) ? b.level_4.map(n => ({ nama: n.nama || '', nip: n.nip || '', jabatan_dinas: '' })) : [{ nama: '', nip: '', jabatan_dinas: '' }]);

      return {
        pengarah_list: pengarahList,
        ketua,
        sekretaris,
        anggota_list: anggotaList,
        level_1: Array.isArray(b.level_1) && b.level_1.length > 0 ? b.level_1 : [{ role: 'Pembina / Pengarah', nama: '', nip: '' }],
        level_2: [{ role: ketua.role || 'KETUA TIM', nama: ketua.nama || '', nip: ketua.nip || '' }],
        level_3: [{ role: sekretaris.role || 'SEKRETARIS', nama: sekretaris.nama || '', nip: sekretaris.nip || '' }],
        level_4: anggotaList.map(a => ({ role: 'Anggota', nama: a.nama || '', nip: a.nip || '' }))
      };
    },

    convertMembersArrayToTableRows(membersArr) {
      const uList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
      const rows = [];
      (membersArr || []).forEach(m => {
        const nipStr = String(m.nip || '').trim();
        if (!nipStr) return;
        if (nipStr.startsWith('[TAG:')) {
          const tagLabel = (this.groupTagsOptions && this.groupTagsOptions[nipStr]) ? this.groupTagsOptions[nipStr].label : nipStr;
          rows.push({
            nama: `[GRUP] ${tagLabel}`,
            nip: nipStr,
            jabatan_dinas: 'Seluruh Personil Terkait',
            jabatan_tim: m.peran || 'Anggota',
            extra: ''
          });
        } else {
          const userObj = uList.find(u => String(u.nip).trim() === nipStr);
          rows.push({
            nama: userObj ? userObj.nama : nipStr,
            nip: nipStr,
            jabatan_dinas: userObj ? (userObj.jabatan || '-') : '-',
            jabatan_tim: m.peran || 'Anggota',
            extra: userObj ? (userObj.pangkat || '') : ''
          });
        }
      });
      return rows;
    },

    // ----------------------------------------------------
    // 1. LIFECYCLE MODAL BUILDER (1 BARIS = 1 SK)
    // ----------------------------------------------------
    openSkBuilder(doc = null) {
      this.builderStep = 1;
      this.activeLampiranIndex = 0;
      this.showKamusPlaceholder = false;
      this.duplicateSourceSkId = '';
      this.isDraggingSkWord = false;
      if (doc) {
        this.normalizeSkBuilderDoc(doc);
      } else {
        this.resetSkBuilderDoc();
      }
      this.showModalSkBuilder = true;
    },

    duplicateSkFormatFromExisting(sourceSkId) {
      const targetId = String(sourceSkId || '').trim();
      if (!targetId) return;
      const src = (this.groupedSkData || []).find(s => String(s.id) === targetId);
      if (!src) {
        if (window.showNotify) window.showNotify("Tidak Ditemukan", "Sumber SK untuk diduplikat tidak ditemukan.", "warning");
        return;
      }
      const cloned = JSON.parse(JSON.stringify(src));
      cloned.id = '';
      cloned.no_sk = '';
      cloned.link_drive = '';
      cloned.versi_aktif = 1;
      cloned.revisi_history = [];
      cloned.tgl_sk = new Date().toISOString().split('T')[0];
      if (cloned.naskah_utama && typeof cloned.naskah_utama === 'object') {
        cloned.naskah_utama.tgl_sk_teks = this.formatIsoToIndoDate(cloned.tgl_sk);
        cloned.naskah_utama.mysims_auto_request = false;
        cloned.naskah_utama.mysims_meta = { requested: false, idp: '', status: '', requested_at: '' };
      }
      this.normalizeSkBuilderDoc(cloned);
      this.activeLampiranIndex = 0;
      if (window.showNotify) {
        window.showNotify("Format SK Diduplikat! 📋", `Struktur naskah & lampiran dari "${src.judul_sk}" siap disesuaikan sebagai SK baru.`, "success");
      }
    },

    openSkBuilderFromInput() {
      let baseDoc = null;
      if (this.formSk && this.formSk.id) {
        baseDoc = (this.groupedSkData || []).find(s => s.id === this.formSk.id) || null;
      }
      const merged = baseDoc ? JSON.parse(JSON.stringify(baseDoc)) : {};
      if (this.formSk) {
        if (this.formSk.id) merged.id = this.formSk.id;
        if (this.formSk.judul_sk) merged.judul_sk = this.formSk.judul_sk;
        if (this.formSk.no_sk) merged.no_sk = this.formSk.no_sk;
        if (this.formSk.pj_sk) merged.pj_sk = this.formSk.pj_sk;
        if (this.formSk.tgl_sk) merged.tgl_sk = this.formSk.tgl_sk;
        if (this.formSk.link_drive) merged.link_drive = this.formSk.link_drive;
      }
      if (Array.isArray(this.tempMembers) && this.tempMembers.length > 0) {
        merged.members = JSON.parse(JSON.stringify(this.tempMembers));
      }

      this.normalizeSkBuilderDoc(merged);
      if (Array.isArray(this.tempMembers) && this.tempMembers.length > 0) {
        const tblLamp = this.skBuilderDoc.lampiran.find(l => l.tipe === 'tabel');
        if (tblLamp) {
          tblLamp.data = this.convertMembersArrayToTableRows(this.tempMembers);
          this.syncBaganFromLampiranTabel(true);
        }
      }

      this.showModalSkForm = false;
      this.showModalSkBuilder = true;
      if (window.showNotify) {
        window.showNotify("Data Ditransfer", "Data pokok & anggota SK berhasil dialirkan ke Smart SK Studio Builder.", "success");
      }
    },

    closeSkBuilder() {
      this.isDraggingSkWord = false;
      this.showModalSkBuilder = false;
    },

    toggleSkBuilderFullscreen() {
      this.isSkBuilderFullscreen = !this.isSkBuilderFullscreen;
    },

    resetSkBuilderDoc() {
      this.normalizeSkBuilderDoc({
        id: '',
        no_sk: '',
        judul_sk: '',
        pj_sk: 'PJ. Kesekretariatan',
        tgl_sk: new Date().toISOString().split('T')[0],
        status: 'Aktif',
        versi_aktif: 1
      });
    },

    initDefaultNaskahUtama() {
      this.resetSkBuilderDoc();
    },

    // ----------------------------------------------------
    // 2. SMART WORD (.DOCX & .DOC) IMPORTER ENGINE
    // ----------------------------------------------------
    triggerSkDocxUpload() {
      if (this.$refs.skDocxInput) {
        this.$refs.skDocxInput.value = '';
        this.$refs.skDocxInput.click();
      }
    },

    async handleSkDocxUpload(event) {
      const file = event && event.target && event.target.files ? event.target.files[0] : null;
      if (!file) return;
      await this.processSkWordFile(file);
      if (event && event.target) event.target.value = '';
    },

    async handleSkDocxDrop(event) {
      this.isDraggingSkWord = false;
      const file = event && event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
      if (!file) return;
      if (!/\.(docx|doc)$/i.test(String(file.name || ''))) {
        if (window.showNotify) {
          window.showNotify("Format Tidak Didukung", "Silakan seret file MS Word (.docx / .doc).", "warning");
        }
        return;
      }
      await this.processSkWordFile(file);
    },

    async processSkWordFile(file) {
      this.isParsingSkDocx = true;
      try {
        const arrayBuffer = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = e => resolve(e.target.result);
          reader.onerror = () => reject(new Error("Gagal membaca berkas dari perangkat."));
          reader.readAsArrayBuffer(file);
        });

        const bytes = new Uint8Array(arrayBuffer);
        const isZipDocx = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4B;
        const isOleDoc = bytes.length > 8 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0;

        let rawText = '';
        let htmlText = '';

        if (isZipDocx) {
          if (typeof mammoth === 'undefined') {
            throw new Error("Pustaka Mammoth.js belum termuat. Silakan muat ulang halaman.");
          }
          const [rawRes, htmlRes] = await Promise.all([
            mammoth.extractRawText({ arrayBuffer }),
            mammoth.convertToHtml({ arrayBuffer })
          ]);
          rawText = (rawRes && rawRes.value) ? rawRes.value : '';
          htmlText = (htmlRes && htmlRes.value) ? htmlRes.value : '';
        } else if (isOleDoc) {
          rawText = this.extractLegacyDocStream(arrayBuffer);
        } else {
          // Fallback: coba mammoth terlebih dahulu, jika gagal ekstrak teks stream
          try {
            const [rawRes, htmlRes] = await Promise.all([
              mammoth.extractRawText({ arrayBuffer }),
              mammoth.convertToHtml({ arrayBuffer })
            ]);
            rawText = (rawRes && rawRes.value) ? rawRes.value : '';
            htmlText = (htmlRes && htmlRes.value) ? htmlRes.value : '';
          } catch (e) {
            rawText = this.extractLegacyDocStream(arrayBuffer);
          }
        }

        if (!rawText || rawText.trim().length < 20) {
          throw new Error("Isi naskah tidak dapat terbaca dari berkas Word tersebut. Pastikan berkas berisi teks Keputusan SK.");
        }

        this.parseAndApplySkWordData(rawText, htmlText, file.name);
      } catch (err) {
        console.error("[Smart SK Importer Error]:", err);
        if (window.showNotify) {
          window.showNotify("Gagal Membaca Word", err.message || err.toString(), "error");
        }
      } finally {
        this.isParsingSkDocx = false;
      }
    },

    extractLegacyDocStream(arrayBuffer) {
      if (window.SkDocParser && typeof window.SkDocParser.extractLegacyDocStream === 'function') {
        return window.SkDocParser.extractLegacyDocStream(arrayBuffer);
      }
      return '';
    },

    formatDiktumSublist(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return '';
      if (lines.length === 1) return lines[0];

      const out = [];
      let mainNum = 1;
      let subAlphaIdx = -1;

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i].trim();
        if (!ln) continue;

        if (i === 0 && /:\s*$/.test(ln)) {
          out.push(ln);
          continue;
        }

        // Jika sudah memiliki penomoran eksplisit (1., a., -, •), biarkan apa adanya
        if (/^(?:\d+\.|[a-z]\.|[-•])\s+/i.test(ln)) {
          out.push(ln);
          continue;
        }

        if (subAlphaIdx >= 0) {
          const alphaChar = String.fromCharCode(97 + subAlphaIdx);
          out.push(`   ${alphaChar}. ${ln}`);
          subAlphaIdx++;
          // Jika baris diakhiri titik (bukan koma/dan/atau), kembali ke penomoran utama
          if (/\.\s*$/.test(ln) && !/(?:dan|atau)\s*$/i.test(ln)) {
            subAlphaIdx = -1;
          }
          continue;
        }

        if (/:\s*$/.test(ln)) {
          out.push(`${mainNum}. ${ln}`);
          mainNum++;
          subAlphaIdx = 0;
        } else {
          out.push(`${mainNum}. ${ln}`);
          mainNum++;
        }
      }
      return out.join('\n');
    },

    autoMatchPegawaiRow(row) {
      const uList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
      if (window.SkDocParser && typeof window.SkDocParser.autoMatchPegawaiRow === 'function') {
        return window.SkDocParser.autoMatchPegawaiRow(row, uList);
      }
      return row;
    },

    parseHtmlTablesForLampiran(htmlText) {
      const uList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
      if (window.SkDocParser && typeof window.SkDocParser.parseHtmlTablesForLampiran === 'function') {
        return window.SkDocParser.parseHtmlTablesForLampiran(htmlText, uList);
      }
      return null;
    },

    parseAndApplySkWordData(rawText, htmlText = '', fileName = '') {
      const hasCellMarkers = rawText.includes('\x07');
      const normWithBell = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\x0b/g, '\n');
      const normPlain = normWithBell.replace(/\x07+/g, '\t');

      let mainPart = normPlain;
      let lampiranPartBell = '';
      let lampiranPartPlain = '';

      const lampIdx = normPlain.search(/(?:^|\n)\s*Lampiran\s+(?:I|1)\b/i);
      if (lampIdx !== -1) {
        mainPart = normPlain.slice(0, lampIdx);
        lampiranPartPlain = normPlain.slice(lampIdx);
      }
      const lampBellIdx = normWithBell.search(/(?:^|\n)\s*Lampiran\s+(?:I|1)\b/i);
      if (lampBellIdx !== -1) {
        lampiranPartBell = normWithBell.slice(lampBellIdx);
      }

      const nu = this.skBuilderDoc.naskah_utama;

      // 1. Pejabat Pembuat SK & Nomor SK
      if (/KEPUTUSAN\s+SEKRETARIS\s+PENGADILAN\s+AGAMA\s+INDRAMAYU/i.test(mainPart)) {
        nu.pejabat_pembuat = 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU';
      } else if (/KEPUTUSAN\s+KETUA\s+PENGADILAN\s+AGAMA\s+INDRAMAYU/i.test(mainPart)) {
        nu.pejabat_pembuat = 'KETUA PENGADILAN AGAMA INDRAMAYU';
      }

      const noMatch = mainPart.match(/Nomor\s*:\s*([^\n\t]+)/i);
      if (noMatch && noMatch[1].trim()) {
        this.skBuilderDoc.no_sk = noMatch[1].trim();
        if (/\/SEK\./i.test(this.skBuilderDoc.no_sk) && !/\/KPA\./i.test(this.skBuilderDoc.no_sk)) {
          nu.pejabat_pembuat = 'SEKRETARIS PENGADILAN AGAMA INDRAMAYU';
        }
      }

      // 2. Judul SK (Tentang)
      const tentangMatch = mainPart.match(/TENTANG\s*\n+([\s\S]*?)(?=\n\s*(?:KETUA|SEKRETARIS)\s+PENGADILAN\s+AGAMA|\n\s*Membaca|\n\s*Menimbang)/i);
      if (tentangMatch && tentangMatch[1].trim()) {
        this.skBuilderDoc.judul_sk = tentangMatch[1]
          .split(/\n+/)
          .map(s => s.trim())
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .replace(/\.(pdf|docx?)$/i, '')
          .trim()
          .toUpperCase();
      }

      const splitItems = (blockText, stripPrefixRegex) => {
        if (!blockText) return [];
        return blockText
          .split(/\n+/)
          .map(l => l.replace(/^[:\s\t]+/, '').trim())
          .filter(l => l.length > 0 && l !== ':')
          .map(l => stripPrefixRegex ? l.replace(stripPrefixRegex, '').trim() : l)
          .filter(l => l.length > 0);
      };

      // 3. Membaca, Menimbang, Mengingat, Memperhatikan
      const membacaMatch = mainPart.match(/(?:^|\n)\s*Membaca\s*[:\t]*([\s\S]*?)(?=\n\s*Menimbang\b)/i);
      if (membacaMatch) {
        const items = splitItems(membacaMatch[1], /^(?:[a-z0-9]+\.|[-•])\s*/i);
        nu.membaca = items.length > 0 ? items : ['-'];
      }

      const menimbangMatch = mainPart.match(/(?:^|\n)\s*Menimbang\s*[:\t]*([\s\S]*?)(?=\n\s*Mengingat\b)/i);
      if (menimbangMatch) {
        const items = splitItems(menimbangMatch[1], /^[a-z]\.\s*/i);
        if (items.length > 0) nu.menimbang = items;
      }

      const mengingatMatch = mainPart.match(/(?:^|\n)\s*Mengingat\s*[:\t]*([\s\S]*?)(?=\n\s*(?:Memperhatikan|MEMUTUSKAN)\b)/i);
      if (mengingatMatch) {
        const items = splitItems(mengingatMatch[1], /^\d+\.\s*/);
        if (items.length > 0) nu.mengingat = items;
      }

      const memperhatikanMatch = mainPart.match(/(?:^|\n)\s*Memperhatikan\s*[:\t]*([\s\S]*?)(?=\n\s*MEMUTUSKAN\b)/i);
      if (memperhatikanMatch) {
        const items = splitItems(memperhatikanMatch[1], /^\d+\.\s*/);
        nu.memperhatikan = items.length > 0 ? items : ['-'];
      }

      // 4. Menetapkan & Diktum (Kesatu s.d. Selesai)
      const menetapkanMatch = mainPart.match(/(?:^|\n)\s*Menetapkan\s*[:\t]*([\s\S]*?)(?=\n\s*(?:KESATU|PERTAMA)\b)/i);
      if (menetapkanMatch && menetapkanMatch[1].trim()) {
        nu.menetapkan = menetapkanMatch[1]
          .split(/\n+/)
          .map(l => l.replace(/^[:\s\t]+/, '').trim())
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ');
      } else if (this.skBuilderDoc.judul_sk) {
        nu.menetapkan = `KEPUTUSAN ${nu.pejabat_pembuat} TENTANG ${this.skBuilderDoc.judul_sk}.`;
      }

      const diktumBlockMatch = mainPart.match(/\n\s*((?:KESATU|PERTAMA)\b[\s\S]*?)(?=\n\s*Ditetapkan\s+di\b|\n\s*Salinan\b|\n\s*Tembusan\b|$)/i);
      if (diktumBlockMatch) {
        const diktumRaw = diktumBlockMatch[1];
        const diktumRegex = /(?:^|\n)\s*(KESATU|PERTAMA|KEDUA|KETIGA|KEEMPAT|KELIMA|KEENAM|KETUJUH|KEDELAPAN|KESEMBILAN|KESEPULUH)\s*[:\t]*([\s\S]*?)(?=(?:\n\s*(?:KEDUA|KETIGA|KEEMPAT|KELIMA|KEENAM|KETUJUH|KEDELAPAN|KESEMBILAN|KESEPULUH)\b)|$)/gi;
        const extractedDiktum = [];
        let m;
        while ((m = diktumRegex.exec(diktumRaw)) !== null) {
          const label = m[1].trim().toUpperCase();
          const lines = m[2]
            .split(/\n+/)
            .map(l => l.replace(/^[:\s\t]+/, '').trim())
            .filter(Boolean);
          extractedDiktum.push({
            label,
            isi: this.formatDiktumSublist(lines)
          });
        }
        if (extractedDiktum.length > 0) {
          nu.diktum = extractedDiktum;
        }
      }

      // 5. Titi Mangsa, Pejabat Penandatangan & Tembusan (cari khusus dari blok Ditetapkan di ke bawah)
      const ditetapkanPos = mainPart.search(/Ditetapkan\s+di\b/i);
      const footerPart = ditetapkanPos !== -1 ? mainPart.slice(ditetapkanPos) : mainPart;

      const tempatMatch = footerPart.match(/Ditetapkan\s+di\s*[:\t]*([^\n\r]+)/i);
      if (tempatMatch && tempatMatch[1].trim()) {
        nu.tempat_sk = tempatMatch[1].trim();
      }
      const tglMatch = footerPart.match(/Pada\s+tanggal\s*[:\t]*([^\n\r]+)/i);
      if (tglMatch && tglMatch[1].trim()) {
        nu.tgl_sk_teks = this.sanitizeSkPrintField(tglMatch[1].trim(), 'tgl_teks', nu.tgl_sk_teks || '');
        const isoFromDoc = this.parseIndoDateToIso(nu.tgl_sk_teks);
        if (isoFromDoc) this.skBuilderDoc.tgl_sk = isoFromDoc;
      }

      const sigDefault = this.getDefaultSignatoryByIssuer(nu.pejabat_pembuat);
      const ttdBlockMatch = footerPart.match(/Pada\s+tanggal\s*[:\t]*[^\n]+\n+([\s\S]*?)(?=\n\s*(?:Salinan|Tembusan)\b|$)/i);
      if (ttdBlockMatch) {
        const ttdLines = ttdBlockMatch[1]
          .split(/\n+/)
          .map(l => l.replace(/[\x00-\x1F]+/g, '').trim())
          .filter(l => l && !/^M\s*E\s*M\s*U\s*T\s*U\s*S\s*K\s*A\s*N\b/i.test(l));
        if (ttdLines.length >= 1) {
          nu.pejabat.jabatan = this.sanitizeSkPrintField(ttdLines[0], 'jabatan', sigDefault.jabatan);
        }
        if (ttdLines.length >= 2) {
          const rawPejabatNama = ttdLines[ttdLines.length - 1];
          if (rawPejabatNama && rawPejabatNama.toLowerCase() !== 'noname' && !/^…|\.{3,}/.test(rawPejabatNama)) {
            nu.pejabat.nama = rawPejabatNama;
            const tempRow = { nama: rawPejabatNama, nip: '', jabatan_dinas: '' };
            this.autoMatchPegawaiRow(tempRow);
            if (tempRow.nip) nu.pejabat.nip = tempRow.nip;
          } else {
            nu.pejabat.nama = sigDefault.nama;
            nu.pejabat.nip = sigDefault.nip;
          }
        }
      }

      const tembusanMatch = mainPart.match(/(?:Salinan\s+Keputusan\s+ini\s+disampaikan\s+kepada|Tembusan)\s*[:\t]*([\s\S]*?)$/i);
      if (tembusanMatch) {
        const tItems = splitItems(tembusanMatch[1], /^\d+\.\s*/);
        if (tItems.length > 0) nu.tembusan = tItems;
      }

      // 6. Pastikan 3 Slot Lampiran Tersedia (Lampiran I: Tabel, Lampiran II: Teks Tugas, Lampiran III: Bagan Struktur)
      if (!Array.isArray(this.skBuilderDoc.lampiran) || this.skBuilderDoc.lampiran.length < 3) {
        this.skBuilderDoc.lampiran = this.createDefaultThreeLampiran(this.skBuilderDoc.judul_sk);
      }
      const lampTabel = this.skBuilderDoc.lampiran.find(l => l.tipe === 'tabel') || this.skBuilderDoc.lampiran[0];
      const lampTeks = this.skBuilderDoc.lampiran.find(l => l.tipe === 'teks') || this.skBuilderDoc.lampiran[1];
      const lampBagan = this.skBuilderDoc.lampiran.find(l => l.tipe === 'bagan_struktur') || this.skBuilderDoc.lampiran[2];

      // 6A. Ekstrak Tabel Lampiran I & Deteksi Lampiran II / III
      const lamp2PlainIdx = lampiranPartPlain.search(/(?:^|\n)\s*Lampiran\s+(?:II|2)\b/i);
      const lamp3PlainIdx = lampiranPartPlain.search(/(?:^|\n)\s*Lampiran\s+(?:III|3)\b/i);
      const hasLampiran3InWord = lamp3PlainIdx !== -1;
      const lamp2Plain = lamp2PlainIdx !== -1
        ? (lamp3PlainIdx !== -1 && lamp3PlainIdx > lamp2PlainIdx
          ? lampiranPartPlain.slice(lamp2PlainIdx, lamp3PlainIdx)
          : lampiranPartPlain.slice(lamp2PlainIdx))
        : '';
      const lamp3Plain = hasLampiran3InWord ? lampiranPartPlain.slice(lamp3PlainIdx) : '';

      const isBaganSection = (txt) => {
        if (!txt) return false;
        const head = txt.slice(0, 600);
        const hasProseMarkers = /\b(?:URAIAN\s+TUGAS|TATA\s+KELOLA|PENERIMA\s+MANFAAT|SUMBER\s+DANA|ATURAN\s+PENDISTRIBUSIAN)\b/i.test(txt) || /(?:^|\n)\s*[A-Z]\.\s+\S/.test(txt);
        if (hasProseMarkers) return false;
        if (/\bSTRUKTUR\b/i.test(head)) return true;
        return /\x07/.test(txt) && /\b(?:Pengarah|Ketua\s+Tim|Sekretaris)\b/i.test(txt);
      };

      let baganJudulFromWord = '';
      let parsedTable = this.parseHtmlTablesForLampiran(htmlText);
      if (!parsedTable && hasCellMarkers && lampiranPartBell) {
        const lamp2BellIdx = lampiranPartBell.search(/(?:^|\n)\s*Lampiran\s+(?:II|2)\b/i);
        const lamp3BellIdx = lampiranPartBell.search(/(?:^|\n)\s*Lampiran\s+(?:III|3)\b/i);
        const lamp1Bell = lamp2BellIdx !== -1 ? lampiranPartBell.slice(0, lamp2BellIdx) : lampiranPartBell;
        const lamp2Bell = lamp2BellIdx !== -1
          ? (lamp3BellIdx !== -1 && lamp3BellIdx > lamp2BellIdx
            ? lampiranPartBell.slice(lamp2BellIdx, lamp3BellIdx)
            : lampiranPartBell.slice(lamp2BellIdx))
          : '';
        const lamp3Bell = lamp3BellIdx !== -1 ? lampiranPartBell.slice(lamp3BellIdx) : '';

        const l1TitleMatch = lamp1Bell.match(/Tanggal\s*[:\t]*[^\n]+\n+([\s\S]*?)(?=\n\s*No\b)/i);
        if (l1TitleMatch && l1TitleMatch[1].trim()) {
          lampTabel.judul = this.sanitizeSkJudulText(l1TitleMatch[1]).toUpperCase();
        }

        const tableStartIdx = lamp1Bell.search(/No\.?\x07/i);
        if (tableStartIdx !== -1) {
          const tableStr = lamp1Bell.slice(tableStartIdx);
          const rawRows = tableStr.split(/\x07\x07/);
          const rows = [];
          let lastRole = 'Anggota';
          rawRows.forEach((rStr, idx) => {
            if (!rStr.includes('\x07')) return;
            const cells = rStr.split('\x07').map(c => c.replace(/^\s+|\s+$/g, ''));
            if (idx === 0) return;
            if (cells[0] === '1' && cells[1] === '2' && cells[2] === '3') return;
            if (cells.length >= 3) {
              const isNumCol = /^\d+\.?$/.test(cells[0]);
              const nama = isNumCol ? (cells[1] || '') : (cells[0] || '');
              const jabDinas = isNumCol ? (cells[2] || '') : (cells[1] || '');
              let jabTim = isNumCol ? (cells[3] || '') : (cells[2] || '');
              if (jabTim) lastRole = jabTim;
              else jabTim = lastRole;

              if (nama || jabDinas) {
                const rObj = {
                  nama: nama,
                  nip: '',
                  jabatan_dinas: jabDinas,
                  jabatan_tim: jabTim || 'Anggota',
                  extra: ''
                };
                this.autoMatchPegawaiRow(rObj);
                rows.push(rObj);
              }
            }
          });
          if (rows.length > 0) {
            lampTabel.data = rows;
          }
        }

        const baganBellCandidate = isBaganSection(lamp3Bell) ? lamp3Bell : (isBaganSection(lamp2Bell) ? lamp2Bell : '');
        if (baganBellCandidate && lampBagan) {
          const linesAfterTgl = baganBellCandidate.split(/Tanggal\s*[:\t]*[^\n]+\n+/i)[1] || '';
          const cleanLines = linesAfterTgl.split(/\n+/).map(s => s.replace(/[\x00-\x1F]+/g, '').trim()).filter(Boolean);
          const titleLines = [];
          for (const ln of cleanLines) {
            if (/^(Ketua|Pengarah|Sekretaris|Anggota)/i.test(ln)) break;
            titleLines.push(ln);
          }
          if (titleLines.length > 0) {
            baganJudulFromWord = this.sanitizeSkJudulText(titleLines.join('\n')).toUpperCase();
            lampBagan.judul = baganJudulFromWord;
          }
        }
      } else if (parsedTable) {
        lampTabel.kolom_headers = parsedTable.headers;
        lampTabel.show_extra_col = parsedTable.show_extra;
        lampTabel.data = parsedTable.rows;

        if (lampiranPartPlain) {
          const l1TitleMatch = lampiranPartPlain.match(/Tanggal\s*[:\t]*[^\n]+\n+([\s\S]*?)(?=\n\s*No\b)/i);
          if (l1TitleMatch && l1TitleMatch[1].trim()) {
            lampTabel.judul = this.sanitizeSkJudulText(l1TitleMatch[1]).toUpperCase();
          }
        }
      }

      // 6B. Ekstrak Lampiran II (Teks Uraian Tugas / Tata Kelola) dari Word atau fallback dari Diktum Tugas
      const lamp2IsBagan = isBaganSection(lamp2Plain);
      const extractedLamp2Teks = (lamp2Plain && !lamp2IsBagan)
        ? this.extractLampiranTeksFromWordSection(lamp2Plain, htmlText)
        : null;

      if (extractedLamp2Teks && extractedLamp2Teks.teks && lampTeks) {
        lampTeks.aktif = true;
        if (extractedLamp2Teks.judul) {
          lampTeks.judul = extractedLamp2Teks.judul;
        } else if (!lampTeks.judul) {
          lampTeks.judul = 'URAIAN TUGAS ' + (this.skBuilderDoc.judul_sk || 'TIM KERJA');
        }
        lampTeks.data = extractedLamp2Teks.teks;
      } else {
        const diktumTugas = nu.diktum.find(d => /mempunyai\s+tugas|bertugas|uraian\s+tugas/i.test(d.isi || ''));
        if (diktumTugas && lampTeks) {
          lampTeks.data = diktumTugas.isi;
          lampTeks.judul = 'URAIAN TUGAS ' + (this.skBuilderDoc.judul_sk || 'TIM KERJA');
          lampTeks.aktif = hasLampiran3InWord;
        }
      }

      // 6C. Sinkronkan Lampiran III (Bagan Struktur Tim) — judul & personel selalu siap, nonaktif bila Word hanya punya Lampiran I (Tabel) & Lampiran II (Teks)
      if (lampBagan) {
        lampBagan.judul = this.sanitizeBaganJudul(baganJudulFromWord || '', this.skBuilderDoc.judul_sk, lampTabel ? lampTabel.judul : '');
        lampBagan.aktif = !(extractedLamp2Teks && extractedLamp2Teks.teks && !hasLampiran3InWord && !lamp2IsBagan);
        this.syncBaganFromLampiranTabel(true);
      }

      if (window.showNotify) {
        window.showNotify(
          "Smart Import SK Berhasil! 🚀",
          `Berhasil memuat "${this.skBuilderDoc.no_sk || fileName}" (${nu.menimbang.length} Menimbang, ${nu.mengingat.length} Mengingat, ${nu.diktum.length} Diktum, & ${(lampTabel.data || []).length} Personil Tim).`,
          "success"
        );
      }
    },

    // ----------------------------------------------------
    // 3. MANIPULASI BUTIR NASKAH UTAMA (STEP 1)
    // ----------------------------------------------------
    addMembacaItem() {
      if (!Array.isArray(this.skBuilderDoc.naskah_utama.membaca)) this.skBuilderDoc.naskah_utama.membaca = [];
      this.skBuilderDoc.naskah_utama.membaca.push('');
    },
    removeMembacaItem(idx) {
      if (this.skBuilderDoc.naskah_utama.membaca.length > 1) {
        this.skBuilderDoc.naskah_utama.membaca.splice(idx, 1);
      } else {
        this.skBuilderDoc.naskah_utama.membaca = ['-'];
      }
    },
    addMenimbangItem() {
      this.skBuilderDoc.naskah_utama.menimbang.push('');
    },
    removeMenimbangItem(idx) {
      if (this.skBuilderDoc.naskah_utama.menimbang.length > 1) {
        this.skBuilderDoc.naskah_utama.menimbang.splice(idx, 1);
      }
    },
    addMengingatItem() {
      this.skBuilderDoc.naskah_utama.mengingat.push('');
    },
    removeMengingatItem(idx) {
      if (this.skBuilderDoc.naskah_utama.mengingat.length > 1) {
        this.skBuilderDoc.naskah_utama.mengingat.splice(idx, 1);
      }
    },
    addMemperhatikanItem() {
      if (!Array.isArray(this.skBuilderDoc.naskah_utama.memperhatikan)) this.skBuilderDoc.naskah_utama.memperhatikan = [];
      this.skBuilderDoc.naskah_utama.memperhatikan.push('');
    },
    removeMemperhatikanItem(idx) {
      if (this.skBuilderDoc.naskah_utama.memperhatikan.length > 1) {
        this.skBuilderDoc.naskah_utama.memperhatikan.splice(idx, 1);
      } else {
        this.skBuilderDoc.naskah_utama.memperhatikan = ['-'];
      }
    },
    addDiktumItem() {
      const labels = ['KESATU', 'KEDUA', 'KETIGA', 'KEEMPAT', 'KELIMA', 'KEENAM', 'KETUJUH', 'KEDELAPAN', 'KESEMBILAN', 'KESEPULUH'];
      const nextIdx = this.skBuilderDoc.naskah_utama.diktum.length;
      const nextLabel = labels[nextIdx] || `KE-${nextIdx + 1}`;
      this.skBuilderDoc.naskah_utama.diktum.push({ label: nextLabel, isi: '' });
    },
    removeDiktumItem(idx) {
      if (this.skBuilderDoc.naskah_utama.diktum.length > 1) {
        this.skBuilderDoc.naskah_utama.diktum.splice(idx, 1);
      }
    },
    addTembusanItem() {
      if (!Array.isArray(this.skBuilderDoc.naskah_utama.tembusan)) this.skBuilderDoc.naskah_utama.tembusan = [];
      this.skBuilderDoc.naskah_utama.tembusan.push('');
    },
    removeTembusanItem(idx) {
      if (this.skBuilderDoc.naskah_utama.tembusan.length > 1) {
        this.skBuilderDoc.naskah_utama.tembusan.splice(idx, 1);
      }
    },
    onPejabatTtdSelected() {
      const pjb = this.skBuilderDoc.naskah_utama.pejabat;
      if (!pjb || !pjb.nama) return;
      const raw = pjb.nama;
      const match = raw.match(/\(([^)]+)\)$/);
      const nip = match ? match[1].trim() : '';
      const user = (this.globalState.usersList || []).find(u => u.nip === nip || raw.includes(u.nama));
      if (user) {
        pjb.nama = user.nama;
        pjb.nip = user.nip;
      }
    },

    // ----------------------------------------------------
    // 4. MANIPULASI LAMPIRAN I, II, III (STEP 2)
    // ----------------------------------------------------
    getActiveLampiranRoman(lampIdx) {
      const list = this.skBuilderDoc.lampiran || [];
      const target = list[lampIdx];
      if (!target || target.aktif === false) return '-';
      let activeCount = 0;
      for (let i = 0; i <= lampIdx; i++) {
        if (list[i] && list[i].aktif !== false) activeCount++;
      }
      return this.toRoman(activeCount);
    },

    toggleLampiranAktif(lamp) {
      if (!lamp) return;
      lamp.aktif = lamp.aktif === false ? true : false;
    },

    copyTasksFromDiktumToLampiran2() {
      const diktums = (this.skBuilderDoc.naskah_utama && this.skBuilderDoc.naskah_utama.diktum) || [];
      const found = diktums.find(d => /tugas|wewenang|tanggung\s+jawab/i.test(d.isi || '')) || diktums[3] || diktums[1];
      if (!found || !found.isi) {
        if (window.showNotify) window.showNotify("Info Diktum", "Tidak ditemukan rincian tugas di dalam Diktum.", "warning");
        return;
      }
      const lampTeks = this.skBuilderDoc.lampiran.find(l => l.tipe === 'teks') || this.currentLampiran;
      if (lampTeks) {
        lampTeks.data = found.isi;
        lampTeks.aktif = true;
        if (window.showNotify) {
          window.showNotify("Tersalin ke Lampiran II", `Rincian tugas dari Diktum ${found.label} berhasil disalin & Lampiran II diaktifkan.`, "success");
        }
      }
    },

    syncBaganFromLampiranTabel(silent = false) {
      const lampTabel = (this.skBuilderDoc.lampiran || []).find(l => l.tipe === 'tabel');
      const lampBagan = (this.skBuilderDoc.lampiran || []).find(l => l.tipe === 'bagan_struktur');
      if (!lampTabel || !lampBagan || !Array.isArray(lampTabel.data)) return;

      const pengarahList = [];
      let ketuaObj = null;
      let sekretarisObj = null;
      const anggotaList = [];

      lampTabel.data.forEach(row => {
        const roleLow = String(row.jabatan_tim || '').toLowerCase().trim();
        const dispNama = (row.nama && row.nama.toLowerCase() !== 'noname') ? row.nama : (row.jabatan_dinas || row.nama || '');
        const entry = {
          role: (row.jabatan_tim || 'ANGGOTA').toUpperCase(),
          nama: dispNama,
          nip: row.nip || '',
          jabatan_dinas: row.jabatan_dinas || ''
        };

        if (/pengarah|pembina|pelindung|penanggung\s*jawab/.test(roleLow)) {
          pengarahList.push(entry);
        } else if (!ketuaObj && /\bketua\b/.test(roleLow)) {
          ketuaObj = {
            role: (row.jabatan_tim || 'KETUA TIM').toUpperCase(),
            nama: dispNama,
            nip: row.nip || '',
            jabatan_dinas: row.jabatan_dinas || ''
          };
        } else if (!sekretarisObj && /sekretaris|koordinator/.test(roleLow)) {
          sekretarisObj = {
            role: (row.jabatan_tim || 'SEKRETARIS').toUpperCase(),
            nama: dispNama,
            nip: row.nip || '',
            jabatan_dinas: row.jabatan_dinas || ''
          };
        } else {
          anggotaList.push({
            nama: dispNama,
            nip: row.nip || '',
            jabatan_dinas: row.jabatan_dinas || '',
            role: row.jabatan_tim || 'Anggota'
          });
        }
      });

      if (!ketuaObj) {
        ketuaObj = { role: 'KETUA TIM', nama: '', nip: '', jabatan_dinas: '' };
      }
      if (!sekretarisObj) {
        sekretarisObj = { role: 'SEKRETARIS', nama: '', nip: '', jabatan_dinas: '' };
      }
      if (anggotaList.length === 0) {
        anggotaList.push({ nama: '', nip: '', jabatan_dinas: '' });
      }

      lampBagan.data = {
        pengarah_list: pengarahList,
        ketua: ketuaObj,
        sekretaris: sekretarisObj,
        anggota_list: anggotaList,
        level_1: pengarahList.length > 0 ? pengarahList : [{ role: 'Pembina / Pengarah', nama: '', nip: '' }],
        level_2: [ketuaObj],
        level_3: [sekretarisObj],
        level_4: anggotaList.map(a => ({ role: 'Anggota', nama: a.nama, nip: a.nip }))
      };

      if (!silent && window.showNotify) {
        window.showNotify("Bagan Tersinkronisasi! 🔄", "Struktur Organisasi (Lampiran III) berhasil diperbarui otomatis dari Tabel Tim (Lampiran I).", "success");
      }
    },

    addLampiran() {
      const count = this.skBuilderDoc.lampiran.length + 1;
      this.skBuilderDoc.lampiran.push({
        id: 'lamp-' + Date.now(),
        slot_label: `Lampiran Tambahan ${count}`,
        judul: `LAMPIRAN ${this.toRoman(count)} : SUSUNAN TIM KERJA`,
        tipe: 'tabel',
        orientasi: 'portrait',
        aktif: true,
        show_extra_col: false,
        show_nip: false,
        kolom_headers: {
          no: 'No',
          nama: 'Nama',
          jabatan_dinas: 'Jabatan Dalam Dinas',
          jabatan_tim: 'Jabatan Tim',
          extra: 'Keterangan'
        },
        data: [
          { nama: '', nip: '', jabatan_dinas: '', jabatan_tim: 'Ketua Tim', extra: '' },
          { nama: '', nip: '', jabatan_dinas: '', jabatan_tim: 'Anggota', extra: '' }
        ]
      });
      this.activeLampiranIndex = this.skBuilderDoc.lampiran.length - 1;
    },

    setLampiranType(tipe) {
      if (!this.currentLampiran) return;
      this.currentLampiran.tipe = tipe;
      if (tipe === 'bagan_struktur') {
        this.currentLampiran.data = this.normalizeBaganData(this.currentLampiran.data);
        this.syncBaganFromLampiranTabel(true);
      } else if (tipe === 'tabel') {
        if (!Array.isArray(this.currentLampiran.data)) {
          this.currentLampiran.data = [
            { nama: '', nip: '', jabatan_dinas: '', jabatan_tim: 'Ketua Tim', extra: '' },
            { nama: '', nip: '', jabatan_dinas: '', jabatan_tim: 'Anggota', extra: '' }
          ];
        }
      } else if (tipe === 'teks') {
        if (typeof this.currentLampiran.data !== 'string') {
          this.currentLampiran.data = '1. Merencanakan dan menyusun program kerja kegiatan.\n2. Melaksanakan koordinasi teknis pelaksanaan tugas secara berkala.\n3. Menyusun dan menyampaikan laporan hasil pelaksanaan tugas kepada Ketua Pengadilan.';
        }
      }
    },

    removeCurrentLampiran() {
      if (this.skBuilderDoc.lampiran.length > 1) {
        this.skBuilderDoc.lampiran.splice(this.activeLampiranIndex, 1);
        if (this.activeLampiranIndex >= this.skBuilderDoc.lampiran.length) {
          this.activeLampiranIndex = Math.max(0, this.skBuilderDoc.lampiran.length - 1);
        }
      }
    },

    addLampiranTableRow() {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'tabel') return;
      if (!Array.isArray(this.currentLampiran.data)) this.currentLampiran.data = [];
      this.currentLampiran.data.push({ nama: '', nip: '', jabatan_dinas: '', jabatan_tim: 'Anggota', extra: '' });
    },

    moveLampiranRow(rIdx, direction) {
      if (!this.currentLampiran || !Array.isArray(this.currentLampiran.data)) return;
      const targetIdx = rIdx + direction;
      if (targetIdx < 0 || targetIdx >= this.currentLampiran.data.length) return;
      const item = this.currentLampiran.data.splice(rIdx, 1)[0];
      this.currentLampiran.data.splice(targetIdx, 0, item);
      this.syncBaganFromLampiranTabel(true);
    },

    setRowRole(row, role) {
      if (row) {
        row.jabatan_tim = role;
        this.syncBaganFromLampiranTabel(true);
      }
    },

    onPegawaiSelected(row) {
      if (!row || !row.nama) return;
      const raw = row.nama;
      const match = raw.match(/\(([^)]+)\)$/);
      const nip = match ? match[1].trim() : '';

      const user = (this.globalState.usersList || []).find(u => u.nip === nip || raw.includes(u.nama));
      if (user) {
        row.nip = user.nip;
        row.nama = user.nama;
        if (!row.jabatan_dinas || row.jabatan_dinas === '-' || row.jabatan_dinas.toLowerCase() === 'noname') {
          row.jabatan_dinas = user.jabatan;
        }
        if (!row.extra && user.pangkat) {
          row.extra = user.pangkat;
        }
      }
      this.syncBaganFromLampiranTabel(true);
    },

    // Manipulasi Node Bagan Struktur (Double-Border Judicial Chart)
    addBaganPengarah() {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'bagan_struktur') return;
      if (!Array.isArray(this.currentLampiran.data.pengarah_list)) this.currentLampiran.data.pengarah_list = [];
      this.currentLampiran.data.pengarah_list.push({ role: 'PENGARAH / PEMBINA', nama: '', nip: '' });
    },
    removeBaganPengarah(idx) {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'bagan_struktur') return;
      if (Array.isArray(this.currentLampiran.data.pengarah_list)) {
        this.currentLampiran.data.pengarah_list.splice(idx, 1);
      }
    },
    addBaganAnggota() {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'bagan_struktur') return;
      if (!Array.isArray(this.currentLampiran.data.anggota_list)) this.currentLampiran.data.anggota_list = [];
      this.currentLampiran.data.anggota_list.push({ nama: '', nip: '', jabatan_dinas: '' });
    },
    removeBaganAnggota(idx) {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'bagan_struktur') return;
      if (Array.isArray(this.currentLampiran.data.anggota_list) && this.currentLampiran.data.anggota_list.length > 1) {
        this.currentLampiran.data.anggota_list.splice(idx, 1);
      }
    },
    onTreeNodeSelected(node) {
      if (!node || !node.nama) return;
      const raw = node.nama;
      const match = raw.match(/\(([^)]+)\)$/);
      const nip = match ? match[1].trim() : '';
      const user = (this.globalState.usersList || []).find(u => u.nip === nip || raw.includes(u.nama));
      if (user) {
        node.nip = user.nip;
        node.nama = user.nama;
        if (!node.jabatan_dinas) node.jabatan_dinas = user.jabatan || '';
      }
    },

    // Ekstraksi Lampiran Teks (Lampiran II) dari potongan Word .doc/.docx
    extractLampiranTeksFromWordSection(lampRaw, htmlText = '') {
      let sourceLines = [];
      let rawStr = String(lampRaw || '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/\x0b/g, '\n')
        .replace(/\x07+/g, '\t')
        .replace(/[\x00-\x08\x0c-\x1f]/g, '');

      // Bila tersedia HTML hasil Mammoth (.docx) yang memuat Lampiran II, ekstrak tag <p>/<li>/<strong>
      if (htmlText && /Lampiran\s+(?:II|2)\b/i.test(htmlText) && typeof DOMParser !== 'undefined') {
        try {
          const dom = new DOMParser().parseFromString(htmlText, 'text/html');
          const nodes = Array.from(dom.body ? dom.body.querySelectorAll('p, h1, h2, h3, h4, li, tr') : []);
          let inLamp2 = false;
          const htmlLines = [];
          for (const el of nodes) {
            const tag = el.tagName;
            if (tag === 'P' && el.closest('li')) continue;
            const textRaw = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!textRaw) continue;
            if (!inLamp2) {
              if (/^Lampiran\s+(?:II|2)\b/i.test(textRaw)) inLamp2 = true;
              continue;
            }
            if (/^Lampiran\s+(?:III|3)\b/i.test(textRaw)) break;
            if (tag === 'LI') {
              const parentOl = el.parentElement && el.parentElement.tagName === 'OL';
              const idxInList = el.parentElement ? Array.from(el.parentElement.children).indexOf(el) + 1 : 1;
              const prefix = parentOl ? `${idxInList}. ` : '• ';
              htmlLines.push(prefix + textRaw);
            } else {
              htmlLines.push(textRaw);
            }
          }
          if (htmlLines.length > 3) {
            sourceLines = htmlLines;
          }
        } catch (eDom) {}
      }

      if (sourceLines.length === 0) {
        const afterTgl = rawStr.split(/Tanggal\s*[:\t]*[^\n]+/i)[1] || rawStr.replace(/^\s*Lampiran\s+(?:II|2)[^\n]*\n*/i, '');
        sourceLines = afterTgl.split('\n');
      }

      // Hilangkan blok tanda tangan & tembusan di ekor dokumen
      const cleaned = [];
      for (const rawLine of sourceLines) {
        const ln = String(rawLine || '').replace(/\[SHAPE\]/gi, '').replace(/\s+$/g, '');
        const trimmed = ln.trim();
        if (!trimmed) {
          cleaned.push('');
          continue;
        }
        if (/^(?:Salinan\s+Keputusan\s+ini|Tembusan)\b/i.test(trimmed)) break;
        if (/^(?:Ketua|Sekretaris)\s*,?\s*$/i.test(trimmed)) break;
        if (/^Ditetapkan\s+di\b/i.test(trimmed)) break;
        cleaned.push(ln);
      }

      // Hapus baris kosong di awal & akhir
      while (cleaned.length && !cleaned[0].trim()) cleaned.shift();
      while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
      if (cleaned.length === 0) return null;

      // Pisahkan judul Lampiran (baris ALL-CAPS di awal sebelum sub-bagian / kalimat isi)
      const titleLines = [];
      let bodyStartIdx = 0;
      for (let i = 0; i < cleaned.length; i++) {
        const t = cleaned[i].trim();
        if (!t) {
          if (titleLines.length > 0) {
            bodyStartIdx = i + 1;
            break;
          }
          continue;
        }
        const isAllCaps = /[A-Z]/.test(t) && !/[a-z]/.test(t) && t.length < 90 && !/\t/.test(t) && !/^[A-Z]\.\s+/.test(t);
        if (isAllCaps && titleLines.length < 4) {
          titleLines.push(t);
          bodyStartIdx = i + 1;
        } else {
          if (titleLines.length === 0) bodyStartIdx = i;
          break;
        }
      }

      const bodyLines = cleaned.slice(bodyStartIdx);
      while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
      while (bodyLines.length && !bodyLines[bodyLines.length - 1].trim()) bodyLines.pop();
      if (bodyLines.length === 0) return null;

      const hasExplicitSections = bodyLines.some(l => /^\s*[A-Z]\.\s+\S/.test(l));
      let normalizedBodyLines;
      if (hasExplicitSections) {
        normalizedBodyLines = bodyLines.map(l => l.trim() ? l.replace(/^\s+/, '') : '');
      } else {
        // Rekonstruksi struktur A./B./C., 1./2., dan • pada .doc yang kehilangan auto-numbering PAPX
        normalizedBodyLines = [];
        let secIdx = 0;
        let inListMode = false;
        let lastWasKv = false;
        let listNum = 0;
        const nextNonEmpty = (fromIdx) => {
          for (let j = fromIdx + 1; j < bodyLines.length; j++) {
            const nt = bodyLines[j].trim();
            if (nt) return nt;
          }
          return '';
        };
        const isKvLine = (s) => /\t+\s*:\s*\S/.test(s) || /:\s*Rp\.?\s*\d/i.test(s);
        const isColonIntroLine = (s) => /(?::|sebagai\s+berikut\.?|yang\s+perlu\s+diperhatikan\.?)\s*$/i.test(s) && !isKvLine(s);
        const isShortHeading = (s) => s.length < 68 && !/[.,;:]$/.test(s) && !/\t/.test(s) && !/^(?:\d+\.|[a-z]\.|[•●\-])\s+/i.test(s);

        for (let i = 0; i < bodyLines.length; i++) {
          const line = bodyLines[i];
          const t = line.trim();
          if (!t) {
            inListMode = false;
            lastWasKv = false;
            if (normalizedBodyLines.length && normalizedBodyLines[normalizedBodyLines.length - 1] !== '') {
              normalizedBodyLines.push('');
            }
            continue;
          }
          const nxt = nextNonEmpty(i);
          const alreadyMarked = /^(?:\d+\.|[a-z]\.|[•●\-])\s+/i.test(t);

          if (!alreadyMarked && isShortHeading(t) && !isKvLine(t)) {
            if (nxt && isKvLine(nxt)) {
              normalizedBodyLines.push(`• **${t}**`);
              inListMode = true;
              lastWasKv = false;
              listNum = 0;
              continue;
            }
            if (!inListMode && nxt && !/^[A-Z][^:\t]{2,35}:\s+\S/.test(t)) {
              const secChar = String.fromCharCode(65 + secIdx);
              secIdx++;
              if (normalizedBodyLines.length && normalizedBodyLines[normalizedBodyLines.length - 1] !== '') {
                normalizedBodyLines.push('');
              }
              normalizedBodyLines.push(`${secChar}. ${t}`);
              inListMode = false;
              lastWasKv = false;
              listNum = 0;
              continue;
            }
          }

          if (isKvLine(t)) {
            listNum++;
            const kvNorm = t.replace(/\s*\t+\s*:\s*/, '\t: ');
            normalizedBodyLines.push(alreadyMarked ? kvNorm : `${listNum}. ${kvNorm}`);
            inListMode = true;
            lastWasKv = true;
            continue;
          }

          if (/^[A-Z][^:\t]{1,35}:\s+\S/.test(t) && !isColonIntroLine(t)) {
            listNum++;
            normalizedBodyLines.push(alreadyMarked ? t : `${listNum}. ${t}`);
            inListMode = true;
            lastWasKv = false;
            continue;
          }

          if (isColonIntroLine(t)) {
            normalizedBodyLines.push(t);
            inListMode = true;
            lastWasKv = false;
            listNum = 0;
            continue;
          }

          if (inListMode && !lastWasKv && !alreadyMarked && t.length < 480 && !/^Dana\s+Sosial\s+tersebut\b/i.test(t)) {
            listNum++;
            normalizedBodyLines.push(`${listNum}. ${t}`);
          } else {
            inListMode = false;
            lastWasKv = false;
            listNum = 0;
            normalizedBodyLines.push(t);
          }
        }
      }

      const judulFormatted = titleLines.length > 0 ? this.sanitizeSkJudulText(titleLines.join('\n')).toUpperCase() : '';
      return {
        judul: judulFormatted,
        teks: normalizedBodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
      };
    },

    parseInlineBoldSegments(text) {
      const str = String(text === null || text === undefined ? '' : text);
      if (!str) return [];
      const parts = str.split(/(\*\*[^*\r\n]+?\*\*)/g);
      const out = [];
      parts.forEach((p) => {
        if (!p) return;
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
          out.push({ text: p.slice(2, -2), bold: true });
        } else {
          out.push({ text: p, bold: false });
        }
      });
      return out.length > 0 ? out : [{ text: str, bold: false }];
    },

    parseLampiranTeksBlocks(rawText) {
      const lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
      const blocks = [];
      let inSection = false;
      let underBullet = false;

      const stripOuterBold = (s) => {
        const t = String(s || '').trim();
        return (t.startsWith('**') && t.endsWith('**') && t.length > 4 && t.indexOf('**', 2) === t.length - 2)
          ? t.slice(2, -2).trim()
          : t;
      };

      const matchKvRow = (line) => {
        const mTab = line.match(/^(\s*)((?:\d+\.|[a-z]\.|[•●\-])\s+)?(.+?)(?:\t+| {2,}):\s*(.*)$/);
        if (mTab) return { indentLen: (mTab[1] || '').length, marker: (mTab[2] || '').trim(), label: mTab[3].trim(), value: mTab[4].trim() };
        const mRp = line.match(/^(\s*)((?:\d+\.|[a-z]\.|[•●\-])\s+)?(.+?)\s*:\s*(Rp\.?\s*[\d.,-]+.*)$/i);
        if (mRp) return { indentLen: (mRp[1] || '').length, marker: (mRp[2] || '').trim(), label: mRp[3].trim(), value: mRp[4].trim() };
        return null;
      };

      const flushKvIfAny = () => {};
      let activeKvBlock = null;

      lines.forEach((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          activeKvBlock = null;
          if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer' && blocks[blocks.length - 1].type !== 'section') {
            blocks.push({ type: 'spacer' });
          }
          return;
        }

        // 1. Sub-Bab Utama: A. Uraian Jabatan Tim
        const mSec = trimmed.match(/^(?:\*\*)?([A-Z])\.\s+(.+?)(?:\*\*)?$/);
        if (mSec) {
          activeKvBlock = null;
          inSection = true;
          underBullet = false;
          blocks.push({
            type: 'section',
            marker: mSec[1] + '.',
            title: stripOuterBold(mSec[2])
          });
          return;
        }

        // 2. Baris Tabel Nilai / Titik Dua sejajar (: Rp. 100.000,-)
        const kv = matchKvRow(rawLine);
        if (kv) {
          const indentLevel = underBullet ? 2 : (inSection ? 1 : 0);
          if (!activeKvBlock || activeKvBlock.indent !== indentLevel) {
            activeKvBlock = { type: 'kv_table', indent: indentLevel, rows: [] };
            blocks.push(activeKvBlock);
          }
          activeKvBlock.rows.push({
            marker: kv.marker,
            labelSegments: this.parseInlineBoldSegments(kv.label),
            valueSegments: this.parseInlineBoldSegments(kv.value)
          });
          return;
        }

        activeKvBlock = null;

        // 3. Bullet Sub-Judul: • Hakim/Pegawai/...
        const mBullet = rawLine.match(/^(\s*)[•●]\s+(.+)$/);
        if (mBullet) {
          underBullet = true;
          const rawContent = mBullet[2].trim();
          const hasExplicitBold = /\*\*[^*]+\*\*/.test(rawContent);
          const nextNonEmpty = lines.slice(idx + 1).find(l => l.trim() !== '') || '';
          const nextIsSubList = /^\s*(?:\d+\.|[a-z]\.)\s+/.test(nextNonEmpty) || Boolean(matchKvRow(nextNonEmpty));
          const normalizedContent = (!hasExplicitBold && nextIsSubList) ? `**${rawContent}**` : rawContent;
          blocks.push({
            type: 'bullet',
            indent: inSection ? 1 : 0,
            segments: this.parseInlineBoldSegments(normalizedContent)
          });
          return;
        }

        // 4. Item Bernomor / Abjad: 1. ... atau a. ...
        const mList = rawLine.match(/^(\s*)(\d+\.|[a-z]\.)\s+(.+)$/);
        if (mList) {
          const isAlpha = /^[a-z]\.$/.test(mList[2]);
          const hasLeadingSpace = (mList[1] || '').length >= 2;
          const indentLevel = (underBullet || isAlpha || hasLeadingSpace) ? 2 : (inSection ? 1 : 0);
          blocks.push({
            type: 'list',
            marker: mList[2],
            indent: indentLevel,
            segments: this.parseInlineBoldSegments(mList[3].trim())
          });
          return;
        }

        // 5. Paragraf Narasi Biasa
        underBullet = false;
        blocks.push({
          type: 'paragraph',
          indent: inSection ? 1 : 0,
          segments: this.parseInlineBoldSegments(trimmed)
        });
      });

      while (blocks.length && blocks[blocks.length - 1].type === 'spacer') blocks.pop();
      flushKvIfAny();
      return blocks;
    },

    renderLampiranTeksHtml(rawText, opts = {}) {
      const forWord = Boolean(opts && opts.forWord);
      const blocks = this.parseLampiranTeksBlocks(rawText);
      const esc = (v) => this.escapeHtmlSkClient(v);
      const renderSegs = (segs) => (segs || []).map(s => s.bold ? `<strong>${esc(s.text)}</strong>` : esc(s.text)).join('');

      if (!blocks.length) {
        return `<div style="font-size:10.5pt;line-height:1.5;">${esc(rawText || 'Belum ada uraian tugas tertulis.')}</div>`;
      }

      const indentMargin = (lvl) => (lvl === 2 ? '32pt' : (lvl === 1 ? '16pt' : '0'));
      let html = '<div style="font-size:10.5pt;line-height:1.45;">';
      blocks.forEach((b) => {
        if (b.type === 'spacer') {
          html += forWord ? '<p style="margin:0;line-height:6pt;font-size:6pt;">&nbsp;</p>' : '<div style="height:6pt;"></div>';
        } else if (b.type === 'section') {
          html += forWord
            ? `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:8pt;margin-bottom:2pt;page-break-inside:avoid;font-size:10.5pt;"><tr><td valign="top" style="width:18pt;font-weight:bold;vertical-align:top;font-size:10.5pt;">${esc(b.marker)}</td><td valign="top" style="font-weight:bold;vertical-align:top;font-size:10.5pt;">${esc(b.title)}</td></tr></table>`
            : `<table style="width:100%;border-collapse:collapse;margin-top:8pt;margin-bottom:2pt;page-break-inside:avoid;"><tr><td style="width:16pt;font-weight:bold;vertical-align:top;">${esc(b.marker)}</td><td style="font-weight:bold;vertical-align:top;">${esc(b.title)}</td></tr></table>`;
        } else if (b.type === 'bullet') {
          const ml = indentMargin(b.indent);
          if (forWord) {
            const leadCell = ml !== '0' ? `<td valign="top" style="width:${ml};font-size:10.5pt;"></td>` : '';
            html += `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:4pt;margin-bottom:2pt;font-size:10.5pt;"><tr>${leadCell}<td valign="top" style="width:14pt;vertical-align:top;font-weight:bold;font-size:10.5pt;">&bull;</td><td valign="top" align="justify" style="vertical-align:top;text-align:justify;font-size:10.5pt;">${renderSegs(b.segments)}</td></tr></table>`;
          } else {
            html += `<table style="width:calc(100% - ${ml});border-collapse:collapse;margin-top:4pt;margin-bottom:2pt;margin-left:${ml};"><tr><td style="width:13pt;vertical-align:top;font-weight:bold;">&bull;</td><td style="vertical-align:top;text-align:justify;">${renderSegs(b.segments)}</td></tr></table>`;
          }
        } else if (b.type === 'list') {
          const ml = indentMargin(b.indent);
          if (forWord) {
            const leadCell = ml !== '0' ? `<td valign="top" style="width:${ml};font-size:10.5pt;"></td>` : '';
            html += `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-bottom:1.5pt;font-size:10.5pt;"><tr>${leadCell}<td valign="top" style="width:18pt;vertical-align:top;font-size:10.5pt;">${esc(b.marker)}</td><td valign="top" align="justify" style="vertical-align:top;text-align:justify;font-size:10.5pt;">${renderSegs(b.segments)}</td></tr></table>`;
          } else {
            html += `<table style="width:calc(100% - ${ml});border-collapse:collapse;margin-bottom:1.5pt;margin-left:${ml};"><tr><td style="width:16pt;vertical-align:top;">${esc(b.marker)}</td><td style="vertical-align:top;text-align:justify;">${renderSegs(b.segments)}</td></tr></table>`;
          }
        } else if (b.type === 'kv_table') {
          const ml = indentMargin(b.indent);
          if (forWord) {
            const leadCell = ml !== '0' ? `<td valign="top" style="width:${ml};font-size:10.5pt;"></td>` : '';
            html += `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:2pt;margin-bottom:3pt;font-size:10.5pt;">`;
            b.rows.forEach((r) => {
              html += `<tr style="page-break-inside:avoid;">` +
                leadCell +
                (r.marker ? `<td valign="top" style="width:18pt;vertical-align:top;font-size:10.5pt;">${esc(r.marker)}</td>` : '') +
                `<td valign="top" style="width:52%;vertical-align:top;padding-right:6pt;font-size:10.5pt;">${renderSegs(r.labelSegments)}</td>` +
                `<td valign="top" align="center" style="width:10pt;vertical-align:top;text-align:center;font-size:10.5pt;">:</td>` +
                `<td valign="top" nowrap="nowrap" style="vertical-align:top;white-space:nowrap;font-size:10.5pt;">${renderSegs(r.valueSegments)}</td>` +
              `</tr>`;
            });
            html += '</table>';
          } else {
            html += `<table style="width:calc(100% - ${ml});margin-left:${ml};border-collapse:collapse;margin-top:2pt;margin-bottom:3pt;">`;
            b.rows.forEach((r) => {
              html += `<tr style="page-break-inside:avoid;">` +
                (r.marker ? `<td style="width:16pt;vertical-align:top;">${esc(r.marker)}</td>` : '') +
                `<td style="width:52%;vertical-align:top;padding-right:6pt;">${renderSegs(r.labelSegments)}</td>` +
                `<td style="width:10pt;vertical-align:top;text-align:center;">:</td>` +
                `<td style="vertical-align:top;white-space:nowrap;">${renderSegs(r.valueSegments)}</td>` +
              `</tr>`;
            });
            html += '</table>';
          }
        } else if (b.type === 'paragraph') {
          const ml = indentMargin(b.indent);
          html += forWord
            ? `<p align="justify" style="margin:0 0 3pt ${ml};text-align:justify;font-size:10.5pt;line-height:1.45;">${renderSegs(b.segments)}</p>`
            : `<div style="margin-left:${ml};margin-bottom:3pt;text-align:justify;">${renderSegs(b.segments)}</div>`;
        }
      });
      html += '</div>';
      return html;
    },

    // Format Cepat Editor Teks (Lampiran II)
    insertJobdescTemplate() {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'teks') return;
      const template = "1. Merencanakan dan menyusun program kerja kegiatan tahun berjalan.\n2. Melaksanakan koordinasi teknis dengan unit kerja terkait secara berkala.\n3. Menyusun evaluasi dan tindak lanjut atas kendala operasional yang ditemukan.\n4. Melaporkan hasil pelaksanaan tugas secara tertulis kepada Ketua Pengadilan Agama Indramayu.";
      this.currentLampiran.data = this.currentLampiran.data ? (this.currentLampiran.data + "\n\n" + template) : template;
    },

    insertTextBullet(type) {
      if (!this.currentLampiran || this.currentLampiran.tipe !== 'teks') return;
      const cur = String(this.currentLampiran.data || '');
      if (type === 'section') {
        const matches = cur.match(/(?:^|\n)\s*([A-Z])\.\s+/g) || [];
        const nextChar = String.fromCharCode(65 + Math.min(matches.length, 25));
        this.currentLampiran.data = cur ? `${cur.replace(/\s+$/, '')}\n\n${nextChar}. Judul Bagian` : `${nextChar}. Judul Bagian`;
        return;
      }
      if (type === 'kv') {
        this.currentLampiran.data = cur ? `${cur.replace(/\s+$/, '')}\n1. Uraian\t: Rp. 0,-` : `1. Uraian\t: Rp. 0,-`;
        return;
      }
      if (type === 'bold') {
        this.currentLampiran.data = cur ? `${cur} **teks tebal**` : `**teks tebal**`;
        return;
      }
      let bullet = "• **Sub Judul**";
      if (type === 'number') bullet = "1. ";
      if (type === 'alpha') bullet = "a. ";
      if (type === 'bullet') bullet = "• **Sub Judul**";
      this.currentLampiran.data = cur ? (cur.replace(/\s+$/, '') + "\n" + bullet) : bullet;
    },

    toRoman(num) {
      const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
      return roman[(num - 1)] || num;
    },

    escapeHtmlSkClient(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    },

    buildSkPrintableHtml(opts = {}) {
      const mode = opts.mode || 'print';
      const isWord = mode === 'word';
      const doc = this.skBuilderDoc || {};
      const nu = doc.naskah_utama || {};
      const issuer = this.computedIssuerMeta || this.resolveIssuerMeta(nu.pejabat_pembuat, doc.no_sk, nu.pejabat_penerbit_kode);

      const esc = (v) => this.escapeHtmlSkClient(v);
      const pejabatUpper = String(nu.pejabat_pembuat || issuer.upper).trim();
      const noSkStr = String(doc.no_sk || '').trim() || this.computedNomorSkPreview || '....................';
      const judulClean = this.sanitizeSkJudulText(doc.judul_sk || '[JUDUL KEPUTUSAN]').replace(/\n+/g, ' ').trim() || '[JUDUL KEPUTUSAN]';
      const judulLines = this.splitSkJudulLines(doc.judul_sk || '[JUDUL KEPUTUSAN]');
      const judulHtml = judulLines.map(line => esc(line)).join('<br>');
      const tempatSk = String(nu.tempat_sk || 'Indramayu').trim();
      const tglIndo = this.sanitizeSkPrintField(this.computedTglSkIndo, 'tgl_teks', this.formatIsoToIndoDate(doc.tgl_sk)) || '....................';
      const pjTtd = nu.pejabat || {};
      const jabTtd = this.sanitizeSkPrintField(pjTtd.jabatan, 'jabatan', issuer.jabatanTtd || 'Ketua,');
      const namaTtd = String(pjTtd.nama || '-').trim();
      const nipTtd = String(pjTtd.nip || '').trim();
      const showTtdNip = issuer.kode !== 'ketua' && !/^ketua\b/i.test(jabTtd);
      const ttdNipHtml = (showTtdNip && nipTtd)
        ? (isWord ? `<p style="margin:0;font-size:10pt;">NIP. ${esc(nipTtd)}</p>` : `<div style="font-size:10pt;">NIP. ${esc(nipTtd)}</div>`)
        : '';

      const originUrl = (typeof location !== 'undefined' && location.origin && location.protocol && location.protocol.startsWith('http')) ? location.origin : '';
      const bwLogoUrl = originUrl ? (originUrl + '/img/logo_pa_indramayu_bw.png') : '';
      const fallbackLogoUrl = originUrl ? (originUrl + '/img/Logo_PA_Imy.png') : '';
      const wordLogoSrc = opts.logoSrc || bwLogoUrl;
      const logoHtml = isWord
        ? (wordLogoSrc ? `<p align="center" style="margin:0;text-align:center;"><img src="${esc(wordLogoSrc)}" width="94" height="115" style="width:25mm;height:30.5mm;" alt="Logo PA" /></p>` : '')
        : ((mode === 'print' && bwLogoUrl)
          ? `<img src="${esc(bwLogoUrl)}" onerror="this.onerror=null;this.src='${esc(fallbackLogoUrl)}';this.style.filter='grayscale(100%) contrast(1.25)';" alt="Logo PA" style="width:25mm;height:30.5mm;object-fit:contain;display:block;margin:0 auto;" />`
          : '');

      const renderList = (arr, listMode, rowOpts) => {
        const clean = (Array.isArray(arr) ? arr : []).filter(x => String(x || '').trim() !== '');
        if (!clean.length) return '';
        const rowPb = (rowOpts && rowOpts.tight) ? '0px' : '3px';
        let s = '<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">';
        clean.forEach((v, idx) => {
          let mark = '';
          if (listMode === 'alpha') mark = String.fromCharCode(97 + idx) + '.';
          else if (listMode === 'num_always' || clean.length > 1) mark = (idx + 1) + '.';
          s += `<tr>${mark ? `<td valign="top" style="width:22px;vertical-align:top;padding:0 4px ${rowPb} 0;">${mark}</td>` : ''}<td valign="top" align="justify" style="vertical-align:top;text-align:justify;padding:0 0 ${rowPb} 0;">${esc(v)}</td></tr>`;
        });
        return s + '</table>';
      };

      const membacaArr = (Array.isArray(nu.membaca) ? nu.membaca : []).filter(x => { const t = String(x || '').trim(); return t && t !== '-'; });
      const menimbangArr = Array.isArray(nu.menimbang) ? nu.menimbang : [];
      const mengingatArr = Array.isArray(nu.mengingat) ? nu.mengingat : [];
      const memperhatikanArr = (Array.isArray(nu.memperhatikan) ? nu.memperhatikan : []).filter(x => { const t = String(x || '').trim(); return t && t !== '-'; });
      const diktumArr = Array.isArray(nu.diktum) ? nu.diktum : [];
      const tembusanArr = (Array.isArray(nu.tembusan) ? nu.tembusan : []).filter(x => String(x || '').trim() !== '');
      const menetapkanStr = this.computedMenetapkanText || (`KEPUTUSAN ${pejabatUpper} TENTANG ${judulClean}.`).toUpperCase();

      let rowsHtml = '';
      if (isWord) {
        const pushFlatItems = (lbl, arr, listMode) => {
          const clean = (Array.isArray(arr) ? arr : []).filter(x => String(x || '').trim() !== '');
          if (!clean.length) return;
          clean.forEach((val, idx) => {
            const isLast = idx === clean.length - 1;
            const pb = isLast ? '12pt' : '3pt';
            let mark = '';
            if (listMode === 'alpha') mark = String.fromCharCode(97 + idx) + '.';
            else if (listMode === 'num_always' || clean.length > 1) mark = (idx + 1) + '.';
            const col1 = idx === 0 ? esc(lbl) : '';
            const col2 = idx === 0 ? ':' : '';
            const contentCells = mark
              ? `<td valign="top" style="width:0.7cm;vertical-align:top;font-size:12pt;padding:0 2pt ${pb} 0;">${mark}</td><td valign="top" align="justify" style="vertical-align:top;text-align:justify;font-size:12pt;padding:0 0 ${pb} 0;">${esc(val)}</td>`
              : `<td colspan="2" valign="top" align="justify" style="vertical-align:top;text-align:justify;font-size:12pt;padding:0 0 ${pb} 0;">${esc(val)}</td>`;
            rowsHtml += `<tr><td valign="top" style="width:3.25cm;vertical-align:top;font-size:12pt;padding:0 0 ${pb} 0;">${col1}</td><td valign="top" align="center" style="width:0.45cm;vertical-align:top;text-align:center;font-size:12pt;padding:0 0 ${pb} 0;">${col2}</td>${contentCells}</tr>`;
          });
        };
        const pushFlatRow = (lbl, valHtml, bVal) => {
          rowsHtml += `<tr><td valign="top" style="width:3.25cm;vertical-align:top;font-size:12pt;padding:0 0 12pt 0;">${esc(lbl)}</td><td valign="top" align="center" style="width:0.45cm;vertical-align:top;text-align:center;font-size:12pt;padding:0 0 12pt 0;">:</td><td colspan="2" valign="top" align="justify" style="vertical-align:top;text-align:justify;font-size:12pt;padding:0 0 12pt 0;${bVal ? 'font-weight:bold;text-transform:uppercase;' : ''}">${valHtml}</td></tr>`;
        };
        if (membacaArr.length) pushFlatItems('Membaca', membacaArr, 'num_auto');
        if (menimbangArr.length) pushFlatItems('Menimbang', menimbangArr, 'alpha');
        if (mengingatArr.length) pushFlatItems('Mengingat', mengingatArr, 'num_always');
        if (memperhatikanArr.length) pushFlatItems('Memperhatikan', memperhatikanArr, 'num_auto');
        rowsHtml += '<tr><td colspan="4" align="center" style="text-align:center;font-weight:bold;letter-spacing:3px;font-size:12pt;padding:14pt 0 14pt 0;">MEMUTUSKAN :</td></tr>';
        pushFlatRow('Menetapkan', esc(menetapkanStr), true);
        diktumArr.forEach(d => {
          if (!d) return;
          pushFlatRow(d.label || 'KESATU', esc(d.isi || '').replace(/\n/g, '<br>'), false);
        });
      } else {
        const pushRow = (lbl, valHtml, bLbl, bVal) => {
          rowsHtml += `<tr><td style="width:118px;vertical-align:top;padding:0 0 12pt 0;${bLbl ? 'font-weight:bold;' : ''}">${esc(lbl)}</td><td style="width:14px;vertical-align:top;text-align:center;padding:0 0 12pt 0;">:</td><td style="vertical-align:top;text-align:justify;padding:0 0 12pt 0;${bVal ? 'font-weight:bold;text-transform:uppercase;' : ''}">${valHtml}</td></tr>`;
        };
        if (membacaArr.length) pushRow('Membaca', renderList(membacaArr, 'num_auto'), false, false);
        if (menimbangArr.length) pushRow('Menimbang', renderList(menimbangArr, 'alpha'), false, false);
        if (mengingatArr.length) pushRow('Mengingat', renderList(mengingatArr, 'num_always'), false, false);
        if (memperhatikanArr.length) pushRow('Memperhatikan', renderList(memperhatikanArr, 'num_auto'), false, false);
        rowsHtml += '<tr><td colspan="3" style="text-align:center;font-weight:bold;letter-spacing:3px;padding:14pt 0 14pt 0;">MEMUTUSKAN :</td></tr>';
        pushRow('Menetapkan', esc(menetapkanStr), false, true);
        diktumArr.forEach(d => {
          if (!d) return;
          pushRow(d.label || 'KESATU', esc(d.isi || '').replace(/\n/g, '<br>'), false, false);
        });
      }

      const ttdMainHtml = isWord
        ? `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:42pt;page-break-inside:avoid;font-size:12pt;"><tr><td style="width:52%;"></td><td valign="top" style="width:48%;vertical-align:top;font-size:12pt;"><table cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;font-size:12pt;"><tr><td nowrap="nowrap" valign="top" style="width:3.1cm;white-space:nowrap;vertical-align:top;font-size:12pt;padding:1pt 0;">Ditetapkan di</td><td valign="top" align="center" style="width:0.4cm;text-align:center;vertical-align:top;font-size:12pt;padding:1pt 0;">:</td><td nowrap="nowrap" valign="top" style="white-space:nowrap;vertical-align:top;font-size:12pt;padding:1pt 0;">${esc(tempatSk)}</td></tr><tr><td nowrap="nowrap" valign="top" style="white-space:nowrap;vertical-align:top;font-size:12pt;padding:1pt 0 3pt 0;border-bottom:1pt solid #000000;">Pada tanggal</td><td valign="top" align="center" style="text-align:center;vertical-align:top;font-size:12pt;padding:1pt 0 3pt 0;border-bottom:1pt solid #000000;">:</td><td nowrap="nowrap" valign="top" style="white-space:nowrap;vertical-align:top;font-size:12pt;padding:1pt 0 3pt 0;border-bottom:1pt solid #000000;">${esc(tglIndo)}</td></tr></table><p style="margin:4pt 0 0 0;mso-margin-top-alt:4pt;font-weight:bold;font-size:12pt;">${esc(jabTtd)}</p><p style="margin:60pt 0 0 0;mso-margin-top-alt:60pt;font-weight:bold;font-size:12pt;">${esc(namaTtd)}</p>${ttdNipHtml}</td></tr></table>`
        : `<table style="width:100%;border-collapse:collapse;margin-top:42pt;page-break-inside:avoid;"><tr><td></td><td style="width:270px;vertical-align:top;"><div style="display:inline-block;border-bottom:1px solid #000;padding-bottom:4px;"><table style="border-collapse:collapse;"><tr><td style="width:105px;white-space:nowrap;vertical-align:top;padding:1px 0;">Ditetapkan di</td><td style="width:12px;text-align:center;vertical-align:top;padding:1px 0;">:</td><td style="white-space:nowrap;vertical-align:top;padding:1px 0;">${esc(tempatSk)}</td></tr><tr><td style="white-space:nowrap;vertical-align:top;padding:1px 0;">Pada tanggal</td><td style="text-align:center;vertical-align:top;padding:1px 0;">:</td><td style="white-space:nowrap;vertical-align:top;padding:1px 0;">${esc(tglIndo)}</td></tr></table></div><div style="font-weight:bold;margin-top:4pt;">${esc(jabTtd)}</div><div style="height:60pt;"></div><div style="font-weight:bold;">${esc(namaTtd)}</div>${ttdNipHtml}</td></tr></table>`;

      const tembusanHtml = tembusanArr.length
        ? (isWord
          ? `<div style="margin-top:24pt;font-size:10pt;line-height:1.15;page-break-inside:avoid;"><p style="margin:0 0 1pt 0;font-size:10pt;line-height:1.15;">Salinan Keputusan ini disampaikan kepada :</p>${renderList(tembusanArr, 'num_always', { tight: true })}</div>`
          : `<div style="margin-top:24pt;font-size:10pt;line-height:1.15;page-break-inside:avoid;"><div style="margin-bottom:1px;">Salinan Keputusan ini disampaikan kepada :</div>${renderList(tembusanArr, 'num_always', { tight: true })}</div>`)
        : '';

      const wrapSheet = (innerContent, pageClass = 'sk-page-portrait', extraStyle = '') => {
        if (mode === 'print') {
          return `<div class="${pageClass}" style="${extraStyle}"><table class="sk-sheet-wrap"><thead><tr><td class="sk-sheet-top"></td></tr></thead><tbody><tr><td class="sk-sheet-body">${innerContent}</td></tr></tbody><tfoot><tr><td class="sk-sheet-bottom"></td></tr></tfoot></table></div>`;
        }
        return `<div class="${pageClass}" style="${extraStyle}">${innerContent}</div>`;
      };

      const renderBaganHtml = (b) => {
        const bg = (b && typeof b === 'object') ? b : {};
        const box = (t, body, st) => `<table cellspacing="0" cellpadding="0" style="border:3px double #000;border-collapse:collapse;margin:0 auto;background:#fff;${st || ''}"><tr><td valign="top" align="center" style="padding:5px 14px;border-bottom:1px solid #000;font-weight:bold;text-align:center;text-transform:uppercase;font-size:12pt;">${esc(t)}</td></tr><tr><td valign="top" align="center" style="padding:6px 14px;text-align:center;font-size:12pt;">${body}</td></tr></table>`;
        const pg = Array.isArray(bg.pengarah_list) ? bg.pengarah_list.filter(x => x && (x.nama || x.role)) : [];
        let bh = '<div style="margin-top:12px;text-align:center;">';
        if (pg.length) {
          bh += '<table style="margin:0 auto;border-collapse:collapse;"><tr>' + pg.map(p => `<td valign="top" style="padding:0 8px;">${box(p.role || 'PENGARAH', esc(p.nama || '-'), 'min-width:190px;')}</td>`).join('') + '</tr></table><div style="width:2px;height:18px;background:#000;margin:0 auto;"></div>';
        }
        bh += box((bg.ketua && bg.ketua.role) || 'KETUA TIM', esc((bg.ketua && bg.ketua.nama) || '-'), 'min-width:240px;');
        bh += `<table style="width:100%;border-collapse:collapse;margin:0 auto;"><tr><td style="width:50%;height:20px;"></td><td style="width:50%;border-left:2px solid #000;height:20px;"></td></tr><tr><td style="width:50%;"></td><td style="width:50%;border-left:2px solid #000;padding:0;"><table style="width:100%;border-collapse:collapse;"><tr><td style="width:26px;padding:0;"><div style="height:2px;background:#000;"></div></td><td style="padding:0;">${box((bg.sekretaris && bg.sekretaris.role) || 'SEKRETARIS', esc((bg.sekretaris && bg.sekretaris.nama) || '-'), 'min-width:200px;width:100%;')}</td></tr></table></td></tr><tr><td style="width:50%;height:20px;"></td><td style="width:50%;border-left:2px solid #000;height:20px;"></td></tr></table>`;
        const ags = Array.isArray(bg.anggota_list) ? bg.anggota_list : [];
        const agHtml = ags.length ? ('<table style="width:100%;border-collapse:collapse;text-align:left;">' + ags.map((a, i) => `<tr><td valign="top" style="width:22px;vertical-align:top;">${i + 1}.</td><td valign="top">${esc((a && a.nama) || '-')}</td></tr>`).join('') + '</table>') : '-';
        bh += box('ANGGOTA', agHtml, 'min-width:300px;width:65%;') + '</div>';
        return bh;
      };

      const activeLamps = this.activeLampiranList || [];
      let lampHtml = '';
      let prevWordIsLs = false;
      activeLamps.forEach((lamp, idx) => {
        const isLs = String(lamp.orientasi || 'portrait').toLowerCase() === 'landscape';
        let inner = '';
        if (lamp.tipe === 'tabel') {
          const hdr = lamp.kolom_headers || {};
          const rows = Array.isArray(lamp.data) ? lamp.data : [];
          inner = `<table width="100%" cellspacing="0" cellpadding="0" class="sk-table"><thead><tr><th style="width:34px;text-align:center;">${esc(hdr.no || 'No')}</th><th style="width:${lamp.show_extra_col ? '38%' : '45%'};">${esc(hdr.nama || 'Nama')}</th><th>${esc(hdr.jabatan_dinas || 'Jabatan Dalam Dinas')}</th><th>${esc(hdr.jabatan_tim || 'Jabatan Tim')}</th>${lamp.show_extra_col ? `<th>${esc(hdr.extra || 'Keterangan')}</th>` : ''}</tr></thead><tbody>`;
          inner += rows.length
            ? rows.map((r, ri) => `<tr style="page-break-inside:avoid;"><td valign="top" align="center" style="text-align:center;">${ri + 1}</td><td valign="top"><div>${esc((r && r.nama) || '-')}</div>${(lamp.show_nip && r && r.nip) ? `<div style="font-size:9.5pt;">NIP. ${esc(r.nip)}</div>` : ''}</td><td valign="top">${esc((r && r.jabatan_dinas) || '-')}</td><td valign="top">${esc((r && r.jabatan_tim) || '-')}</td>${lamp.show_extra_col ? `<td valign="top">${esc((r && r.extra) || '-')}</td>` : ''}</tr>`).join('')
            : `<tr><td colspan="${lamp.show_extra_col ? 5 : 4}" style="text-align:center;font-style:italic;">Belum ada anggota tim terdaftar.</td></tr>`;
          inner += '</tbody></table>';
        } else if (lamp.tipe === 'teks') {
          inner = this.renderLampiranTeksHtml(lamp.data || 'Belum ada uraian tugas tertulis.', { forWord: isWord });
        } else if (lamp.tipe === 'bagan_struktur') {
          inner = renderBaganHtml(lamp.data);
        }

        const rawLampJudul = (lamp.tipe === 'bagan_struktur') ? this.sanitizeBaganJudul(lamp.judul, doc.judul_sk, '') : (lamp.judul || '');
        const lampJudulHtml = this.splitSkJudulLines(rawLampJudul).map(line => esc(line)).join('<br>');
        const lampTtd = isWord
          ? `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:38pt;page-break-inside:avoid;font-size:12pt;"><tr><td style="width:52%;"></td><td valign="top" style="width:48%;vertical-align:top;font-size:12pt;"><p style="margin:0;font-weight:bold;font-size:12pt;">${esc(jabTtd)}</p><p style="margin:60pt 0 0 0;mso-margin-top-alt:60pt;font-weight:bold;font-size:12pt;">${esc(namaTtd)}</p>${ttdNipHtml}</td></tr></table>`
          : `<table style="width:100%;border-collapse:collapse;margin-top:38pt;page-break-inside:avoid;font-size:12pt;"><tr><td></td><td style="width:245px;"><div style="font-weight:bold;">${esc(jabTtd)}</div><div style="height:60pt;"></div><div style="font-weight:bold;">${esc(namaTtd)}</div>${ttdNipHtml}</td></tr></table>`;

        const lampHeaderHtml = isWord
          ? `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-bottom:0;"><tr><td style="width:52%;"></td><td valign="top" style="width:48%;vertical-align:top;"><p style="margin:0;font-size:11pt;font-weight:bold;line-height:1.3;">Lampiran ${this.toRoman(idx + 1)}</p><p style="margin:0;font-size:9pt;line-height:1.35;">Keputusan ${esc(issuer.title)}</p><table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin-top:1px;font-size:9pt;line-height:1.35;"><tr><td nowrap="nowrap" valign="top" style="width:56px;white-space:nowrap;vertical-align:top;font-size:9pt;">Nomor</td><td valign="top" align="center" style="width:10px;text-align:center;vertical-align:top;font-size:9pt;">:</td><td valign="top" style="vertical-align:top;font-size:9pt;">${esc(noSkStr)}</td></tr><tr><td nowrap="nowrap" valign="top" style="white-space:nowrap;vertical-align:top;font-size:9pt;">Tanggal</td><td valign="top" align="center" style="text-align:center;vertical-align:top;font-size:9pt;">:</td><td valign="top" style="vertical-align:top;font-size:9pt;">${esc(tglIndo)}</td></tr></table></td></tr></table>` +
            `<p align="center" style="margin:28pt 0 15pt 0;mso-margin-top-alt:28pt;mso-margin-bottom-alt:15pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;line-height:1.35;">${lampJudulHtml}</p>`
          : `<table style="width:100%;border-collapse:collapse;margin-bottom:0;"><tr><td></td><td style="width:320px;vertical-align:top;"><div style="font-size:11pt;font-weight:bold;line-height:1.3;">Lampiran ${this.toRoman(idx + 1)}</div><div style="font-size:9pt;line-height:1.35;">Keputusan ${esc(issuer.title)}</div><table style="width:100%;border-collapse:collapse;margin-top:1px;font-size:9pt;line-height:1.35;"><tr><td style="width:56px;white-space:nowrap;vertical-align:top;">Nomor</td><td style="width:10px;text-align:center;vertical-align:top;">:</td><td style="vertical-align:top;">${esc(noSkStr)}</td></tr><tr><td style="white-space:nowrap;vertical-align:top;">Tanggal</td><td style="text-align:center;vertical-align:top;">:</td><td style="vertical-align:top;">${esc(tglIndo)}</td></tr></table></td></tr></table>` +
            `<div style="text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;margin:28pt auto 15pt auto;line-height:1.35;">${lampJudulHtml}</div>`;

        const lampInner = lampHeaderHtml + inner + lampTtd;
        if (isWord) {
          if (isLs !== prevWordIsLs || isLs) {
            const secCls = isLs ? 'WordSection2' : 'WordSection1';
            lampHtml += `</div><br clear="all" style="page-break-before:always;mso-break-type:section-break" /><div class="${secCls}">${lampInner}`;
          } else {
            lampHtml += `<br clear="all" style="mso-special-character:line-break;page-break-before:always" />${lampInner}`;
          }
          prevWordIsLs = isLs;
        } else {
          lampHtml += wrapSheet(lampInner, isLs ? 'sk-page-landscape' : 'sk-page-portrait', 'page-break-before:always;');
        }
      });

      const hasLandscapeLampiran = activeLamps.some(l => String((l && l.orientasi) || 'portrait').toLowerCase() === 'landscape');
      const nsAttr = isWord
        ? 'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:m="http://schemas.microsoft.com/office/2004/12/omml" xmlns="http://www.w3.org/TR/REC-html40"'
        : '';
      const wordXmlHead = isWord
        ? `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->`
        : '';
      const pageRules = mode === 'print'
        ? `@media print {
          @page {
            size: legal portrait;
            margin: 0;
          }
          ${hasLandscapeLampiran ? `@page sk_landscape { size: legal landscape; margin: 0; } .sk-page-landscape { page: sk_landscape; }` : ''}
          html, body {
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .no-print { display: none !important; }
        }
        html, body { margin: 0; padding: 0; }
        .sk-sheet-wrap { width: 100%; border-collapse: collapse; }
        .sk-sheet-wrap thead { display: table-header-group; }
        .sk-sheet-wrap tfoot { display: table-footer-group; }
        .sk-sheet-top { height: 15mm; }
        .sk-sheet-bottom { height: 15mm; }
        .sk-sheet-body { padding: 0 15mm 0 19mm; vertical-align: top; }
        .sk-page-landscape .sk-sheet-top { height: 15mm; }
        .sk-page-landscape .sk-sheet-bottom { height: 15mm; }
        .sk-page-landscape .sk-sheet-body { padding: 0 14mm 0 16mm; }`
        : `@page WordSection1 { size: 8.5in 14.0in; margin: 15mm 15mm 15mm 19mm; mso-header-margin: 5mm; mso-footer-margin: 5mm; mso-paper-source: 0; }
        div.WordSection1 { page: WordSection1; }
        @page WordSection2 { size: 14.0in 8.5in; mso-page-orientation: landscape; margin: 15mm 14mm 15mm 16mm; mso-header-margin: 5mm; mso-footer-margin: 5mm; mso-paper-source: 0; }
        div.WordSection2 { page: WordSection2; }
        p { margin: 0; padding: 0; }`;
      const styleBlock = `<style>
        ${pageRules}
        body, p, td, th { font-family: "Bookman Old Style", "Times New Roman", Times, serif; mso-ascii-font-family: "Bookman Old Style"; mso-hansi-font-family: "Bookman Old Style"; color: #000000; }
        body { font-size: 12pt; line-height: 1.4; }
        .sk-table { width: 100%; border-collapse: collapse; font-size: 12pt; margin-top: 6px; }
        .sk-table th, .sk-table td { border: 1px solid #000; padding: 4px 6px; vertical-align: top; }
        .sk-table th { background: #f2f2f2; font-weight: bold; text-align: center; }
      </style>`;
      const docTitle = mode === 'print' ? '&#8203;' : esc(judulClean);

      const mainHeaderHtml = isWord
        ? `${logoHtml}<p align="center" style="margin:15pt 0 0 0;mso-margin-top-alt:15pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;">${esc(pejabatUpper)}</p>` +
          `<p align="center" style="margin:45pt 0 0 0;mso-margin-top-alt:45pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;">KEPUTUSAN ${esc(pejabatUpper)}</p>` +
          `<p align="center" style="margin:15pt 0 0 0;mso-margin-top-alt:15pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;font-size:12pt;">Nomor : ${esc(noSkStr)}</p>` +
          `<p align="center" style="margin:15pt 0 0 0;mso-margin-top-alt:15pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;">TENTANG</p>` +
          `<p align="center" style="margin:15pt 0 0 0;mso-margin-top-alt:15pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;line-height:1.35;">${judulHtml}</p>` +
          `<p align="center" style="margin:28pt 0 0 0;mso-margin-top-alt:28pt;mso-margin-bottom-alt:0pt;text-align:center;font-weight:bold;text-transform:uppercase;font-size:12pt;">${esc(pejabatUpper)}</p>`
        : `<div style="text-align:center;">${logoHtml}<div style="font-weight:bold;text-transform:uppercase;font-size:12pt;margin-top:15pt;">${esc(pejabatUpper)}</div><div style="font-weight:bold;text-transform:uppercase;font-size:12pt;margin-top:45pt;">KEPUTUSAN ${esc(pejabatUpper)}</div><div style="font-weight:bold;font-size:12pt;margin-top:15pt;">Nomor : ${esc(noSkStr)}</div><div style="font-weight:bold;text-transform:uppercase;font-size:12pt;margin-top:15pt;">TENTANG</div><div style="font-weight:bold;text-transform:uppercase;font-size:12pt;max-width:92%;margin:15pt auto 0 auto;line-height:1.35;">${judulHtml}</div><div style="font-weight:bold;text-transform:uppercase;font-size:12pt;margin-top:28pt;">${esc(pejabatUpper)}</div></div>`;

      const konsideransTableHtml = isWord
        ? `<table width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;table-layout:fixed;margin-top:28pt;font-size:12pt;line-height:1.4;"><colgroup><col style="width:3.25cm;"><col style="width:0.45cm;"><col style="width:0.7cm;"><col style="width:13.7cm;"></colgroup>${rowsHtml}</table>`
        : `<table style="width:100%;border-collapse:collapse;margin-top:28pt;font-size:12pt;line-height:1.4;">${rowsHtml}</table>`;

      const mainInner = mainHeaderHtml + konsideransTableHtml + ttdMainHtml + tembusanHtml;

      const bodyHtml = isWord
        ? `<div class="WordSection1">${mainInner}${lampHtml}</div>`
        : (wrapSheet(mainInner, 'sk-page-portrait') + lampHtml);

      return `<!DOCTYPE html><html ${nsAttr}><head><meta charset="utf-8"><title>${docTitle}</title>${wordXmlHead}${styleBlock}</head><body>${bodyHtml}</body></html>`;
    },

    printSkDocument() {
      if (this._isPrintingSk) return;
      this._isPrintingSk = true;
      const html = this.buildSkPrintableHtml({ mode: 'print' });

      const cleanupLock = () => {
        this._isPrintingSk = false;
      };

      if (typeof document !== 'undefined' && document.body && typeof document.createElement === 'function') {
        try {
          const oldFrame = document.getElementById('transkep-sk-print-frame');
          if (oldFrame && oldFrame.parentNode) oldFrame.parentNode.removeChild(oldFrame);

          const iframe = document.createElement('iframe');
          iframe.id = 'transkep-sk-print-frame';
          iframe.style.position = 'fixed';
          iframe.style.right = '0';
          iframe.style.bottom = '0';
          iframe.style.width = '0';
          iframe.style.height = '0';
          iframe.style.border = 'none';
          document.body.appendChild(iframe);

          const frameWin = iframe.contentWindow;
          const doc = frameWin && frameWin.document;
          if (doc) {
            doc.open();
            doc.write(html);
            doc.close();

            const removeFrame = () => {
              cleanupLock();
              setTimeout(() => {
                try {
                  if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
                } catch (eRm) {}
              }, 500);
            };

            if (typeof frameWin.addEventListener === 'function') {
              frameWin.addEventListener('afterprint', removeFrame, { once: true });
            }

            setTimeout(() => {
              try {
                frameWin.focus();
                frameWin.print();
              } catch (ePr) {}
              setTimeout(removeFrame, 3500);
            }, 800);
            return;
          }
        } catch (eIframe) {}
      }

      try {
        if (typeof window !== 'undefined' && typeof window.print === 'function') window.print();
      } finally {
        setTimeout(cleanupLock, 1000);
      }
    },

    printSkRecord(sk) {
      if (!sk) return;
      const prevDoc = JSON.parse(JSON.stringify(this.skBuilderDoc));
      try {
        this.normalizeSkBuilderDoc(sk);
        this.printSkDocument();
      } finally {
        this.skBuilderDoc = prevDoc;
      }
    },

    wrapWordMhtmlDoc(htmlStr, logoBase64, logoContentLocation = 'file:///C:/TRANSKEP/logo_pa_bw.png') {
      const boundary = '----=_NextPart_TRANSKEP_SK_01';
      const cleanB64 = String(logoBase64 || '').replace(/\s+/g, '');
      const wrappedB64 = cleanB64.match(/.{1,76}/g) ? cleanB64.match(/.{1,76}/g).join('\r\n') : cleanB64;
      return [
        'MIME-Version: 1.0',
        `Content-Type: multipart/related; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        'Content-Type: text/html; charset="utf-8"',
        'Content-Transfer-Encoding: 8bit',
        'Content-Location: file:///C:/TRANSKEP/dokumen_sk.htm',
        '',
        htmlStr,
        '',
        `--${boundary}`,
        `Content-Location: ${logoContentLocation}`,
        'Content-Transfer-Encoding: base64',
        'Content-Type: image/png',
        '',
        wrappedB64,
        '',
        `--${boundary}--`
      ].join('\r\n');
    },

    async downloadSkWordDoc() {
      if (!this.skBuilderDoc) return;
      const doc = this.skBuilderDoc || {};
      const nu = doc.naskah_utama || {};
      const issuer = this.computedIssuerMeta || this.resolveIssuerMeta(nu.pejabat_pembuat, doc.no_sk, nu.pejabat_penerbit_kode);
      const pejabatUpper = String(nu.pejabat_pembuat || issuer.upper || 'KETUA PENGADILAN AGAMA INDRAMAYU').trim();
      const noSkStr = String(doc.no_sk || '').trim() || this.computedNomorSkPreview || '....................';
      const judulClean = this.sanitizeSkJudulText(doc.judul_sk || '[JUDUL KEPUTUSAN]').replace(/\n+/g, ' ').trim() || '[JUDUL KEPUTUSAN]';
      const judulLines = this.splitSkJudulLines(doc.judul_sk || '[JUDUL KEPUTUSAN]');
      const tempatSk = String(nu.tempat_sk || 'Indramayu').trim();
      const tglIndo = this.sanitizeSkPrintField(this.computedTglSkIndo, 'tgl_teks', this.formatIsoToIndoDate(doc.tgl_sk)) || '....................';
      const pjTtd = nu.pejabat || {};
      const jabTtd = this.sanitizeSkPrintField(pjTtd.jabatan, 'jabatan', issuer.jabatanTtd || 'Ketua,');
      const namaTtd = String(pjTtd.nama || '-').trim();
      const nipTtd = String(pjTtd.nip || '').trim();
      const showTtdNip = issuer.kode !== 'ketua' && !/^ketua\b/i.test(jabTtd);

      let logoBytes = null;
      if (typeof fetch === 'function') {
        const tryFetchLogoBytes = async (url) => {
          const res = await fetch(url);
          if (!res.ok) return null;
          const ab = await res.arrayBuffer();
          return (ab && ab.byteLength > 0) ? new Uint8Array(ab) : null;
        };
        try {
          logoBytes = await tryFetchLogoBytes('img/logo_pa_indramayu_bw.png');
          if (!logoBytes) logoBytes = await tryFetchLogoBytes('img/Logo_PA_Imy.png');
        } catch (eLogo) {}
      }

      const rawTitle = String(doc.judul_sk || 'SK_PA_Indramayu').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'SK_PA_Indramayu';

      if (typeof window !== 'undefined' && window.SkDocxExporter && typeof window.SkDocxExporter.buildSkDocxBytes === 'function') {
        const activeLamps = (this.activeLampiranList || []).map((lamp) => {
          const isLs = String((lamp && lamp.orientasi) || 'portrait').toLowerCase() === 'landscape';
          const rawLampJudul = (lamp.tipe === 'bagan_struktur') ? this.sanitizeBaganJudul(lamp.judul, doc.judul_sk, '') : (lamp.judul || '');
          const lampJudulLines = this.splitSkJudulLines(rawLampJudul);
          return {
            tipe: lamp.tipe,
            isLandscape: isLs,
            judul: rawLampJudul,
            judulLines: lampJudulLines,
            show_nip: Boolean(lamp.show_nip),
            show_extra_col: Boolean(lamp.show_extra_col),
            kolom_headers: lamp.kolom_headers || {},
            data: lamp.data,
            blocks: lamp.tipe === 'teks' ? this.parseLampiranTeksBlocks(lamp.data || 'Belum ada uraian tugas tertulis.') : null
          };
        });

        const docxBytes = window.SkDocxExporter.buildSkDocxBytes({
          pejabatUpper: pejabatUpper,
          issuerTitle: issuer.title,
          noSkStr: noSkStr,
          judulClean: judulClean,
          judulLines: judulLines,
          tempatSk: tempatSk,
          tglIndo: tglIndo,
          jabTtd: jabTtd,
          namaTtd: namaTtd,
          nipTtd: nipTtd,
          showTtdNip: showTtdNip,
          logoBytes: logoBytes,
          membacaArr: (Array.isArray(nu.membaca) ? nu.membaca : []).filter(x => { const t = String(x || '').trim(); return t && t !== '-'; }),
          menimbangArr: Array.isArray(nu.menimbang) ? nu.menimbang : [],
          mengingatArr: Array.isArray(nu.mengingat) ? nu.mengingat : [],
          memperhatikanArr: (Array.isArray(nu.memperhatikan) ? nu.memperhatikan : []).filter(x => { const t = String(x || '').trim(); return t && t !== '-'; }),
          menetapkanStr: this.computedMenetapkanText || (`KEPUTUSAN ${pejabatUpper} TENTANG ${judulClean}.`).toUpperCase(),
          diktumArr: Array.isArray(nu.diktum) ? nu.diktum : [],
          tembusanArr: (Array.isArray(nu.tembusan) ? nu.tembusan : []).filter(x => String(x || '').trim() !== ''),
          activeLamps: activeLamps
        });

        const fileName = `SK_${rawTitle}.docx`;
        const blob = new Blob([docxBytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
        if (window.showNotify) {
          window.showNotify("File Word (.docx) Siap! 📄", `Berkas "${fileName}" berhasil diunduh dalam format Native OpenXML Legal (.docx).`, "success");
        }
        return;
      }

      const html = this.buildSkPrintableHtml({ mode: 'word', logoSrc: '' });
      const fileName = `SK_${rawTitle}.doc`;
      const blob = new Blob(['\ufeff' + html], { type: 'application/msword;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
      if (window.showNotify) {
        window.showNotify("File Word Siap! 📄", `Berkas "${fileName}" berhasil diunduh dalam format MS Word (.doc).`, "success");
      }
    },

    // ----------------------------------------------------
    // 5. PLACEHOLDER GOOGLE DOCS & GENERATOR HOOK
    // ----------------------------------------------------
    copyPlaceholderTag(tag) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(tag);
      }
      if (window.showNotify) {
        window.showNotify("Placeholder Disalin! 📋", `Tag ${tag} siap ditempel (Ctrl+V) ke template Google Docs Anda.`, "success");
      }
    },

    buildGoogleDocPlaceholderPayload() {
      const doc = this.skBuilderDoc;
      const nu = doc.naskah_utama || {};
      const diktumArr = Array.isArray(nu.diktum) ? nu.diktum : [];

      const mapDiktumByLabel = (lbl) => {
        const f = diktumArr.find(d => (d.label || '').toUpperCase() === lbl);
        return f ? f.isi : '';
      };

      const lampTabel = (doc.lampiran || []).find(l => l.tipe === 'tabel');
      const lampTeks = (doc.lampiran || []).find(l => l.tipe === 'teks' && l.aktif !== false);
      const lampBagan = (doc.lampiran || []).find(l => l.tipe === 'bagan_struktur' && l.aktif !== false);

      return {
        '{{PEJABAT_PEMBUAT}}': nu.pejabat_pembuat || 'KETUA PENGADILAN AGAMA INDRAMAYU',
        '{{NOMOR_SK}}': doc.no_sk || '',
        '{{JUDUL_SK}}': doc.judul_sk || '',
        '{{MEMBACA}}': (nu.membaca || []).join('\n'),
        '{{MENIMBANG}}': (nu.menimbang || []).map((m, i) => `${String.fromCharCode(97 + i)}. ${m}`).join('\n'),
        '{{MENGINGAT}}': (nu.mengingat || []).map((m, i) => `${i + 1}. ${m}`).join('\n'),
        '{{MEMPERHATIKAN}}': (nu.memperhatikan || []).map((m, i) => (nu.memperhatikan.length > 1 ? `${i + 1}. ${m}` : m)).join('\n'),
        '{{MENETAPKAN}}': this.computedMenetapkanText,
        '{{DIKTUM_FULL}}': diktumArr.map(d => `${d.label} : ${d.isi}`).join('\n\n'),
        '{{DIKTUM_KESATU}}': mapDiktumByLabel('KESATU'),
        '{{DIKTUM_KEDUA}}': mapDiktumByLabel('KEDUA'),
        '{{DIKTUM_KETIGA}}': mapDiktumByLabel('KETIGA'),
        '{{DIKTUM_KEEMPAT}}': mapDiktumByLabel('KEEMPAT'),
        '{{DIKTUM_KELIMA}}': mapDiktumByLabel('KELIMA'),
        '{{DIKTUM_KEENAM}}': mapDiktumByLabel('KEENAM'),
        '{{DIKTUM_KETUJUH}}': mapDiktumByLabel('KETUJUH'),
        '{{TEMPAT_SK}}': nu.tempat_sk || 'Indramayu',
        '{{TANGGAL_SK}}': this.computedTglSkIndo,
        '{{JABATAN_TTD}}': (nu.pejabat && nu.pejabat.jabatan) || 'Ketua,',
        '{{NAMA_TTD}}': (nu.pejabat && nu.pejabat.nama) || '',
        '{{NIP_TTD}}': (nu.pejabat && nu.pejabat.nip) || '',
        '{{TEMBUSAN}}': (nu.tembusan || []).map((t, i) => `${i + 1}. ${t}`).join('\n'),
        '{{TABEL_LAMPIRAN_1}}': lampTabel ? lampTabel.data : [],
        '{{TEKS_LAMPIRAN_2}}': lampTeks ? lampTeks.data : '',
        '{{BAGAN_LAMPIRAN_3}}': lampBagan ? lampBagan.data : null
      };
    },

    triggerGenerateSkGoogleDoc() {
      const payload = this.buildGoogleDocPlaceholderPayload();
      console.log("[Smart SK Google Docs Payload]:", payload);
      if (!this.skBuilderDoc.template_gdoc_id || !this.skBuilderDoc.template_gdoc_id.trim()) {
        this.showKamusPlaceholder = true;
        if (window.showNotify) {
          window.showNotify(
            "Kamus Placeholder Siap! 📄",
            "Silakan salin daftar tag {{PLACEHOLDER}} di bawah untuk menyusun Template Google Docs Anda, atau gunakan tombol Cetak / Unduh PDF A4 langsung.",
            "info"
          );
        }
        return;
      }
      if (window.showNotify) {
        window.showNotify("Siap Terhubung", `Payload 19 placeholder untuk Template ID "${this.skBuilderDoc.template_gdoc_id}" telah disiapkan.`, "success");
      }
    },

    // ----------------------------------------------------
    // 6. SIMPAN DOKUMEN BUILDER KE CLOUD FIRESTORE (1 ROW = 1 SK)
    // ----------------------------------------------------
    async saveSkFromBuilder() {
      if (this.isSavingBuilder) return;
      const nuSave = (this.skBuilderDoc && this.skBuilderDoc.naskah_utama) ? this.skBuilderDoc.naskah_utama : {};
      const resolvedNoSk = String(this.skBuilderDoc.no_sk || '').trim() || (String(nuSave.kode_klasifikasi || '').trim() ? this.computedNomorSkPreview : '');
      if (!resolvedNoSk || !this.skBuilderDoc.judul_sk) {
        if (window.showNotify) window.showNotify("Data Belum Lengkap", "Judul SK serta Nomor SK (atau Kode Klasifikasi SK) wajib diisi.", "warning");
        return;
      }
      this.skBuilderDoc.no_sk = resolvedNoSk;

      this.isSavingBuilder = true;
      try {
        if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
          throw new Error("Koneksi Firebase Firestore belum siap.");
        }

        const isNew = !this.skBuilderDoc.id;
        const finalId = isNew ? ('SK-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-4)) : String(this.skBuilderDoc.id).trim();

        // Pastikan seluruh baris tabel lampiran I sudah melalui auto-matching NIP & sinkronisasi ke bagan
        const extractedMembers = [];
        const seenNip = new Set();

        (this.skBuilderDoc.lampiran || []).forEach(lamp => {
          if (lamp.tipe === 'tabel' && Array.isArray(lamp.data)) {
            lamp.data.forEach(item => {
              this.autoMatchPegawaiRow(item);
              if (item.nip && !seenNip.has(item.nip)) {
                seenNip.add(item.nip);
                extractedMembers.push({ nip: item.nip, peran: item.jabatan_tim || 'Anggota' });
              }
            });
          }
        });

        this.syncBaganFromLampiranTabel(true);

        const cleanTitle = this.skBuilderDoc.judul_sk.replace(/\.(pdf|docx?)$/i, '').trim().toUpperCase();

        const payload = {
          id: finalId,
          no_sk: this.skBuilderDoc.no_sk.trim(),
          judul_sk: cleanTitle,
          pj_sk: this.skBuilderDoc.pj_sk || 'PJ. Kesekretariatan',
          tgl_sk: this.skBuilderDoc.tgl_sk || new Date().toISOString().split('T')[0],
          tgl_input: this.skBuilderDoc.tgl_input || UtilitiesDateNow(),
          link_drive: this.skBuilderDoc.link_drive || '-',
          template_gdoc_id: this.skBuilderDoc.template_gdoc_id || '',
          status: 'Aktif',
          versi_aktif: this.skBuilderDoc.versi_aktif || 1,
          naskah_utama: this.skBuilderDoc.naskah_utama,
          lampiran: this.skBuilderDoc.lampiran || [],
          members: extractedMembers.length > 0 ? extractedMembers : (this.skBuilderDoc.members || []),
          revisi_history: this.skBuilderDoc.revisi_history || []
        };

        const shouldRequestMysims = Boolean(payload.naskah_utama && payload.naskah_utama.mysims_auto_request) && !this.isSkMysimsLocked;
        await TranskepFirebase.saveSkToFirestore(payload);

        let mysimsRes = null;
        if (shouldRequestMysims && typeof SkDataService !== 'undefined' && typeof SkDataService.requestMysimsSk === 'function') {
          try {
            const userNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || '';
            const token = (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_session_token') : '') || '';
            mysimsRes = await SkDataService.requestMysimsSk(Object.assign({}, payload, { id_sk: finalId }), userNip, token);
          } catch (errMysims) {
            mysimsRes = { status: 'error', message: errMysims.message || errMysims.toString() };
          }
        }

        this.isSavingBuilder = false;
        this.showModalSkBuilder = false;

        if (window.showNotify) {
          if (shouldRequestMysims && mysimsRes && mysimsRes.status === 'success') {
            window.showNotify(
              "SK Disimpan & MYSIMS Diproses! 🚀",
              `Dokumen "${payload.judul_sk}" tersimpan & permintaan nomor MYSIMS sedang diproses.`,
              "success"
            );
          } else if (shouldRequestMysims && mysimsRes && mysimsRes.status === 'error') {
            window.showNotify(
              "SK Tersimpan, MYSIMS Gagal ⚠️",
              `Dokumen "${payload.judul_sk}" tersimpan di Firestore, namun MYSIMS gagal: ${mysimsRes.message}`,
              "warning"
            );
          } else {
            window.showNotify(
              isNew ? "SK Baru Terbit! 🔥" : "Baris SK Diperbarui! ✅",
              `Dokumen "${payload.judul_sk}" (${payload.no_sk}) resmi tersimpan di Cloud Firestore.`,
              "success"
            );
          }
        }
      } catch (err) {
        this.isSavingBuilder = false;
        if (window.showNotify) {
          window.showNotify("Gagal Simpan", err.message || err.toString(), "error");
        }
      }
    },

    async refreshSkPdfToMysims() {
      if (this.isRefreshingSkPdfMysims) return;
      const nu = (this.skBuilderDoc && this.skBuilderDoc.naskah_utama) ? this.skBuilderDoc.naskah_utama : {};
      const meta = (nu && nu.mysims_meta) ? nu.mysims_meta : {};
      const idSk = String((this.skBuilderDoc && this.skBuilderDoc.id) || '').trim();
      const idp = String(meta.idp || '').trim();
      if (!idSk || !idp) {
        if (window.showNotify) window.showNotify("Belum Terhubung MYSIMS", "SK ini belum memiliki ID MYSIMS (idp) untuk pembaruan PDF.", "warning");
        return;
      }
      this.isRefreshingSkPdfMysims = true;
      try {
        if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
          throw new Error("Koneksi Firebase Firestore belum siap.");
        }
        const extractedMembers = [];
        const seenNip = new Set();
        (this.skBuilderDoc.lampiran || []).forEach(lamp => {
          if (lamp.tipe === 'tabel' && Array.isArray(lamp.data)) {
            lamp.data.forEach(item => {
              this.autoMatchPegawaiRow(item);
              if (item.nip && !seenNip.has(item.nip)) {
                seenNip.add(item.nip);
                extractedMembers.push({ nip: item.nip, peran: item.jabatan_tim || 'Anggota' });
              }
            });
          }
        });
        this.syncBaganFromLampiranTabel(true);
        const cleanTitle = String(this.skBuilderDoc.judul_sk || '').replace(/\.(pdf|docx?)$/i, '').trim().toUpperCase();
        const payload = {
          id: idSk,
          no_sk: String(this.skBuilderDoc.no_sk || '').trim(),
          judul_sk: cleanTitle,
          pj_sk: this.skBuilderDoc.pj_sk || 'PJ. Kesekretariatan',
          tgl_sk: this.skBuilderDoc.tgl_sk || new Date().toISOString().split('T')[0],
          tgl_input: this.skBuilderDoc.tgl_input || UtilitiesDateNow(),
          link_drive: this.skBuilderDoc.link_drive || '-',
          template_gdoc_id: this.skBuilderDoc.template_gdoc_id || '',
          status: 'Aktif',
          versi_aktif: this.skBuilderDoc.versi_aktif || 1,
          naskah_utama: this.skBuilderDoc.naskah_utama,
          lampiran: this.skBuilderDoc.lampiran || [],
          members: extractedMembers.length > 0 ? extractedMembers : (this.skBuilderDoc.members || []),
          revisi_history: this.skBuilderDoc.revisi_history || []
        };
        await TranskepFirebase.saveSkToFirestore(payload);
        const userNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || '';
        const token = (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_session_token') : '') || '';
        const res = await SkDataService.requestMysimsSk(
          Object.assign({}, payload, { id_sk: idSk, force_pdf_only: true, existing_idp: idp }),
          userNip,
          token
        );
        if (res && res.status === 'success') {
          if (window.showNotify) window.showNotify("PDF MYSIMS Diperbarui! 📄", res.message || `PDF terbaru untuk ${payload.no_sk} sedang diunggah ulang ke MYSIMS.`, "success");
        } else {
          throw new Error((res && res.message) || "Gagal mengirim permintaan pembaruan PDF.");
        }
      } catch (err) {
        if (window.showNotify) window.showNotify("Gagal Perbarui PDF", err.message || err.toString(), "error");
      } finally {
        this.isRefreshingSkPdfMysims = false;
      }
    },

    // ----------------------------------------------------
    // 6B. ANTREAN PENERBITAN NOMOR SK MASSAL MYSIMS (TAHAP 181)
    // ----------------------------------------------------
    isSkUnnumberedForMysims(sk) {
      if (!sk || typeof sk !== 'object') return false;
      const nu = (sk.naskah_utama && typeof sk.naskah_utama === 'object') ? sk.naskah_utama : {};
      const meta = (nu.mysims_meta && typeof nu.mysims_meta === 'object') ? nu.mysims_meta : {};
      const metaStatus = String(meta.status || '').trim();
      if (meta.requested === true && !metaStatus.startsWith('Gagal') && metaStatus !== 'Meminta Nomor MYSIMS') {
        return false;
      }
      const noSk = String(sk.no_sk || '').trim();
      if (!noSk || noSk === '-' || /^draft$/i.test(noSk) || noSk.includes('...')) {
        return true;
      }
      if (/^\d+[A-Za-z.]*\/[A-Za-z0-9.-]+\//.test(noSk)) {
        return false;
      }
      return true;
    },

    openSkBatchMysimsModal() {
      const candidates = [...(this.unnumberedSkList || [])].sort((a, b) => {
        const ta = String(a.tgl_sk || '');
        const tb = String(b.tgl_sk || '');
        if (ta !== tb) return ta.localeCompare(tb);
        return String(a.judul_sk || '').localeCompare(String(b.judul_sk || ''));
      });
      this.skBatchQueue = candidates.map(sk => {
        const nu = (sk.naskah_utama && typeof sk.naskah_utama === 'object') ? sk.naskah_utama : {};
        const issuer = this.resolveIssuerMeta(nu.pejabat_pembuat, sk.no_sk, nu.pejabat_penerbit_kode);
        const kode = String(nu.kode_klasifikasi || 'HM3.1.1').replace(/^SK\./i, '').trim() || 'HM3.1.1';
        return {
          id: sk.id,
          judul_sk: sk.judul_sk || '-',
          pj_sk: sk.pj_sk || 'PJ. Kesekretariatan',
          tgl_sk: sk.tgl_sk || '',
          no_sk: sk.no_sk || '-',
          penerbitLabel: issuer.label || 'Ketua PA',
          kodeKlasifikasi: kode,
          selected: true,
          status: 'idle',
          resultNomor: '',
          message: ''
        };
      });
      this.skBatchProgress = { current: 0, total: 0, success: 0, failed: 0 };
      this.showModalSkBatchMysims = true;
    },

    closeSkBatchMysimsModal() {
      if (this.isRunningSkBatchMysims) {
        if (window.showNotify) window.showNotify("Antrean Sedang Berjalan", "Mohon tunggu hingga proses permintaan nomor SK selesai.", "warning");
        return;
      }
      this.showModalSkBatchMysims = false;
    },

    toggleSelectAllSkBatch() {
      if (this.isRunningSkBatchMysims) return;
      const eligible = (this.skBatchQueue || []).filter(it => it.status !== 'success');
      const allChecked = eligible.length > 0 && eligible.every(it => it.selected);
      eligible.forEach(it => { it.selected = !allChecked; });
    },

    moveSkBatchItem(idx, dir) {
      if (this.isRunningSkBatchMysims) return;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= this.skBatchQueue.length) return;
      const copy = [...this.skBatchQueue];
      const temp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = temp;
      this.skBatchQueue = copy;
    },

    async pollSkMysimsUntilIssued(idSk, userNip, token, maxAttempts = 12, intervalMs = 2500) {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const liveDoc = (this.groupedSkData || []).find(s => String(s.id) === String(idSk));
        if (liveDoc && !this.isSkUnnumberedForMysims(liveDoc)) {
          return { ok: true, no_sk: liveDoc.no_sk, link_drive: liveDoc.link_drive || '' };
        }
        if (typeof SkDataService !== 'undefined' && typeof SkDataService.getMysimsSkStatus === 'function') {
          try {
            const stRes = await SkDataService.getMysimsSkStatus(idSk, userNip, token);
            if (stRes && stRes.status === 'success' && stRes.data && stRes.data.no_sk) {
              return { ok: true, no_sk: stRes.data.no_sk, link_drive: stRes.data.link_drive || '' };
            }
          } catch (ePoll) {}
        }
        if (attempt < maxAttempts - 1) {
          await new Promise(resolve => setTimeout(resolve, intervalMs));
        }
      }
      return { ok: false, timeout: true };
    },

    async runSkBatchMysimsQueue(onlyFailed = false) {
      if (this.isRunningSkBatchMysims) return;
      const targets = (this.skBatchQueue || []).filter(it => onlyFailed ? it.status === 'error' : (it.selected && it.status !== 'success'));
      if (targets.length === 0) {
        if (window.showNotify) window.showNotify("Tidak Ada SK Dipilih", "Centang minimal 1 SK yang ingin dimintakan nomor MYSIMS.", "warning");
        return;
      }
      if (typeof SkDataService === 'undefined' || typeof SkDataService.requestMysimsSk !== 'function') {
        if (window.showNotify) window.showNotify("Layanan Tidak Siap", "SkDataService.requestMysimsSk tidak tersedia.", "error");
        return;
      }

      const userNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || '';
      const token = (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_session_token') : '') || '';
      this.isRunningSkBatchMysims = true;
      this.skBatchProgress = { current: 0, total: targets.length, success: 0, failed: 0 };

      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        item.status = 'processing';
        item.message = 'Mengirim permintaan ke MYSIMS...';
        this.skBatchProgress.current = i + 1;

        try {
          const fullDoc = (this.groupedSkData || []).find(s => String(s.id) === String(item.id)) || {
            id: item.id,
            judul_sk: item.judul_sk,
            pj_sk: item.pj_sk,
            tgl_sk: item.tgl_sk,
            no_sk: item.no_sk
          };
          const reqRes = await SkDataService.requestMysimsSk(Object.assign({}, fullDoc, { id_sk: item.id }), userNip, token);

          if (reqRes && reqRes.status === 'already_exists') {
            item.status = 'success';
            item.resultNomor = reqRes.no_sk || 'Sudah Terbit';
            item.message = 'Nomor MYSIMS sudah tercatat sebelumnya.';
            this.skBatchProgress.success++;
          } else if (reqRes && reqRes.status === 'success') {
            item.message = 'Menunggu MYSIMS menerbitkan nomor & mengunggah PDF...';
            const pollRes = await this.pollSkMysimsUntilIssued(item.id, userNip, token);
            if (pollRes && pollRes.ok) {
              item.status = 'success';
              item.resultNomor = pollRes.no_sk;
              item.message = 'Nomor terbit & PDF terunggah ke MYSIMS + Drive.';
              this.skBatchProgress.success++;
            } else {
              item.status = 'error';
              item.message = 'Terkirim ke MYSIMS, namun belum menerima konfirmasi balik (cek MYSIMS/Firestore).';
              this.skBatchProgress.failed++;
            }
          } else {
            item.status = 'error';
            item.message = (reqRes && reqRes.message) || 'Gagal menghubungi webhook MYSIMS.';
            this.skBatchProgress.failed++;
          }
        } catch (errItem) {
          item.status = 'error';
          item.message = errItem.message || errItem.toString();
          this.skBatchProgress.failed++;
        }

        if (i < targets.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }

      this.isRunningSkBatchMysims = false;
      if (window.showNotify) {
        window.showNotify(
          "Antrean Nomor SK Selesai! ⚡",
          `Berhasil menerbitkan ${this.skBatchProgress.success} dari ${this.skBatchProgress.total} SK` +
            (this.skBatchProgress.failed > 0 ? ` (${this.skBatchProgress.failed} gagal).` : '.'),
          this.skBatchProgress.failed > 0 ? "warning" : "success"
        );
      }
    },

    // ----------------------------------------------------
    // 7. LOGIKA FORM KHUSUS REVISI SK (AMANDEMEN BARIS SK)
    // ----------------------------------------------------
    openRevisiModal(sk) {
      if (!sk) return;
      this.targetRevisiDoc = JSON.parse(JSON.stringify(sk));

      // Jika sk.members kosong tapi lampiran tabel ada isinya, tarik dari lampiran tabel
      let initialMembers = Array.isArray(sk.members) ? JSON.parse(JSON.stringify(sk.members)) : [];
      if (initialMembers.length === 0 && Array.isArray(sk.lampiran)) {
        const tbl = sk.lampiran.find(l => l.tipe === 'tabel');
        if (tbl && Array.isArray(tbl.data)) {
          tbl.data.forEach(r => {
            this.autoMatchPegawaiRow(r);
            if (r.nip) {
              initialMembers.push({ nip: r.nip, peran: r.jabatan_tim || 'Anggota' });
            }
          });
        }
      }

      this.revisiMembers = initialMembers;
      this.revisiForm = {
        catatan: 'Penyesuaian susunan anggota tim sehubungan dengan alih tugas / mutasi pegawai.',
        klausul_menimbang: 'Bahwa sehubungan dengan adanya alih tugas dan mutasi pegawai di lingkungan Pengadilan Agama Indramayu, dipandang perlu melakukan penyesuaian susunan tim kerja;'
      };
      this.showModalSkRevisi = true;
    },

    closeSkRevisi() {
      this.showModalSkRevisi = false;
    },

    openBuilderFromRevisi() {
      if (!this.targetRevisiDoc) return;
      const targetVersion = (this.targetRevisiDoc.versi_aktif || 1) + 1;
      let cloned = JSON.parse(JSON.stringify(this.targetRevisiDoc));
      cloned.versi_aktif = targetVersion;
      cloned.members = JSON.parse(JSON.stringify(this.revisiMembers));

      this.normalizeSkBuilderDoc(cloned);

      // Sisipkan klausul amandemen di awal menimbang jika belum ada
      if (this.revisiForm.klausul_menimbang) {
        const klausul = this.revisiForm.klausul_menimbang.trim();
        if (klausul && !this.skBuilderDoc.naskah_utama.menimbang.includes(klausul)) {
          this.skBuilderDoc.naskah_utama.menimbang.unshift(klausul);
        }
      }

      // Sinkronkan personil hasil revisi ke Lampiran I (Tabel) dan Lampiran III (Bagan)
      const tableLamp = this.skBuilderDoc.lampiran.find(l => l.tipe === 'tabel');
      if (tableLamp) {
        tableLamp.data = this.convertMembersArrayToTableRows(this.revisiMembers);
      }
      this.syncBaganFromLampiranTabel(true);

      // Catat ke revisi_history
      const tglHariIni = new Date().toISOString().split('T')[0];
      if (!Array.isArray(this.skBuilderDoc.revisi_history)) this.skBuilderDoc.revisi_history = [];
      this.skBuilderDoc.revisi_history.push({
        versi: targetVersion,
        tgl_revisi: tglHariIni,
        catatan: this.revisiForm.catatan || 'Amandemen susunan tim',
        oleh: (this.globalState.user ? this.globalState.user.nama : 'Admin')
      });

      this.showModalSkRevisi = false;
      this.showModalSkBuilder = true;
    },

    async submitSkRevisi() {
      if (this.isSubmittingRevisi) return;
      if (!this.targetRevisiDoc) return;
      this.isSubmittingRevisi = true;
      try {
        if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
          throw new Error("Koneksi Firebase Firestore belum siap.");
        }

        const currentVer = this.targetRevisiDoc.versi_aktif || 1;
        const nextVer = currentVer + 1;
        const tglHariIni = new Date().toISOString().split('T')[0];

        let history = Array.isArray(this.targetRevisiDoc.revisi_history) ? [...this.targetRevisiDoc.revisi_history] : [];
        history.push({
          versi: nextVer,
          tgl_revisi: tglHariIni,
          catatan: this.revisiForm.catatan || 'Amandemen susunan tim',
          oleh: (this.globalState.user ? this.globalState.user.nama : 'Admin')
        });

        let cloned = JSON.parse(JSON.stringify(this.targetRevisiDoc));
        cloned.versi_aktif = nextVer;
        cloned.members = JSON.parse(JSON.stringify(this.revisiMembers));
        cloned.revisi_history = history;

        // Gunakan normalizeSkBuilderDoc pada objek sementara agar Lampiran I & III ikut ter-update rapi
        const backupBuilder = JSON.parse(JSON.stringify(this.skBuilderDoc));
        this.normalizeSkBuilderDoc(cloned);

        if (this.revisiForm.klausul_menimbang) {
          const klausul = this.revisiForm.klausul_menimbang.trim();
          if (klausul && !this.skBuilderDoc.naskah_utama.menimbang.includes(klausul)) {
            this.skBuilderDoc.naskah_utama.menimbang.unshift(klausul);
          }
        }

        const tableLamp = this.skBuilderDoc.lampiran.find(l => l.tipe === 'tabel');
        if (tableLamp) {
          tableLamp.data = this.convertMembersArrayToTableRows(this.revisiMembers);
        }
        this.syncBaganFromLampiranTabel(true);

        const updatedPayload = JSON.parse(JSON.stringify(this.skBuilderDoc));
        this.skBuilderDoc = backupBuilder;

        await TranskepFirebase.saveSkToFirestore(updatedPayload);
        this.isSubmittingRevisi = false;
        this.showModalSkRevisi = false;

        if (window.showNotify) {
          window.showNotify("Revisi Diterbitkan! 🎉", `SK "${updatedPayload.judul_sk}" (${updatedPayload.no_sk}) berhasil diperbarui ke Versi ${nextVer}.`, "success");
        }
      } catch (err) {
        this.isSubmittingRevisi = false;
        if (window.showNotify) {
          window.showNotify("Gagal Revisi", err.message || err.toString(), "error");
        }
      }
    }
  }
};

function UtilitiesDateNow() {
  const d = new Date();
  const pad = n => n < 10 ? '0' + n : n;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
