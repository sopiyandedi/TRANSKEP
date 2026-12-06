// =========================================================================
// FILE: sk/sk_pdf_compiler.js
// DESKRIPSI: Universal Headless PDF Compiler untuk Surat Keputusan (SK)
// STANDAR: Kertas F4 (215x330mm) / A4 (210x297mm), Portrait & Landscape dinamis,
//          Mendukung 4 Pejabat Penerbit (Ketua, Wakil Ketua, Panitera, Sekretaris)
// ENGINE: TRANSKEP Core v1.0.0 (Tahap 180)
// =========================================================================

const SK_BULAN_INDO_ = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const SK_ROMAWI_ = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV'
];

function escapeHtmlSkPdf_(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function toRomanSkPdf_(num) {
  const n = parseInt(num, 10);
  if (!n || n < 1) return String(num || 'I');
  return SK_ROMAWI_[n - 1] || String(n);
}

function formatTanggalSkPdf_(val) {
  if (!val || val === '-') return '....................';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const p = str.split('T')[0].split('-');
    const y = p[0];
    const m = parseInt(p[1], 10) - 1;
    const d = parseInt(p[2], 10);
    if (m >= 0 && m <= 11 && !isNaN(d)) {
      return d + ' ' + SK_BULAN_INDO_[m] + ' ' + y;
    }
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
    const p = str.split('/');
    const d = parseInt(p[0], 10);
    const m = parseInt(p[1], 10) - 1;
    const y = p[2];
    if (m >= 0 && m <= 11 && !isNaN(d)) {
      return d + ' ' + SK_BULAN_INDO_[m] + ' ' + y;
    }
  }
  return str;
}

function resolveSkIssuerInfoPdf_(pejabatPembuat, noSk, kodePenerbit) {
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
}

