// ========================================================
// FILE: transkep-web/modules/sk/sk_docx_exporter.js
// GENERATOR NATIVE OPENXML MS WORD (.docx) UNTUK SMART SK
// ========================================================
(function (root) {
  'use strict';

  function utf8Encode(str) {
    const s = String(str === null || str === undefined ? '' : str);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s);
    }
    const enc = unescape(encodeURIComponent(s));
    const arr = new Uint8Array(enc.length);
    for (let i = 0; i < enc.length; i++) {
      arr[i] = enc.charCodeAt(i);
    }
    return arr;
  }

  let crcTable = null;
  function getCrcTable() {
    if (crcTable) return crcTable;
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[n] = c >>> 0;
    }
    return crcTable;
  }

  function crc32(bytes) {
    const tbl = getCrcTable();
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      c = tbl[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function writeUint16LE(view, offset, val) {
    view[offset] = val & 0xFF;
    view[offset + 1] = (val >>> 8) & 0xFF;
  }

  function writeUint32LE(view, offset, val) {
    view[offset] = val & 0xFF;
    view[offset + 1] = (val >>> 8) & 0xFF;
    view[offset + 2] = (val >>> 16) & 0xFF;
    view[offset + 3] = (val >>> 24) & 0xFF;
  }

  function buildZipBytes(entries) {
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;
    const dosTime = 0x5800;
    const dosDate = 0x5B86;

    entries.forEach((entry) => {
      const nameBytes = utf8Encode(entry.name);
      const dataBytes = entry.data instanceof Uint8Array
        ? entry.data
        : utf8Encode(String(entry.data || ''));
      const sum = crc32(dataBytes);
      const len = dataBytes.length;

      const lfh = new Uint8Array(30 + nameBytes.length);
      writeUint32LE(lfh, 0, 0x04034B50);
      writeUint16LE(lfh, 4, 20);
      writeUint16LE(lfh, 6, 0x0800);
      writeUint16LE(lfh, 8, 0);
      writeUint16LE(lfh, 10, dosTime);
      writeUint16LE(lfh, 12, dosDate);
      writeUint32LE(lfh, 14, sum);
      writeUint32LE(lfh, 18, len);
      writeUint32LE(lfh, 22, len);
      writeUint16LE(lfh, 26, nameBytes.length);
      writeUint16LE(lfh, 28, 0);
      lfh.set(nameBytes, 30);

      localChunks.push(lfh, dataBytes);

      const cdh = new Uint8Array(46 + nameBytes.length);
      writeUint32LE(cdh, 0, 0x02014B50);
      writeUint16LE(cdh, 4, 20);
      writeUint16LE(cdh, 6, 20);
      writeUint16LE(cdh, 8, 0x0800);
      writeUint16LE(cdh, 10, 0);
      writeUint16LE(cdh, 12, dosTime);
      writeUint16LE(cdh, 14, dosDate);
      writeUint32LE(cdh, 16, sum);
      writeUint32LE(cdh, 20, len);
      writeUint32LE(cdh, 24, len);
      writeUint16LE(cdh, 28, nameBytes.length);
      writeUint16LE(cdh, 30, 0);
      writeUint16LE(cdh, 32, 0);
      writeUint16LE(cdh, 34, 0);
      writeUint16LE(cdh, 36, 0);
      writeUint32LE(cdh, 38, 0);
      writeUint32LE(cdh, 42, offset);
      cdh.set(nameBytes, 46);

      centralChunks.push(cdh);
      offset += lfh.length + dataBytes.length;
    });

    let cdSize = 0;
    centralChunks.forEach((c) => { cdSize += c.length; });

    const eocd = new Uint8Array(22);
    writeUint32LE(eocd, 0, 0x06054B50);
    writeUint16LE(eocd, 4, 0);
    writeUint16LE(eocd, 6, 0);
    writeUint16LE(eocd, 8, entries.length);
    writeUint16LE(eocd, 10, entries.length);
    writeUint32LE(eocd, 12, cdSize);
    writeUint32LE(eocd, 16, offset);
    writeUint16LE(eocd, 20, 0);

    const totalLen = offset + cdSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localChunks.forEach((c) => { out.set(c, pos); pos += c.length; });
    centralChunks.forEach((c) => { out.set(c, pos); pos += c.length; });
    out.set(eocd, pos);
    return out;
  }

  function escXml(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function makeRun(text, opts) {
    const o = opts || {};
    const szHalf = o.sz || 24;
    const fontName = o.font || 'Bookman Old Style';
    const rPrParts = [
      `<w:rFonts w:ascii="${escXml(fontName)}" w:hAnsi="${escXml(fontName)}" w:cs="${escXml(fontName)}"/>`
    ];
    if (o.bold) rPrParts.push('<w:b/>');
    if (o.italic) rPrParts.push('<w:i/>');
    rPrParts.push(`<w:color w:val="${o.color || '000000'}"/>`);
    if (o.charSpacing) rPrParts.push(`<w:spacing w:val="${o.charSpacing}"/>`);
    rPrParts.push(`<w:sz w:val="${szHalf}"/><w:szCs w:val="${szHalf}"/>`);
    const rPr = `<w:rPr>${rPrParts.join('')}</w:rPr>`;

    const raw = String(text === null || text === undefined ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (raw === '') {
      return `<w:r>${rPr}<w:t xml:space="preserve"></w:t></w:r>`;
    }
    const lines = raw.split('\n');
    const body = lines.map((ln, idx) => {
      const br = idx > 0 ? '<w:br/>' : '';
      return `${br}<w:t xml:space="preserve">${escXml(ln)}</w:t>`;
    }).join('');
    return `<w:r>${rPr}${body}</w:r>`;
  }

  function makeRunsFromSegments(segments, baseOpts) {
    const segs = Array.isArray(segments) && segments.length ? segments : [{ text: '', bold: false }];
    return segs.map((s) => makeRun(s.text || '', Object.assign({}, baseOpts, { bold: Boolean(s.bold || (baseOpts && baseOpts.bold)) }))).join('');
  }

  function makePara(runsXml, pOpts) {
    const o = pOpts || {};
    const pPrParts = [];
    if (o.keepNext) pPrParts.push('<w:keepNext/>');
    if (o.keepLines) pPrParts.push('<w:keepLines/>');
    if (o.borderBottom) {
      pPrParts.push(`<w:pBdr><w:bottom w:val="single" w:sz="${o.borderBottom}" w:space="2" w:color="000000"/></w:pBdr>`);
    }
    const spBefore = o.before !== undefined ? o.before : 0;
    const spAfter = o.after !== undefined ? o.after : 0;
    const spLine = o.line !== undefined ? o.line : 276;
    const spRule = o.lineRule || 'auto';
    pPrParts.push(`<w:spacing w:before="${spBefore}" w:after="${spAfter}" w:line="${spLine}" w:lineRule="${spRule}"/>`);
    if (o.indentLeft) {
      pPrParts.push(`<w:ind w:left="${o.indentLeft}"/>`);
    }
    if (o.jc) {
      pPrParts.push(`<w:jc w:val="${o.jc}"/>`);
    }
    if (o.sectPrXml) {
      pPrParts.push(o.sectPrXml);
    }
    const pPr = `<w:pPr>${pPrParts.join('')}</w:pPr>`;
    return `<w:p>${pPr}${runsXml || ''}</w:p>`;
  }

  function makeTcBordersXml(b) {
    if (!b) {
      return '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>';
    }
    const side = (tag, spec) => {
      if (!spec) return `<w:${tag} w:val="nil"/>`;
      return `<w:${tag} w:val="${spec.val || 'single'}" w:sz="${spec.sz || 4}" w:space="0" w:color="${spec.color || '000000'}"/>`;
    };
    return `<w:tcBorders>${side('top', b.top)}${side('left', b.left)}${side('bottom', b.bottom)}${side('right', b.right)}</w:tcBorders>`;
  }

  function makeCell(innerParaXml, opts) {
    const o = opts || {};
    const pr = [];
    pr.push(`<w:tcW w:w="${o.w || 1000}" w:type="dxa"/>`);
    if (o.gridSpan && o.gridSpan > 1) pr.push(`<w:gridSpan w:val="${o.gridSpan}"/>`);
    if (o.borders !== undefined) pr.push(makeTcBordersXml(o.borders));
    if (o.fill) pr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`);
    if (o.noWrap) pr.push('<w:noWrap/>');
    if (o.mar) {
      const m = o.mar;
      pr.push(`<w:tcMar><w:top w:w="${m.top || 0}" w:type="dxa"/><w:left w:w="${m.left || 0}" w:type="dxa"/><w:bottom w:w="${m.bottom || 0}" w:type="dxa"/><w:right w:w="${m.right || 0}" w:type="dxa"/></w:tcMar>`);
    }
    pr.push(`<w:vAlign w:val="${o.vAlign || 'top'}"/>`);
    let safeInner = innerParaXml && innerParaXml.trim() ? innerParaXml : makePara('');
    // OOXML §17.4.66: setiap <w:tc> wajib diakhiri oleh elemen blok <w:p>, tidak boleh langsung </w:tbl></w:tc>
    if (safeInner.trim().endsWith('</w:tbl>')) {
      safeInner += makePara('', { line: 20, lineRule: 'exact' });
    }
    return `<w:tc><w:tcPr>${pr.join('')}</w:tcPr>${safeInner}</w:tc>`;
  }

  function makeTable(colWidths, rowsXml, opts) {
    const o = opts || {};
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const tblPr = [];
    tblPr.push(`<w:tblW w:w="${o.w || totalW}" w:type="dxa"/>`);
    if (o.jc) tblPr.push(`<w:jc w:val="${o.jc}"/>`);
    if (o.bordered) {
      tblPr.push('<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders>');
    } else if (o.doubleBox) {
      tblPr.push('<w:tblBorders><w:top w:val="double" w:sz="6" w:space="0" w:color="000000"/><w:left w:val="double" w:sz="6" w:space="0" w:color="000000"/><w:bottom w:val="double" w:sz="6" w:space="0" w:color="000000"/><w:right w:val="double" w:sz="6" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="nil"/></w:tblBorders>');
    } else {
      tblPr.push('<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>');
    }
    tblPr.push('<w:tblLayout w:type="fixed"/>');
    tblPr.push('<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>');
    const grid = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
    return `<w:tbl><w:tblPr>${tblPr.join('')}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>`;
  }

  function makeLogoDrawingPara(rId) {
    if (!rId) return '';
    // 25mm x 30.5mm -> 900000 x 1098000 EMUs
    const cx = 900000;
    const cy = 1098000;
    const drawing =
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
        `<wp:extent cx="${cx}" cy="${cy}"/>` +
        `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
        `<wp:docPr id="1" name="Logo PA Indramayu"/>` +
        `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
        `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
          `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
            `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
              `<pic:nvPicPr><pic:cNvPr id="1" name="logo_pa_bw.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
              `<pic:blipFill><a:blip r:embed="${escXml(rId)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
              `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
            `</pic:pic>` +
          `</a:graphicData>` +
        `</a:graphic>` +
      `</wp:inline></w:drawing></w:r>`;
    return makePara(drawing, { jc: 'center', before: 0, after: 0, line: 240 });
  }

  function sectPrXml(isLandscape) {
    if (isLandscape) {
      // Legal Landscape 14.0in x 8.5in, margins 15mm / 14mm / 15mm / 16mm
      return '<w:sectPr><w:pgSz w:w="20160" w:h="12240" w:orient="landscape"/><w:pgMar w:top="850" w:right="794" w:bottom="850" w:left="907" w:header="284" w:footer="284" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';
    }
    // Legal Portrait 8.5in x 14.0in, margins 15mm / 15mm / 15mm / 19mm
    return '<w:sectPr><w:pgSz w:w="12240" w:h="20160"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="1077" w:header="284" w:footer="284" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';
  }

  function renderTtdBlockDocx(opts) {
    const o = opts || {};
    const pageW = o.isLandscape ? 18459 : 10313;
    const isMain = Boolean(o.isMain);
    const szBody = 24;
    const beforeTop = isMain ? 560 : 520;

    if (isMain) {
      const placeStr = String(o.tempatSk || 'Indramayu');
      const tglStr = String(o.tglIndo || '....................');
      const lblColW = 1850;
      const colSepW = 200;
      const dateColW = Math.min(3400, Math.max(1950, Math.max(placeStr.length, tglStr.length) * 134 + 140));
      const leftPad = Math.max(4200, pageW - lblColW - colSepW - dateColW - 220);
      const tailPad = Math.max(100, pageW - leftPad - lblColW - colSepW - dateColW);
      const colWidths = [leftPad, lblColW, colSepW, dateColW, tailPad];
      const ulBorder = { bottom: { val: 'single', sz: 6, color: '000000' } };

      const r1 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 20, lineRule: 'exact', keepNext: true }), { w: leftPad }) +
        makeCell(makePara(makeRun('Ditetapkan di', { sz: 24 }), { before: beforeTop, after: 0, line: 260, keepNext: true }), { w: lblColW, noWrap: true }) +
        makeCell(makePara(makeRun(':', { sz: 24 }), { jc: 'center', before: beforeTop, after: 0, line: 260, keepNext: true }), { w: colSepW, noWrap: true }) +
        makeCell(makePara(makeRun(placeStr, { sz: 24 }), { before: beforeTop, after: 0, line: 260, keepNext: true }), { w: dateColW, noWrap: true }) +
        makeCell(makePara('', { line: 20, lineRule: 'exact', keepNext: true }), { w: tailPad }) +
      `</w:tr>`;

      const r2 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 20, lineRule: 'exact', keepNext: true }), { w: leftPad }) +
        makeCell(makePara(makeRun('Pada tanggal', { sz: 24 }), { before: 0, after: 40, line: 260, keepNext: true }), { w: lblColW, noWrap: true, borders: ulBorder }) +
        makeCell(makePara(makeRun(':', { sz: 24 }), { jc: 'center', before: 0, after: 40, line: 260, keepNext: true }), { w: colSepW, noWrap: true, borders: ulBorder }) +
        makeCell(makePara(makeRun(tglStr, { sz: 24 }), { before: 0, after: 40, line: 260, keepNext: true }), { w: dateColW, noWrap: true, borders: ulBorder }) +
        makeCell(makePara('', { line: 20, lineRule: 'exact', keepNext: true }), { w: tailPad }) +
      `</w:tr>`;

      const r3 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: leftPad }) +
        makeCell(
          makePara(makeRun(o.jabTtd || 'Ketua,', { bold: true, sz: 24 }), { before: 80, line: 280, keepNext: true }) +
          makePara(makeRun(o.namaTtd || '-', { bold: true, sz: 24 }), { before: 1200, line: 280 }) +
          (o.showNip && o.nipTtd ? makePara(makeRun('NIP. ' + o.nipTtd, { sz: 20 }), { before: 20, line: 260 }) : ''),
          { w: lblColW + colSepW + dateColW + tailPad, gridSpan: 4 }
        ) +
      `</w:tr>`;

      return makeTable(colWidths, r1 + r2 + r3);
    }

    // Lampiran TTD (12pt tanpa Ditetapkan di / Pada tanggal)
    const leftPad = Math.round(pageW * 0.54);
    const rightW = pageW - leftPad;
    const row = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: leftPad }) +
      makeCell(
        makePara(makeRun(o.jabTtd || 'Ketua,', { bold: true, sz: szBody }), { before: beforeTop, line: 280, keepNext: true }) +
        makePara(makeRun(o.namaTtd || '-', { bold: true, sz: szBody }), { before: 1200, line: 280 }) +
        (o.showNip && o.nipTtd ? makePara(makeRun('NIP. ' + o.nipTtd, { sz: 20 }), { before: 20, line: 260 }) : ''),
        { w: rightW }
      ) +
    `</w:tr>`;
    return makeTable([leftPad, rightW], row);
  }

  function renderLampiranTeksDocx(blocks, fallbackText, isLandscape) {
    const pageW = isLandscape ? 18459 : 10313;
    const bList = Array.isArray(blocks) ? blocks : [];
    if (!bList.length) {
      return makePara(makeRun(fallbackText || 'Belum ada uraian tugas tertulis.', { sz: 21 }), { jc: 'both', after: 80, line: 324 });
    }

    const indentTwip = (lvl) => (lvl === 2 ? 640 : (lvl === 1 ? 320 : 0));
    const parts = [];

    bList.forEach((b) => {
      if (!b) return;
      if (b.type === 'spacer') {
        parts.push(makePara('', { before: 0, after: 100, line: 200 }));
      } else if (b.type === 'section') {
        const w1 = 360;
        const w2 = pageW - w1;
        const tr = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara(makeRun(b.marker || '', { bold: true, sz: 21 }), { before: 160, after: 40, line: 312 }), { w: w1 }) +
          makeCell(makePara(makeRun(b.title || '', { bold: true, sz: 21 }), { before: 160, after: 40, line: 312 }), { w: w2 }) +
        `</w:tr>`;
        parts.push(makeTable([w1, w2], tr));
      } else if (b.type === 'bullet' || b.type === 'list') {
        const ind = indentTwip(b.indent);
        const markW = b.type === 'bullet' ? 280 : 360;
        const bodyW = pageW - ind - markW;
        const markTxt = b.type === 'bullet' ? '•' : (b.marker || '');
        const markBold = b.type === 'bullet';
        const bTop = b.type === 'bullet' ? 80 : 0;
        const cols = ind > 0 ? [ind, markW, bodyW] : [markW, bodyW];
        const tr = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          (ind > 0 ? makeCell(makePara(''), { w: ind }) : '') +
          makeCell(makePara(makeRun(markTxt, { bold: markBold, sz: 21 }), { before: bTop, after: 30, line: 312 }), { w: markW }) +
          makeCell(makePara(makeRunsFromSegments(b.segments, { sz: 21 }), { jc: 'both', before: bTop, after: 30, line: 312 }), { w: bodyW }) +
        `</w:tr>`;
        parts.push(makeTable(cols, tr));
      } else if (b.type === 'kv_table') {
        const ind = indentTwip(b.indent);
        const rows = Array.isArray(b.rows) ? b.rows : [];
        const hasMarker = rows.some((r) => Boolean(r && r.marker));
        const markW = hasMarker ? 340 : 0;
        const colonW = 200;
        const valW = 2400;
        const lblW = Math.max(2000, pageW - ind - markW - colonW - valW);
        const cols = [];
        if (ind > 0) cols.push(ind);
        if (hasMarker) cols.push(markW);
        cols.push(lblW, colonW, valW);

        const trXml = rows.map((r) => {
          return `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
            (ind > 0 ? makeCell(makePara(''), { w: ind }) : '') +
            (hasMarker ? makeCell(makePara(makeRun(r.marker || '', { sz: 21 }), { after: 30, line: 312 }), { w: markW }) : '') +
            makeCell(makePara(makeRunsFromSegments(r.labelSegments, { sz: 21 }), { after: 30, line: 312 }), { w: lblW }) +
            makeCell(makePara(makeRun(':', { sz: 21 }), { jc: 'center', after: 30, line: 312 }), { w: colonW }) +
            makeCell(makePara(makeRunsFromSegments(r.valueSegments, { sz: 21 }), { after: 30, line: 312 }), { w: valW }) +
          `</w:tr>`;
        }).join('');
        parts.push(makeTable(cols, trXml));
      } else {
        const ind = indentTwip(b.indent);
        parts.push(makePara(makeRunsFromSegments(b.segments, { sz: 21 }), { jc: 'both', indentLeft: ind, after: 60, line: 312 }));
      }
    });

    return parts.join('');
  }

  function makeDoubleBoxDocx(title, bodyParaXml, boxW, opts) {
    const o = opts || {};
    const marCell = { top: 80, left: 160, bottom: 80, right: 160 };
    const rTitle = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      makeCell(makePara(makeRun(title, { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: boxW, mar: marCell }) +
    `</w:tr>`;
    const rBody = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      makeCell(bodyParaXml, { w: boxW, mar: marCell }) +
    `</w:tr>`;
    return makeTable([boxW], rTitle + rBody, { jc: o.jc || 'center', doubleBox: true });
  }

  function renderBaganDocx(bData, isLandscape) {
    const pageW = isLandscape ? 18459 : 10313;
    const bg = (bData && typeof bData === 'object') ? bData : {};
    const pg = Array.isArray(bg.pengarah_list) ? bg.pengarah_list.filter((x) => x && (x.nama || x.role)) : [];
    const out = [];
    const halfW = Math.floor(pageW / 2);
    const rightHalfW = pageW - halfW;
    const lineRight = { right: { val: 'single', sz: 12, color: '000000' } };
    const lineTop = { top: { val: 'single', sz: 12, color: '000000' } };

    if (pg.length > 0) {
      const boxW = Math.min(4200, Math.floor((pageW - 400) / pg.length));
      const cols = pg.map(() => Math.floor(pageW / pg.length));
      const tr = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        pg.map((p, idx) => {
          const inner = makeDoubleBoxDocx((p.role || 'PENGARAH').toUpperCase(), makePara(makeRun(p.nama || '-', { sz: 24 }), { jc: 'center', line: 260 }), boxW);
          return makeCell(inner + makePara(''), { w: cols[idx] });
        }).join('') +
      `</w:tr>`;
      out.push(makeTable(cols, tr, { jc: 'center' }));
      const topStemRow = `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 240 }), { w: halfW, borders: lineRight }) +
        makeCell(makePara('', { line: 240 }), { w: rightHalfW }) +
      `</w:tr>`;
      out.push(makeTable([halfW, rightHalfW], topStemRow));
    }

    const ketuaBoxW = 4200;
    const ketuaRole = ((bg.ketua && bg.ketua.role) || 'KETUA TIM').toUpperCase();
    const ketuaNama = (bg.ketua && bg.ketua.nama) || '-';
    out.push(makeDoubleBoxDocx(ketuaRole, makePara(makeRun(ketuaNama, { sz: 24 }), { jc: 'center', line: 260 }), ketuaBoxW));

    const sekRole = ((bg.sekretaris && bg.sekretaris.role) || 'SEKRETARIS').toUpperCase();
    const sekNama = (bg.sekretaris && bg.sekretaris.nama) || '-';
    const stemW = 420;
    const sekBoxW = Math.min(3600, pageW - halfW - stemW);
    const sekRightPad = pageW - halfW - stemW - sekBoxW;
    const sekCols = sekRightPad > 0 ? [halfW, stemW, sekBoxW, sekRightPad] : [halfW, stemW, sekBoxW];
    const padCell = sekRightPad > 0 ? makeCell(makePara('', { line: 240 }), { w: sekRightPad }) : '';
    const sekRows =
      `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 240 }), { w: halfW, borders: lineRight }) +
        makeCell(makePara('', { line: 240 }), { w: stemW }) +
        makeCell(makePara('', { line: 240 }), { w: sekBoxW }) +
        padCell +
      `</w:tr>` +
      `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 240 }), { w: halfW, borders: lineRight }) +
        makeCell(makePara('', { line: 240 }), { w: stemW, borders: lineTop }) +
        makeCell(makeDoubleBoxDocx(sekRole, makePara(makeRun(sekNama, { sz: 24 }), { jc: 'center', line: 260 }), sekBoxW, { jc: 'left' }), { w: sekBoxW }) +
        padCell +
      `</w:tr>` +
      `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara('', { line: 240 }), { w: halfW, borders: lineRight }) +
        makeCell(makePara('', { line: 240 }), { w: stemW }) +
        makeCell(makePara('', { line: 240 }), { w: sekBoxW }) +
        padCell +
      `</w:tr>`;
    out.push(makeTable(sekCols, sekRows));

    const ags = Array.isArray(bg.anggota_list) ? bg.anggota_list : [];
    const agBoxW = Math.round(pageW * 0.74);
    const agInner = ags.length
      ? ags.map((a, i) => makePara(makeRun(`${i + 1}. ${(a && a.nama) || '-'}`, { sz: 24 }), { jc: 'left', after: 30, line: 260 })).join('')
      : makePara(makeRun('-', { sz: 24 }), { jc: 'center', line: 260 });
    out.push(makeDoubleBoxDocx('ANGGOTA', agInner, agBoxW));

    return out.join('');
  }

  function buildSkDocxBytes(payload) {
    const p = payload || {};
    const hasLogo = p.logoBytes instanceof Uint8Array && p.logoBytes.length > 0;
    const pejabatUpper = String(p.pejabatUpper || 'KETUA PENGADILAN AGAMA INDRAMAYU').trim();
    const issuerTitle = String(p.issuerTitle || 'Ketua Pengadilan Agama Indramayu').trim();
    const noSkStr = String(p.noSkStr || '....................').trim();
    const judulLines = Array.isArray(p.judulLines) && p.judulLines.length ? p.judulLines : [String(p.judulClean || '[JUDUL KEPUTUSAN]')];
    const membacaArr = Array.isArray(p.membacaArr) ? p.membacaArr : [];
    const menimbangArr = Array.isArray(p.menimbangArr) ? p.menimbangArr : [];
    const mengingatArr = Array.isArray(p.mengingatArr) ? p.mengingatArr : [];
    const memperhatikanArr = Array.isArray(p.memperhatikanArr) ? p.memperhatikanArr : [];
    const menetapkanStr = String(p.menetapkanStr || '').trim();
    const diktumArr = Array.isArray(p.diktumArr) ? p.diktumArr : [];
    const tembusanArr = Array.isArray(p.tembusanArr) ? p.tembusanArr : [];
    const activeLamps = Array.isArray(p.activeLamps) ? p.activeLamps : [];
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

    const bodyChunks = [];

    // 1. Header Naskah Utama
    if (hasLogo) {
      bodyChunks.push(makeLogoDrawingPara('rIdLogo'));
    }
    bodyChunks.push(makePara(makeRun(pejabatUpper.toUpperCase(), { bold: true, sz: 24 }), { jc: 'center', before: hasLogo ? 300 : 0, after: 0, line: 300 }));
    bodyChunks.push(makePara(makeRun('KEPUTUSAN ' + pejabatUpper.toUpperCase(), { bold: true, sz: 24 }), { jc: 'center', before: 900, after: 0, line: 300 }));
    bodyChunks.push(makePara(makeRun('Nomor : ' + noSkStr, { bold: true, sz: 24 }), { jc: 'center', before: 300, after: 0, line: 300 }));
    bodyChunks.push(makePara(makeRun('TENTANG', { bold: true, sz: 24 }), { jc: 'center', before: 300, after: 0, line: 300 }));
    bodyChunks.push(makePara(makeRun(judulLines.map((l) => String(l || '').toUpperCase()).join('\n'), { bold: true, sz: 24 }), { jc: 'center', before: 300, after: 0, line: 324 }));
    bodyChunks.push(makePara(makeRun(pejabatUpper.toUpperCase(), { bold: true, sz: 24 }), { jc: 'center', before: 560, after: 560, line: 300 }));

    // 2. Tabel Datar 4 Kolom Konsiderans & Diktum (1900 + 260 + 400 + 7753 = 10313 twips)
    const konsRows = [];
    const pushFlatItems = (lbl, arr, listMode) => {
      const clean = (Array.isArray(arr) ? arr : []).filter((x) => String(x || '').trim() !== '');
      if (!clean.length) return;
      clean.forEach((val, idx) => {
        const isLast = idx === clean.length - 1;
        const after = isLast ? 160 : 40;
        let mark = '';
        if (listMode === 'alpha') mark = String.fromCharCode(97 + idx) + '.';
        else if (listMode === 'num_always' || clean.length > 1) mark = (idx + 1) + '.';

        const c1 = idx === 0 ? makePara(makeRun(lbl, { sz: 24 }), { after: after, line: 276 }) : makePara('', { line: 20, lineRule: 'exact' });
        const c2 = idx === 0 ? makePara(makeRun(':', { sz: 24 }), { jc: 'center', after: after, line: 276 }) : makePara('', { line: 20, lineRule: 'exact' });
        const contentCells = mark
          ? makeCell(makePara(makeRun(mark, { sz: 24 }), { after: after, line: 276 }), { w: 400 }) +
            makeCell(makePara(makeRun(val, { sz: 24 }), { jc: 'both', after: after, line: 276 }), { w: 7753 })
          : makeCell(makePara(makeRun(val, { sz: 24 }), { jc: 'both', after: after, line: 276 }), { w: 8153, gridSpan: 2 });

        konsRows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${makeCell(c1, { w: 1900 })}${makeCell(c2, { w: 260 })}${contentCells}</w:tr>`);
      });
    };

    const pushFlatRow = (lbl, val, isUpperBold) => {
      const textVal = isUpperBold ? String(val || '').toUpperCase() : String(val || '');
      konsRows.push(
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara(makeRun(lbl, { sz: 24 }), { after: 160, line: 276 }), { w: 1900 }) +
          makeCell(makePara(makeRun(':', { sz: 24 }), { jc: 'center', after: 160, line: 276 }), { w: 260 }) +
          makeCell(makePara(makeRun(textVal, { bold: Boolean(isUpperBold), sz: 24 }), { jc: 'both', after: 160, line: 276 }), { w: 8153, gridSpan: 2 }) +
        `</w:tr>`
      );
    };

    if (membacaArr.length) pushFlatItems('Membaca', membacaArr, 'num_auto');
    if (menimbangArr.length) pushFlatItems('Menimbang', menimbangArr, 'alpha');
    if (mengingatArr.length) pushFlatItems('Mengingat', mengingatArr, 'num_always');
    if (memperhatikanArr.length) pushFlatItems('Memperhatikan', memperhatikanArr, 'num_auto');
    konsRows.push(
      `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        makeCell(makePara(makeRun('MEMUTUSKAN :', { bold: true, sz: 24, charSpacing: 60 }), { jc: 'center', before: 200, after: 200, line: 276 }), { w: 10313, gridSpan: 4 }) +
      `</w:tr>`
    );
    pushFlatRow('Menetapkan', menetapkanStr, true);
    diktumArr.forEach((d) => {
      if (!d) return;
      pushFlatRow(d.label || 'KESATU', d.isi || '', false);
    });

    bodyChunks.push(makeTable([1900, 260, 400, 7753], konsRows.join('')));

    // 3. Titi Mangsa & TTD Naskah Utama
    bodyChunks.push(renderTtdBlockDocx({
      isMain: true,
      isLandscape: false,
      tempatSk: p.tempatSk,
      tglIndo: p.tglIndo,
      jabTtd: p.jabTtd,
      namaTtd: p.namaTtd,
      nipTtd: p.nipTtd,
      showNip: p.showTtdNip
    }));

    // 4. Tembusan (10pt rapat)
    if (tembusanArr.length > 0) {
      bodyChunks.push(makePara(makeRun('Salinan Keputusan ini disampaikan kepada :', { sz: 20 }), { before: 360, after: 0, line: 230, lineRule: 'exact', keepNext: true }));
      const tbRows = tembusanArr.map((t, idx) => {
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara(makeRun(`${idx + 1}.`, { sz: 20 }), { before: 0, after: 0, line: 230, lineRule: 'exact' }), { w: 340 }) +
          makeCell(makePara(makeRun(t, { sz: 20 }), { jc: 'both', before: 0, after: 0, line: 230, lineRule: 'exact' }), { w: 9973 }) +
        `</w:tr>`;
      }).join('');
      bodyChunks.push(makeTable([340, 9973], tbRows));
    }

    // 5. Lampiran Dinamis (Portrait / Landscape sections)
    let prevIsLs = false;
    activeLamps.forEach((lamp, idx) => {
      if (!lamp) return;
      const isLs = Boolean(lamp.isLandscape);
      const pageW = isLs ? 18459 : 10313;

      if (isLs !== prevIsLs) {
        bodyChunks.push(makePara('', { before: 0, after: 0, line: 20, sectPrXml: sectPrXml(prevIsLs) }));
      } else {
        bodyChunks.push(makePara('<w:r><w:br w:type="page"/></w:r>', { before: 0, after: 0, line: 20 }));
      }
      prevIsLs = isLs;

      // Header Lampiran kanan atas datar 4 kolom (tanpa nested table agar valid OOXML)
      const hLeftW = isLs ? 12000 : 5353;
      const hRightW = pageW - hLeftW;
      const hLblW = 780;
      const hColW = 160;
      const hValW = hRightW - hLblW - hColW;
      const roman = romans[idx] || String(idx + 1);
      const lampHdrRows =
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: hLeftW }) +
          makeCell(makePara(makeRun('Lampiran ' + roman, { bold: true, sz: 22 }), { before: 0, after: 0, line: 260, lineRule: 'exact' }), { w: hRightW, gridSpan: 3 }) +
        `</w:tr>` +
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: hLeftW }) +
          makeCell(makePara(makeRun('Keputusan ' + issuerTitle, { sz: 18 }), { before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hRightW, gridSpan: 3 }) +
        `</w:tr>` +
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: hLeftW }) +
          makeCell(makePara(makeRun('Nomor', { sz: 18 }), { before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hLblW }) +
          makeCell(makePara(makeRun(':', { sz: 18 }), { jc: 'center', before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hColW }) +
          makeCell(makePara(makeRun(noSkStr, { sz: 18 }), { before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hValW }) +
        `</w:tr>` +
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
          makeCell(makePara('', { line: 20, lineRule: 'exact' }), { w: hLeftW }) +
          makeCell(makePara(makeRun('Tanggal', { sz: 18 }), { before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hLblW }) +
          makeCell(makePara(makeRun(':', { sz: 18 }), { jc: 'center', before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hColW }) +
          makeCell(makePara(makeRun(p.tglIndo || '....................', { sz: 18 }), { before: 0, after: 0, line: 220, lineRule: 'exact' }), { w: hValW }) +
        `</w:tr>`;
      bodyChunks.push(makeTable([hLeftW, hLblW, hColW, hValW], lampHdrRows));

      // Judul Lampiran tengah (12pt bold uppercase)
      const lampJudulLines = Array.isArray(lamp.judulLines) && lamp.judulLines.length ? lamp.judulLines : [String(lamp.judul || '')];
      bodyChunks.push(makePara(makeRun(lampJudulLines.map((l) => String(l || '').toUpperCase()).join('\n'), { bold: true, sz: 24 }), { jc: 'center', before: 440, after: 240, line: 280 }));

      // Isi Lampiran
      if (lamp.tipe === 'tabel') {
        const hdr = lamp.kolom_headers || {};
        const rows = Array.isArray(lamp.data) ? lamp.data : [];
        const hasExtra = Boolean(lamp.show_extra_col);
        const colNo = 560;
        const remW = pageW - colNo;
        const maxNamaLen = Math.max(12, ...rows.map((r) => String((r && r.nama) || '').length));
        const maxTimLen = Math.max(11, ...rows.map((r) => String((r && r.jabatan_tim) || '').length));
        let colNama, colDinas, colTim, colExtra = 0;
        if (hasExtra) {
          colNama = Math.min(Math.round(remW * 0.40), Math.max(Math.round(remW * 0.34), maxNamaLen * 142 + 180));
          colDinas = Math.round((remW - colNama) * 0.42);
          colTim = Math.round((remW - colNama) * 0.33);
          colExtra = remW - colNama - colDinas - colTim;
        } else {
          colNama = Math.min(Math.round(remW * 0.49), Math.max(Math.round(remW * 0.42), maxNamaLen * 144 + 200));
          colTim = Math.min(Math.round(remW * 0.25), Math.max(Math.round(remW * 0.20), maxTimLen * 134 + 180));
          colDinas = remW - colNama - colTim;
        }
        const cols = hasExtra ? [colNo, colNama, colDinas, colTim, colExtra] : [colNo, colNama, colDinas, colTim];
        const cellMar = { top: 70, left: 80, bottom: 70, right: 80 };

        const thCells = [
          makeCell(makePara(makeRun(hdr.no || 'No', { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: colNo, fill: 'F2F2F2', mar: cellMar }),
          makeCell(makePara(makeRun(hdr.nama || 'Nama', { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: colNama, fill: 'F2F2F2', mar: cellMar }),
          makeCell(makePara(makeRun(hdr.jabatan_dinas || 'Jabatan Dalam Dinas', { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: colDinas, fill: 'F2F2F2', mar: cellMar }),
          makeCell(makePara(makeRun(hdr.jabatan_tim || 'Jabatan Tim', { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: colTim, fill: 'F2F2F2', mar: cellMar })
        ];
        if (hasExtra) {
          thCells.push(makeCell(makePara(makeRun(hdr.extra || 'Keterangan', { bold: true, sz: 24 }), { jc: 'center', line: 260 }), { w: colExtra, fill: 'F2F2F2', mar: cellMar }));
        }
        let tblRows = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${thCells.join('')}</w:tr>`;

        if (rows.length === 0) {
          tblRows += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${makeCell(makePara(makeRun('Belum ada anggota tim terdaftar.', { italic: true, sz: 24 }), { jc: 'center', line: 260 }), { w: pageW, gridSpan: cols.length, mar: cellMar })}</w:tr>`;
        } else {
          rows.forEach((r, rIdx) => {
            const namaP = makePara(makeRun((r && r.nama) || '-', { sz: 24 }), { line: 260 }) +
              ((lamp.show_nip && r && r.nip) ? makePara(makeRun('NIP. ' + r.nip, { sz: 21 }), { line: 240 }) : '');
            const tdCells = [
              makeCell(makePara(makeRun(String(rIdx + 1), { sz: 24 }), { jc: 'center', line: 260 }), { w: colNo, mar: cellMar }),
              makeCell(namaP, { w: colNama, mar: cellMar }),
              makeCell(makePara(makeRun((r && r.jabatan_dinas) || '-', { sz: 24 }), { line: 260 }), { w: colDinas, mar: cellMar }),
              makeCell(makePara(makeRun((r && r.jabatan_tim) || '-', { sz: 24 }), { line: 260 }), { w: colTim, mar: cellMar })
            ];
            if (hasExtra) {
              tdCells.push(makeCell(makePara(makeRun((r && r.extra) || '-', { sz: 24 }), { line: 260 }), { w: colExtra, mar: cellMar }));
            }
            tblRows += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tdCells.join('')}</w:tr>`;
          });
        }
        bodyChunks.push(makeTable(cols, tblRows, { bordered: true }));
      } else if (lamp.tipe === 'teks') {
        bodyChunks.push(renderLampiranTeksDocx(lamp.blocks, lamp.data, isLs));
      } else if (lamp.tipe === 'bagan_struktur') {
        bodyChunks.push(renderBaganDocx(lamp.data, isLs));
      }

      // TTD Lampiran
      bodyChunks.push(renderTtdBlockDocx({
        isMain: false,
        isLandscape: isLs,
        jabTtd: p.jabTtd,
        namaTtd: p.namaTtd,
        nipTtd: p.nipTtd,
        showNip: p.showTtdNip
      }));
    });

    // Pisahkan setiap dua <w:tbl> yang bersebelahan agar Microsoft Word tidak menggabungkan tabel dan menghilangkan border
    const tableSepPara = makePara('', { line: 20, lineRule: 'exact' });
    const rawBodyXml = bodyChunks.join('').replace(/<\/w:tbl>(?=<w:tbl[\s>])/g, '</w:tbl>' + tableSepPara);

    const documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<w:body>' +
          rawBodyXml +
          makePara('', { line: 20, lineRule: 'exact' }) +
          sectPrXml(prevIsLs) +
        '</w:body>' +
      '</w:document>';

    const stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:docDefaults>' +
          '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Bookman Old Style" w:hAnsi="Bookman Old Style" w:cs="Bookman Old Style"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>' +
          '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
        '</w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '</w:styles>';

    const settingsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:view w:val="print"/><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/><w:compatSetting w:name="overrideTableStyleFontSizeAndJustification" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/><w:compatSetting w:name="enableOpenTypeFeatures" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/><w:compatSetting w:name="doNotFlipMirrorIndents" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/></w:compat></w:settings>';

    const appVer = String(p.appBuildVer || (root && root.APP_BUILD_VER) || '').trim();
    const isoNow = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const corePropsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escXml('Keputusan ' + issuerTitle + ' Nomor ' + noSkStr)}</dc:title><dc:creator>TRANSKEP</dc:creator><dc:description>${escXml('Smart SK TRANSKEP' + (appVer ? ' v' + appVer : ''))}</dc:description><dcterms:created xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:modified></cp:coreProperties>`;
    const appPropsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${escXml('TRANSKEP Smart SK' + (appVer ? ' v' + appVer : ''))}</Application></Properties>`;

    const contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>';

    const rootRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>';

    const docRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
        (hasLogo ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : '') +
      '</Relationships>';

    const entries = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'word/_rels/document.xml.rels', data: docRelsXml },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/settings.xml', data: settingsXml },
      { name: 'word/document.xml', data: documentXml },
      { name: 'docProps/core.xml', data: corePropsXml },
      { name: 'docProps/app.xml', data: appPropsXml }
    ];
    if (hasLogo) {
      entries.push({ name: 'word/media/logo.png', data: p.logoBytes });
    }

    return buildZipBytes(entries);
  }

  const exporter = {
    buildZipBytes: buildZipBytes,
    buildSkDocxBytes: buildSkDocxBytes,
    escXml: escXml
  };

  if (typeof root !== 'undefined' && root) {
    root.SkDocxExporter = exporter;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exporter;
  }
})(typeof window !== 'undefined' ? window : globalThis);