function buildSkNomorPreviewPdf_(kodeKlasifikasi, issuerKode, tglSk, pejabatPembuat) {
  const issuer = resolveSkIssuerInfoPdf_(pejabatPembuat, '', issuerKode);
  let cleanKode = String(kodeKlasifikasi || 'HM3.1.1').trim().replace(/^SK\./i, '').trim() || 'HM3.1.1';
  cleanKode = 'SK.' + cleanKode;
  let d = new Date();
  if (tglSk && /^\d{4}-\d{2}-\d{2}/.test(String(tglSk))) {
    const p = String(tglSk).split('-');
    d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  const monRoman = SK_ROMAWI_[d.getMonth()] || 'I';
  const year = d.getFullYear();
  return '.../' + issuer.satker + '/' + cleanKode + '/' + monRoman + '/' + year;
}

function getSkLogoDataUriPdf_() {
  return 'https://sso.pa-indramayu.go.id/img/logo_pa_indramayu_bw.png';
}

function sanitizeSkFieldPdf_(val, type, fallback) {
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
}

function sanitizeSkJudulPdf_(val) {
  return String(val || '')
    .replace(/\.(pdf|docx?)$/i, '')
    .replace(/\x0b/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/([A-Za-z0-9])(PADA\s+PENGADILAN\s+AGAMA\b|DI\s+LINGKUNGAN\s+PENGADILAN\s+AGAMA\b|DI\s+PENGADILAN\s+AGAMA\b)/gi, '$1 $2')
    .split('\n')
    .map(function (line) { return line.replace(/\s+/g, ' ').trim(); })
    .filter(Boolean)
    .join('\n');
}

function formatSkJudulHtmlPdf_(val) {
  const clean = sanitizeSkJudulPdf_(val || '');
  if (!clean) return escapeHtmlSkPdf_('[JUDUL KEPUTUSAN]');

  const MAX_AUTO = 44;
  const MAX_MANUAL = 50;
  const MAX_INSTANCE = 54;
  function isInstanceSeg(s) {
    return /^(?:(?:PADA|DI\s+LINGKUNGAN|DI)\s+PENGADILAN\s+(?:AGAMA|TINGGI)|PADA\s+MAHKAMAH\s+AGUNG)\b/i.test(String(s || '').trim());
  }
  const STOP_WORDS = {
    DAN: 1, ATAU: 1, DI: 1, KE: 1, DARI: 1, PADA: 1, UNTUK: 1, ATAS: 1,
    DALAM: 1, TERHADAP: 1, SEBAGAI: 1, YANG: 1, DENGAN: 1, TENTANG: 1,
    NOMOR: 1, SERTA: 1, BAGI: 1, OLEH: 1, MELALUI: 1, BERDASARKAN: 1
  };
  const SEMANTIC_STARTS = {
    SATUAN: 1, PADA: 1, DI: 1, TAHUN: 1, PERIODE: 1, ATAS: 1, UNTUK: 1, DALAM: 1, MENUJU: 1
  };

  function splitInstanceClause(seg) {
    const s = String(seg || '').trim();
    const m = s.match(/^(.{4,}?\S)\s+((?:(?:PADA|DI\s+LINGKUNGAN|DI)\s+PENGADILAN\s+(?:AGAMA|TINGGI)|PADA\s+MAHKAMAH\s+AGUNG)\b.*)$/i);
    if (m && m[1] && m[2]) return [m[1].trim(), m[2].trim()];
    return [s];
  }

  function splitPeriodClause(seg) {
    const s = String(seg || '').trim();
    if (s.length <= 36) return [s];
    const m = s.match(/^(.{8,}?\S)\s+((?:TAHUN\s+ANGGARAN|TAHUN\s+\d{4}|PERIODE|MASA\s+BAKTI|SEMESTER|TRIWULAN)\b.*)$/i);
    if (m && m[1] && m[2]) return [m[1].trim(), m[2].trim()];
    return [s];
  }

  function splitSemanticPhrase(seg, maxLen) {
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
  }

  function balanceDp(seg, maxLen) {
    const s = String(seg || '').trim();
    if (s.length <= maxLen) return [s];
    const words = s.split(' ').filter(Boolean);
    if (words.length <= 1) return [s];
    const n = words.length;
    function lineLen(i, j) {
      let len = j - i;
      for (let t = i; t <= j; t++) len += words[t].length;
      return len;
    }

    const kBase = Math.max(2, Math.ceil(s.length / 38));
    const maxTryK = Math.min(n, kBase + 1);
    for (let k = kBase; k <= maxTryK; k++) {
      const target = s.length / k;
      const dp = [];
      const prv = [];
      for (let r = 0; r <= k; r++) {
        dp.push(new Array(n + 1).fill(Infinity));
        prv.push(new Array(n + 1).fill(-1));
      }
      dp[0][0] = 0;

      for (let r = 1; r <= k; r++) {
        for (let j = r; j <= n - (k - r); j++) {
          for (let i = r - 1; i < j; i++) {
            if (!isFinite(dp[r - 1][i])) continue;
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

      if (isFinite(dp[k][n])) {
        const res = [];
        let cur = n;
        for (let r = k; r >= 1; r--) {
          const start = prv[r][cur];
          res.unshift(words.slice(start, cur).join(' '));
          cur = start;
        }
        if (!res.some(function (ln) { return ln.length > maxLen + 4; }) || k === maxTryK) {
          return res;
        }
      }
    }
    return [s];
  }

  const hasManual = clean.indexOf('\n') !== -1;
  const rawLines = hasManual
    ? clean.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
    : [clean];
  const lines = [];
  rawLines.forEach(function (rawLn) {
    splitInstanceClause(rawLn).forEach(function (segA) {
      if (hasManual && segA.length <= MAX_MANUAL) {
        lines.push(segA);
        return;
      }
      splitPeriodClause(segA).forEach(function (segB) {
        const segMax = isInstanceSeg(segB) ? MAX_INSTANCE : MAX_AUTO;
        splitSemanticPhrase(segB, segMax).forEach(function (segC) {
          balanceDp(segC, segMax).forEach(function (finalLn) {
            lines.push(finalLn);
          });
        });
      });
    });
  });
  return (lines.length > 0 ? lines : [clean]).map(escapeHtmlSkPdf_).join('<br>');
}

function sanitizeSkBaganJudulPdf_(judul, docJudul) {
  const s = sanitizeSkJudulPdf_(judul || '').replace(/\n+/g, ' ').trim();
  const isPollutedOrDefault = !s ||
    /^STRUKTUR\s+TIM\s+KERJA\b/i.test(s) ||
    /\b(?:URAIAN\s+TUGAS|TATA\s+KELOLA|URAIAN\s+JABATAN|PENERIMA\s+MANFAAT|SUMBER\s+DANA|MEMBERIKAN\s+ARAHAN|BERTANGGUNG\s+JAWAB)\b/i.test(s) ||
    s.length > 160 ||
    (/[;:]/.test(s) && !/^LAMPIRAN\s+[IVX0-9]+\s*:/i.test(s));
  if (isPollutedOrDefault) {
    const baseTitle = sanitizeSkJudulPdf_(docJudul || 'TIM KERJA')
      .replace(/\n+/g, ' ')
      .replace(/^\s*(?:SUSUNAN|STRUKTUR|URAIAN\s+TUGAS(?:\s+DAN\s+TATA\s+KELOLA)?)\s+/i, '')
      .trim();
    return ('STRUKTUR ' + (baseTitle || 'TIM KERJA')).toUpperCase();
  }
  return sanitizeSkJudulPdf_(judul).toUpperCase();
}

function parseInlineBoldSegsPdf_(text) {
  const str = String(text === null || text === undefined ? '' : text);
  if (!str) return [];
  const parts = str.split(/(\*\*[^*\r\n]+?\*\*)/g);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    if (p.indexOf('**') === 0 && p.lastIndexOf('**') === p.length - 2 && p.length > 4) {
      out.push({ text: p.slice(2, -2), bold: true });
    } else {
      out.push({ text: p, bold: false });
    }
  }
  return out.length > 0 ? out : [{ text: str, bold: false }];
}

function renderSkLampiranTeksPdf_(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks = [];
  let inSection = false;
  let underBullet = false;
  let activeKvBlock = null;

  const stripOuterBold = function (s) {
    const t = String(s || '').trim();
    return (t.indexOf('**') === 0 && t.lastIndexOf('**') === t.length - 2 && t.length > 4 && t.indexOf('**', 2) === t.length - 2)
      ? t.slice(2, -2).trim()
      : t;
  };

  const matchKvRow = function (line) {
    const mTab = line.match(/^(\s*)((?:\d+\.|[a-z]\.|[•●\-])\s+)?(.+?)(?:\t+| {2,}):\s*(.*)$/);
    if (mTab) return { marker: (mTab[2] || '').trim(), label: mTab[3].trim(), value: mTab[4].trim() };
    const mRp = line.match(/^(\s*)((?:\d+\.|[a-z]\.|[•●\-])\s+)?(.+?)\s*:\s*(Rp\.?\s*[\d.,-]+.*)$/i);
    if (mRp) return { marker: (mRp[2] || '').trim(), label: mRp[3].trim(), value: mRp[4].trim() };
    return null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      activeKvBlock = null;
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer' && blocks[blocks.length - 1].type !== 'section') {
        blocks.push({ type: 'spacer' });
      }
      continue;
    }

    const mSec = trimmed.match(/^(?:\*\*)?([A-Z])\.\s+(.+?)(?:\*\*)?$/);
    if (mSec) {
      activeKvBlock = null;
      inSection = true;
      underBullet = false;
      blocks.push({ type: 'section', marker: mSec[1] + '.', title: stripOuterBold(mSec[2]) });
      continue;
    }

    const kv = matchKvRow(rawLine);
    if (kv) {
      const indentLevel = underBullet ? 2 : (inSection ? 1 : 0);
      if (!activeKvBlock || activeKvBlock.indent !== indentLevel) {
        activeKvBlock = { type: 'kv_table', indent: indentLevel, rows: [] };
        blocks.push(activeKvBlock);
      }
      activeKvBlock.rows.push({
        marker: kv.marker,
        labelSegments: parseInlineBoldSegsPdf_(kv.label),
        valueSegments: parseInlineBoldSegsPdf_(kv.value)
      });
      continue;
    }

    activeKvBlock = null;

    const mBullet = rawLine.match(/^(\s*)[•●]\s+(.+)$/);
    if (mBullet) {
      underBullet = true;
      const rawContent = mBullet[2].trim();
      const hasExplicitBold = /\*\*[^*]+\*\*/.test(rawContent);
      let nextNonEmpty = '';
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() !== '') { nextNonEmpty = lines[j]; break; }
      }
      const nextIsSubList = /^\s*(?:\d+\.|[a-z]\.)\s+/.test(nextNonEmpty) || Boolean(matchKvRow(nextNonEmpty));
      const normalizedContent = (!hasExplicitBold && nextIsSubList) ? ('**' + rawContent + '**') : rawContent;
      blocks.push({
        type: 'bullet',
        indent: inSection ? 1 : 0,
        segments: parseInlineBoldSegsPdf_(normalizedContent)
      });
      continue;
    }

    const mList = rawLine.match(/^(\s*)(\d+\.|[a-z]\.)\s+(.+)$/);
    if (mList) {
      const isAlpha = /^[a-z]\.$/.test(mList[2]);
      const hasLeadingSpace = (mList[1] || '').length >= 2;
      const indentLevel = (underBullet || isAlpha || hasLeadingSpace) ? 2 : (inSection ? 1 : 0);
      blocks.push({
        type: 'list',
        marker: mList[2],
        indent: indentLevel,
        segments: parseInlineBoldSegsPdf_(mList[3].trim())
      });
      continue;
    }

    underBullet = false;
    blocks.push({
      type: 'paragraph',
      indent: inSection ? 1 : 0,
      segments: parseInlineBoldSegsPdf_(trimmed)
    });
  }

  while (blocks.length && blocks[blocks.length - 1].type === 'spacer') blocks.pop();

  const renderSegs = function (segs) {
    return (segs || []).map(function (s) {
      return s.bold ? ('<strong>' + escapeHtmlSkPdf_(s.text) + '</strong>') : escapeHtmlSkPdf_(s.text);
    }).join('');
  };

  if (!blocks.length) {
    return '<div style="font-size: 10.5pt; line-height: 1.5; text-align: justify; margin-top: 8px;">' + escapeHtmlSkPdf_(rawText || 'Belum ada uraian tugas tertulis.') + '</div>';
  }

  const indentMargin = function (lvl) { return lvl === 2 ? '32pt' : (lvl === 1 ? '16pt' : '0'); };
  let html = '<div style="font-size: 10.5pt; line-height: 1.45; margin-top: 8px;">';
  blocks.forEach(function (b) {
    if (b.type === 'spacer') {
      html += '<div style="height: 6pt;"></div>';
    } else if (b.type === 'section') {
      html += '<table style="width: 100%; border-collapse: collapse; margin-top: 8pt; margin-bottom: 2pt; page-break-inside: avoid;"><tr>' +
        '<td style="width: 16pt; font-weight: bold; vertical-align: top;">' + escapeHtmlSkPdf_(b.marker) + '</td>' +
        '<td style="font-weight: bold; vertical-align: top;">' + escapeHtmlSkPdf_(b.title) + '</td>' +
      '</tr></table>';
    } else if (b.type === 'bullet') {
      const ml = indentMargin(b.indent);
      html += '<table style="width: calc(100% - ' + ml + '); margin-left: ' + ml + '; border-collapse: collapse; margin-top: 4pt; margin-bottom: 2pt;"><tr>' +
        '<td style="width: 13pt; font-weight: bold; vertical-align: top;">&bull;</td>' +
        '<td style="vertical-align: top; text-align: justify;">' + renderSegs(b.segments) + '</td>' +
      '</tr></table>';
    } else if (b.type === 'list') {
      const ml = indentMargin(b.indent);
      html += '<table style="width: calc(100% - ' + ml + '); margin-left: ' + ml + '; border-collapse: collapse; margin-bottom: 1.5pt;"><tr>' +
        '<td style="width: 16pt; vertical-align: top;">' + escapeHtmlSkPdf_(b.marker) + '</td>' +
        '<td style="vertical-align: top; text-align: justify;">' + renderSegs(b.segments) + '</td>' +
      '</tr></table>';
    } else if (b.type === 'kv_table') {
      const ml = indentMargin(b.indent);
      html += '<table style="width: calc(100% - ' + ml + '); margin-left: ' + ml + '; border-collapse: collapse; margin-top: 2pt; margin-bottom: 3pt;">';
      b.rows.forEach(function (r) {
        html += '<tr style="page-break-inside: avoid;">' +
          (r.marker ? ('<td style="width: 16pt; vertical-align: top;">' + escapeHtmlSkPdf_(r.marker) + '</td>') : '') +
          '<td style="width: 52%; vertical-align: top; padding-right: 6pt;">' + renderSegs(r.labelSegments) + '</td>' +
          '<td style="width: 10pt; vertical-align: top; text-align: center;">:</td>' +
          '<td style="vertical-align: top; white-space: nowrap;">' + renderSegs(r.valueSegments) + '</td>' +
        '</tr>';
      });
      html += '</table>';
    } else if (b.type === 'paragraph') {
      html += '<div style="margin-left: ' + indentMargin(b.indent) + '; margin-bottom: 3pt; text-align: justify;">' + renderSegs(b.segments) + '</div>';
    }
  });
  html += '</div>';
  return html;
}

function renderSkLampiranBaganPdf_(data) {
  const b = (data && typeof data === 'object') ? data : {};
  const pengarahList = Array.isArray(b.pengarah_list) ? b.pengarah_list.filter(function (p) { return p && (p.nama || p.role); }) : [];
  const ketuaRole = (b.ketua && b.ketua.role) ? b.ketua.role : 'KETUA TIM';
  const ketuaNama = (b.ketua && b.ketua.nama) ? b.ketua.nama : '-';
  const sekRole = (b.sekretaris && b.sekretaris.role) ? b.sekretaris.role : 'SEKRETARIS';
  const sekNama = (b.sekretaris && b.sekretaris.nama) ? b.sekretaris.nama : '-';
  const anggotaList = Array.isArray(b.anggota_list) ? b.anggota_list : [];

  const renderBox = function (title, bodyHtml, extraStyle) {
    return '<table style="border: 3px double #000; border-collapse: collapse; margin: 0 auto; background: #fff;' + (extraStyle || '') + '">' +
      '<tr><td style="padding: 5px 14px; border-bottom: 1px solid #000; font-weight: bold; text-align: center; text-transform: uppercase; font-size: 10pt;">' + escapeHtmlSkPdf_(title) + '</td></tr>' +
      '<tr><td style="padding: 6px 14px; text-align: center; font-size: 10pt; line-height: 1.4;">' + bodyHtml + '</td></tr>' +
      '</table>';
  };

  let html = '<div style="margin-top: 12px; width: 100%; text-align: center;">';

  if (pengarahList.length > 0) {
    html += '<table style="margin: 0 auto; border-collapse: collapse;"><tr>';
    pengarahList.forEach(function (pg) {
      html += '<td style="padding: 0 8px; vertical-align: top;">' +
        renderBox(pg.role || 'PENGARAH', escapeHtmlSkPdf_(pg.nama || '-'), 'min-width: 190px;') +
        '</td>';
    });
    html += '</tr></table>';
    html += '<div style="width: 2px; height: 18px; background: #000; margin: 0 auto;"></div>';
  }

  html += renderBox(ketuaRole, escapeHtmlSkPdf_(ketuaNama), 'min-width: 240px; max-width: 340px;');

  // Garis penghubung tengah + cabang kanan Sekretaris
  html += '<table style="width: 100%; border-collapse: collapse; margin: 0 auto;">' +
    '<tr>' +
      '<td style="width: 50%; height: 22px;"></td>' +
      '<td style="width: 50%; border-left: 2px solid #000; height: 22px;"></td>' +
    '</tr>' +
    '<tr>' +
      '<td style="width: 50%;"></td>' +
      '<td style="width: 50%; border-left: 2px solid #000; padding: 0; vertical-align: middle;">' +
        '<table style="width: 100%; border-collapse: collapse;"><tr>' +
          '<td style="width: 26px; vertical-align: middle; padding: 0;"><div style="height: 2px; background: #000; width: 100%;"></div></td>' +
          '<td style="padding: 0; vertical-align: middle;">' + renderBox(sekRole, escapeHtmlSkPdf_(sekNama), 'min-width: 200px; width: 100%;') + '</td>' +
        '</tr></table>' +
      '</td>' +
    '</tr>' +
    '<tr>' +
      '<td style="width: 50%; height: 22px;"></td>' +
      '<td style="width: 50%; border-left: 2px solid #000; height: 22px;"></td>' +
    '</tr>' +
  '</table>';

  let anggotaHtml = '';
  if (anggotaList.length === 0) {
    anggotaHtml = '-';
  } else {
    anggotaHtml = '<table style="width: 100%; border-collapse: collapse; text-align: left;">';
    anggotaList.forEach(function (ag, idx) {
      anggotaHtml += '<tr>' +
        '<td style="width: 22px; vertical-align: top; padding: 1px 0;">' + (idx + 1) + '.</td>' +
        '<td style="vertical-align: top; padding: 1px 0;">' + escapeHtmlSkPdf_((ag && ag.nama) ? ag.nama : '-') + '</td>' +
      '</tr>';
    });
    anggotaHtml += '</table>';
  }
  html += renderBox('ANGGOTA', anggotaHtml, 'min-width: 300px; max-width: 420px; width: 65%;');
  html += '</div>';
  return html;
}

function buildSkLegalHtml_(skDoc, opts) {
  const doc = skDoc || {};
  const nu = doc.naskah_utama || {};
  const options = opts || {};
  const portraitDim = '215mm 330mm';
  const landscapeDim = '330mm 215mm';

  const issuer = resolveSkIssuerInfoPdf_(nu.pejabat_pembuat, doc.no_sk, nu.pejabat_penerbit_kode);
  const pejabatPembuatUpper = String(nu.pejabat_pembuat || issuer.upper || 'KETUA PENGADILAN AGAMA INDRAMAYU').trim();
  const noSkStr = String(doc.no_sk || '').trim() || buildSkNomorPreviewPdf_(nu.kode_klasifikasi, issuer.kode, doc.tgl_sk, pejabatPembuatUpper);
  const judulClean = sanitizeSkJudulPdf_(doc.judul_sk || '[JUDUL KEPUTUSAN]').replace(/\n+/g, ' ').trim() || '[JUDUL KEPUTUSAN]';
  const judulHtml = formatSkJudulHtmlPdf_(doc.judul_sk || '[JUDUL KEPUTUSAN]');
  const tempatSk = String(nu.tempat_sk || 'Indramayu').trim() || 'Indramayu';
  const tglIndo = sanitizeSkFieldPdf_(nu.tgl_sk_teks, 'tgl_teks', formatTanggalSkPdf_(doc.tgl_sk)) || formatTanggalSkPdf_(doc.tgl_sk);

  const pjTtd = nu.pejabat || {};
  const jabTtd = sanitizeSkFieldPdf_(pjTtd.jabatan, 'jabatan', issuer.jabatanTtd || 'Ketua,');
  const namaTtd = String(pjTtd.nama || '-').trim();
  const nipTtd = String(pjTtd.nip || '').trim();
  const showTtdNip = issuer.kode !== 'ketua' && !/^ketua\b/i.test(jabTtd);
  const ttdNipHtml = (showTtdNip && nipTtd) ? ('<div style="font-size: 10pt;">NIP. ' + escapeHtmlSkPdf_(nipTtd) + '</div>') : '';

  const logoSrc = options.logoSrc !== undefined ? options.logoSrc : getSkLogoDataUriPdf_();
  const logoHtml = logoSrc
    ? '<img src="' + escapeHtmlSkPdf_(logoSrc) + '" alt="Logo" style="width: 25mm; height: 30.5mm; object-fit: contain; display: block; margin: 0 auto;" />'
    : '<div style="width: 25mm; height: 30.5mm; border: 1.5px solid #000; text-align: center; line-height: 30.5mm; font-weight: bold; font-size: 9pt; margin: 0 auto;">PA-IMY</div>';

  const renderBulletItems = function (arr, mode, rowOpts) {
    const list = Array.isArray(arr) ? arr.filter(function (x) { return String(x || '').trim() !== ''; }) : [];
    if (list.length === 0) return '';
    const rowPb = (rowOpts && rowOpts.tight) ? '0px' : '3px';
    let out = '<table style="width: 100%; border-collapse: collapse;">';
    list.forEach(function (val, idx) {
      let marker = '';
      if (mode === 'alpha') {
        marker = String.fromCharCode(97 + idx) + '.';
      } else if (mode === 'num_always' || list.length > 1) {
        marker = (idx + 1) + '.';
      }
      out += '<tr>' +
        (marker ? '<td style="width: 22px; vertical-align: top; padding: 0 4px ' + rowPb + ' 0;">' + marker + '</td>' : '') +
        '<td style="vertical-align: top; text-align: justify; padding: 0 0 ' + rowPb + ' 0;">' + escapeHtmlSkPdf_(val) + '</td>' +
      '</tr>';
    });
    out += '</table>';
    return out;
  };

  const membacaArr = (Array.isArray(nu.membaca) ? nu.membaca : []).filter(function (x) {
    const s = String(x || '').trim();
    return s !== '' && s !== '-';
  });
  const menimbangArr = Array.isArray(nu.menimbang) ? nu.menimbang : [];
  const mengingatArr = Array.isArray(nu.mengingat) ? nu.mengingat : [];
  const memperhatikanArr = (Array.isArray(nu.memperhatikan) ? nu.memperhatikan : []).filter(function (x) {
    const s = String(x || '').trim();
    return s !== '' && s !== '-';
  });
  const diktumArr = Array.isArray(nu.diktum) ? nu.diktum : [];
  const tembusanArr = (Array.isArray(nu.tembusan) ? nu.tembusan : []).filter(function (x) {
    return String(x || '').trim() !== '';
  });

  const menetapkanStr = (nu.menetapkan && String(nu.menetapkan).trim())
    ? String(nu.menetapkan).trim()
    : ('KEPUTUSAN ' + pejabatPembuatUpper + ' TENTANG ' + judulClean + '.').toUpperCase();

  let konsideransHtml = '<table style="width: 100%; border-collapse: collapse; margin-top: 28pt; font-size: 12pt; line-height: 1.4;">';
  const addRow = function (label, contentHtml, boldLabel, boldContent) {
    konsideransHtml += '<tr>' +
      '<td style="width: 118px; vertical-align: top; padding: 0 0 12pt 0;' + (boldLabel ? ' font-weight: bold;' : '') + '">' + escapeHtmlSkPdf_(label) + '</td>' +
      '<td style="width: 14px; vertical-align: top; text-align: center; padding: 0 0 12pt 0;">:</td>' +
      '<td style="vertical-align: top; text-align: justify; padding: 0 0 12pt 0;' + (boldContent ? ' font-weight: bold; text-transform: uppercase;' : '') + '">' + contentHtml + '</td>' +
    '</tr>';
  };

  if (membacaArr.length > 0) addRow('Membaca', renderBulletItems(membacaArr, 'num_auto'), false, false);
  if (menimbangArr.length > 0) addRow('Menimbang', renderBulletItems(menimbangArr, 'alpha'), false, false);
  if (mengingatArr.length > 0) addRow('Mengingat', renderBulletItems(mengingatArr, 'num_always'), false, false);
  if (memperhatikanArr.length > 0) addRow('Memperhatikan', renderBulletItems(memperhatikanArr, 'num_auto'), false, false);

  konsideransHtml += '<tr><td colspan="3" style="text-align: center; font-weight: bold; letter-spacing: 3px; padding: 14pt 0 14pt 0;">MEMUTUSKAN :</td></tr>';
  addRow('Menetapkan', escapeHtmlSkPdf_(menetapkanStr), false, true);

  diktumArr.forEach(function (d) {
    if (!d) return;
    const isiHtml = escapeHtmlSkPdf_(d.isi || '').replace(/\n/g, '<br>');
    addRow(d.label || 'KESATU', isiHtml, false, false);
  });
  konsideransHtml += '</table>';

  const ttdBlock = '<table style="width: 100%; border-collapse: collapse; margin-top: 42pt; page-break-inside: avoid; font-size: 12pt;">' +
    '<tr>' +
      '<td></td>' +
      '<td style="width: 270px; vertical-align: top;">' +
        '<div style="display: inline-block; border-bottom: 1px solid #000; padding-bottom: 4px;">' +
          '<table style="border-collapse: collapse;">' +
            '<tr><td style="width: 105px; white-space: nowrap; vertical-align: top; padding: 1px 0;">Ditetapkan di</td><td style="width: 12px; text-align: center; vertical-align: top; padding: 1px 0;">:</td><td style="white-space: nowrap; vertical-align: top; padding: 1px 0;">' + escapeHtmlSkPdf_(tempatSk) + '</td></tr>' +
            '<tr><td style="white-space: nowrap; vertical-align: top; padding: 1px 0;">Pada tanggal</td><td style="text-align: center; vertical-align: top; padding: 1px 0;">:</td><td style="white-space: nowrap; vertical-align: top; padding: 1px 0;">' + escapeHtmlSkPdf_(tglIndo) + '</td></tr>' +
          '</table>' +
        '</div>' +
        '<div style="font-weight: bold; margin-top: 4pt;">' + escapeHtmlSkPdf_(jabTtd) + '</div>' +
        '<div style="height: 60pt;"></div>' +
        '<div style="font-weight: bold;">' + escapeHtmlSkPdf_(namaTtd) + '</div>' +
        ttdNipHtml +
      '</td>' +
    '</tr>' +
  '</table>';

  let tembusanHtml = '';
  if (tembusanArr.length > 0) {
    tembusanHtml = '<div style="margin-top: 24pt; line-height: 1.15; font-size: 10pt; page-break-inside: avoid;">' +
      '<div style="margin-bottom: 1px;">Salinan Keputusan ini disampaikan kepada :</div>' +
      renderBulletItems(tembusanArr, 'num_always', { tight: true }) +
    '</div>';
  }

  const activeLamps = (Array.isArray(doc.lampiran) ? doc.lampiran : []).filter(function (l) {
    return l && l.aktif !== false;
  });

  let lampiranHtml = '';
  activeLamps.forEach(function (lamp, idx) {
    const isLandscape = String(lamp.orientasi || 'portrait').toLowerCase() === 'landscape';
    const wrapClass = isLandscape ? 'sk-page-landscape' : 'sk-page-portrait';
    const romanIdx = toRomanSkPdf_(idx + 1);

    let bodyHtml = '';
    if (lamp.tipe === 'tabel') {
      const hdr = lamp.kolom_headers || {};
      const rows = Array.isArray(lamp.data) ? lamp.data : [];
      bodyHtml += '<table class="sk-table">' +
        '<thead><tr>' +
          '<th style="width: 34px; text-align: center;">' + escapeHtmlSkPdf_(hdr.no || 'No') + '</th>' +
          '<th>' + escapeHtmlSkPdf_(hdr.nama || 'Nama') + '</th>' +
          '<th>' + escapeHtmlSkPdf_(hdr.jabatan_dinas || 'Jabatan Dalam Dinas') + '</th>' +
          '<th>' + escapeHtmlSkPdf_(hdr.jabatan_tim || 'Jabatan Tim') + '</th>' +
          (lamp.show_extra_col ? '<th>' + escapeHtmlSkPdf_(hdr.extra || 'Keterangan') + '</th>' : '') +
        '</tr></thead><tbody>';
      if (rows.length === 0) {
        bodyHtml += '<tr><td colspan="' + (lamp.show_extra_col ? 5 : 4) + '" style="text-align: center; font-style: italic; padding: 10px;">Belum ada anggota tim terdaftar.</td></tr>';
      } else {
        rows.forEach(function (r, rIdx) {
          bodyHtml += '<tr style="page-break-inside: avoid;">' +
            '<td style="text-align: center;">' + (rIdx + 1) + '</td>' +
            '<td><div>' + escapeHtmlSkPdf_((r && r.nama) || '-') + '</div>' +
              ((lamp.show_nip && r && r.nip) ? '<div style="font-size: 9.5pt;">NIP. ' + escapeHtmlSkPdf_(r.nip) + '</div>' : '') +
            '</td>' +
            '<td>' + escapeHtmlSkPdf_((r && r.jabatan_dinas) || '-') + '</td>' +
            '<td>' + escapeHtmlSkPdf_((r && r.jabatan_tim) || '-') + '</td>' +
            (lamp.show_extra_col ? '<td>' + escapeHtmlSkPdf_((r && r.extra) || '-') + '</td>' : '') +
          '</tr>';
        });
      }
      bodyHtml += '</tbody></table>';
    } else if (lamp.tipe === 'teks') {
      bodyHtml += renderSkLampiranTeksPdf_(lamp.data || 'Belum ada uraian tugas tertulis.');
    } else if (lamp.tipe === 'bagan_struktur') {
      bodyHtml += renderSkLampiranBaganPdf_(lamp.data);
    }

    const lampTtd = '<table style="width: 100%; border-collapse: collapse; margin-top: 38pt; page-break-inside: avoid; font-size: 10.5pt;">' +
      '<tr>' +
        '<td></td>' +
        '<td style="width: 245px; vertical-align: top;">' +
          '<div style="font-weight: bold;">' + escapeHtmlSkPdf_(jabTtd) + '</div>' +
          '<div style="height: 60pt;"></div>' +
          '<div style="font-weight: bold;">' + escapeHtmlSkPdf_(namaTtd) + '</div>' +
          ttdNipHtml +
        '</td>' +
      '</tr>' +
    '</table>';

    lampiranHtml += '<div class="' + wrapClass + '" style="page-break-before: always;">' +
      '<table style="width: 100%; border-collapse: collapse; margin-bottom: 0;">' +
        '<tr>' +
          '<td></td>' +
          '<td style="width: 320px; vertical-align: top;">' +
            '<div style="font-size: 11pt; font-weight: bold; line-height: 1.3;">Lampiran ' + romanIdx + '</div>' +
            '<div style="font-size: 9pt; line-height: 1.35;">Keputusan ' + escapeHtmlSkPdf_(issuer.title) + '</div>' +
            '<table style="width: 100%; border-collapse: collapse; margin-top: 1px; font-size: 9pt; line-height: 1.35;">' +
              '<tr><td style="width: 56px; white-space: nowrap; vertical-align: top;">Nomor</td><td style="width: 10px; text-align: center; vertical-align: top;">:</td><td style="vertical-align: top;">' + escapeHtmlSkPdf_(noSkStr) + '</td></tr>' +
              '<tr><td style="white-space: nowrap; vertical-align: top;">Tanggal</td><td style="text-align: center; vertical-align: top;">:</td><td style="vertical-align: top;">' + escapeHtmlSkPdf_(tglIndo) + '</td></tr>' +
            '</table>' +
          '</td>' +
        '</tr>' +
      '</table>' +
      '<div style="text-align: center; font-weight: bold; text-transform: uppercase; font-size: 11pt; margin: 28pt auto 15pt auto; max-width: 92%; line-height: 1.35;">' + formatSkJudulHtmlPdf_(lamp.tipe === 'bagan_struktur' ? sanitizeSkBaganJudulPdf_(lamp.judul, doc.judul_sk) : (lamp.judul || '')) + '</div>' +
      bodyHtml +
      lampTtd +
    '</div>';
  });

  const css =
    '@page { size: ' + portraitDim + '; margin: 15mm 15mm 15mm 19mm; }\n' +
    '@page sk_landscape { size: ' + landscapeDim + '; margin: 15mm 14mm 15mm 16mm; }\n' +
    '.sk-page-landscape { page: sk_landscape; }\n' +
    'body { font-family: "Bookman Old Style", "Times New Roman", Times, serif; font-size: 12pt; color: #000; line-height: 1.4; margin: 0; padding: 0; }\n' +
    '.sk-table { width: 100%; border-collapse: collapse; font-size: 10pt; margin-top: 6px; }\n' +
    '.sk-table th, .sk-table td { border: 1px solid #000; padding: 5px 7px; vertical-align: top; }\n' +
    '.sk-table th { background: #f2f2f2; font-weight: bold; text-align: center; }\n';

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body>' +
    '<div class="sk-page-portrait">' +
      '<div style="text-align: center;">' +
        logoHtml +
        '<div style="font-weight: bold; text-transform: uppercase; font-size: 12pt; margin-top: 15pt;">' + escapeHtmlSkPdf_(pejabatPembuatUpper) + '</div>' +
        '<div style="font-weight: bold; text-transform: uppercase; font-size: 12pt; margin-top: 45pt;">KEPUTUSAN ' + escapeHtmlSkPdf_(pejabatPembuatUpper) + '</div>' +
        '<div style="font-weight: bold; font-size: 12pt; margin-top: 15pt;">Nomor : ' + escapeHtmlSkPdf_(noSkStr) + '</div>' +
        '<div style="font-weight: bold; text-transform: uppercase; font-size: 12pt; margin-top: 15pt;">TENTANG</div>' +
        '<div style="font-weight: bold; text-transform: uppercase; font-size: 12pt; max-width: 92%; margin: 15pt auto 0 auto; line-height: 1.35;">' + judulHtml + '</div>' +
        '<div style="font-weight: bold; text-transform: uppercase; font-size: 12pt; margin-top: 28pt;">' + escapeHtmlSkPdf_(pejabatPembuatUpper) + '</div>' +
      '</div>' +
      konsideransHtml +
      ttdBlock +
      tembusanHtml +
    '</div>' +
    lampiranHtml +
  '</body></html>';
}

function generateSkPdfBase64_(skDoc) {
  const doc = skDoc || {};
  const cleanTitle = String(doc.judul_sk || 'SK_PA_Indramayu').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'SK';
  const noStr = String(doc.no_sk || '').trim();
  const noSeg = noStr.indexOf('/') !== -1 ? noStr.split('/')[0].trim() : (noStr || 'draft');
  const noTag = String(noSeg).replace(/[^a-zA-Z0-9.-]/g, '_') || 'draft';
  const pdfFileName = 'SK_' + cleanTitle + '_' + noTag + '.pdf';

  const fullHtml = buildSkLegalHtml_(doc, {});
  try {
    const htmlOutput = HtmlService.createHtmlOutput(fullHtml);
    const pdfBlob = htmlOutput.getAs('application/pdf').setName(pdfFileName);
    const pdfBytes = pdfBlob.getBytes();
    if (pdfBytes && pdfBytes.length > 200) {
      return {
        pdf_base64: Utilities.base64Encode(pdfBytes),
        pdf_filename: pdfFileName,
        html_length: fullHtml.length
      };
    }
  } catch (errPdf1) {
    Logger.log('⚠️ [generateSkPdfBase64_] Percobaan 1 gagal: ' + errPdf1.toString() + '. Beralih ke fallback tanpa gambar...');
  }

  const fallbackHtml = buildSkLegalHtml_(doc, { logoSrc: '' });
  const htmlOutputFallback = HtmlService.createHtmlOutput(fallbackHtml);
  const pdfBlobFallback = htmlOutputFallback.getAs('application/pdf').setName(pdfFileName);
  return {
    pdf_base64: Utilities.base64Encode(pdfBlobFallback.getBytes()),
    pdf_filename: pdfFileName,
    html_length: fallbackHtml.length
  };
}
