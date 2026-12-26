// =========================================================================
// FILE: pdf_signer.js
// DESKRIPSI: Mesin Pembuat PDF Biner & Penyuntik Tanda Tangan Digital X.509
// STANDAR: PAdES / PKCS#7 Detached (ISO 32000-1 / Adobe Acrobat Signatures)
// ENGINE: TRANSKEP Digital Signature Engine v1.0.0 
// =========================================================================

(function(global) {
  'use strict';

  const TranskepPdfSigner = {
    SIGNATURE_SLOT_SIZE: 8192, // 8192 hex chars = 4096 bytes slot

    /**
     * Memeriksa kesiapan pustaka PDF-Lib dan Forge
     */
    isReady() {
      return (typeof global.PDFLib !== 'undefined') && (typeof global.forge !== 'undefined');
    },

    /**
     * Menghasilkan Sertifikat Digital Internal X.509 resmi Pengadilan Agama Indramayu
     * @param {Object} user { nama, nip, jabatan }
     * @returns {Object} { cert, keys, pemCert, pemKey }
     */
    generateCertificate(user) {
      if (!global.forge) throw new Error('Pustaka forge.js belum dimuat.');
      const forge = global.forge;

      const pki = forge.pki;
      // Gunakan RSA 2048-bit standar resmi keamanan digital
      const keys = pki.rsa.generateKeyPair(2048);
      const cert = pki.createCertificate();

      cert.publicKey = keys.publicKey;
      // Nomor seri unik berbasis waktu & random hex
      cert.serialNumber = '01' + forge.util.bytesToHex(forge.random.getBytesSync(8));

      cert.validity.notBefore = new Date();
      cert.validity.notAfter = new Date();
      cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 3);

      const subjectName = user.nama || 'Aparatur PA Indramayu';
      const subjectNip = user.nip || '-';
      const subjectJabatan = user.jabatan || 'Aparatur Sipil Negara';

      const attrs = [
        { name: 'commonName', value: subjectName },
        { name: 'countryName', value: 'ID' },
        { name: 'stateOrProvinceName', value: 'Jawa Barat' },
        { name: 'localityName', value: 'Indramayu' },
        { name: 'organizationName', value: 'Pengadilan Agama Indramayu' },
        { name: 'organizationalUnitName', value: `${subjectJabatan} (NIP. ${subjectNip})` }
      ];

      cert.setSubject(attrs);
      // Self-signed Certificate Otoritas PA Indramayu
      cert.setIssuer(attrs);

      // Extensions
      cert.setExtensions([
        { name: 'basicConstraints', cA: false },
        {
          name: 'keyUsage',
          digitalSignature: true,
          nonRepudiation: true,
          keyEncipherment: true
        },
        {
          name: 'extKeyUsage',
          clientAuth: true,
          emailProtection: true
        }
      ]);

      // Tandatangani sertifikat dengan kunci privat menggunakan SHA-256
      cert.sign(keys.privateKey, forge.md.sha256.create());

      return {
        cert: cert,
        keys: keys,
        pemCert: pki.certificateToPem(cert),
        pemKey: pki.privateKeyToPem(keys.privateKey)
      };
    },

    /**
     * Konversi Uint8Array ke String Latin1 biner secara cepat & aman
     */
    bytesToString(bytes) {
      let str = '';
      const CHUNK_SIZE = 8192;
      for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
        str += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length)));
      }
      return str;
    },

    /**
     * Konversi String Latin1 ke Uint8Array secara presisi
     */
    stringToBytes(str) {
      const bytes = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) {
        bytes[i] = str.charCodeAt(i) & 0xFF;
      }
      return bytes;
    },

    /**
     * Menyuntikkan kamus tanda tangan digital PKCS#7 ke dalam Uint8Array PDF
     * @param {Uint8Array} pdfBytes
     * @param {Object} certObj { cert, keys }
     * @param {Object} sigMetadata { reason, location, signerName }
     * @param {number} [targetByteRangePos]
     * @param {number} [targetContentsPos]
     * @returns {Uint8Array}
     */
    signPdfBytes(pdfBytes, certObj, sigMetadata, targetByteRangePos, targetContentsPos) {
      if (!global.forge) throw new Error('Pustaka forge.js belum dimuat.');
      const forge = global.forge;

      const pdfString = this.bytesToString(pdfBytes);

      let byteRangePos = targetByteRangePos;
      if (byteRangePos === undefined || byteRangePos === null) {
        byteRangePos = pdfString.indexOf('/ByteRange [');
      }

      let byteRangeEnd = byteRangePos;
      while (pdfBytes[byteRangeEnd] !== 93 /* ']' */ && byteRangeEnd < pdfBytes.length) {
        byteRangeEnd++;
      }

      let contentsPos = targetContentsPos;
      if (contentsPos === undefined || contentsPos === null) {
        contentsPos = pdfString.indexOf('/Contents <');
      }

      const contentsKeyword = '/Contents <';
      const contentsStart = contentsPos + contentsKeyword.length;
      const contentsEnd = contentsStart + this.SIGNATURE_SLOT_SIZE;

      if (byteRangePos === -1 || contentsPos === -1) {
        throw new Error('Placeholder tanda tangan (/ByteRange atau /Contents) tidak ditemukan dalam PDF.');
      }

      const offset1 = contentsStart - 1; // posisi karakter '<'
      const offset2 = contentsEnd + 1; // byte tepat setelah '>'
      const offset3 = pdfBytes.length - offset2;

      // Susun string ByteRange aktual
      const actualByteRange = `[ 0 ${offset1} ${offset2} ${offset3} ]`;
      const origRangeLength = byteRangeEnd - byteRangePos + 1;
      const paddedByteRange = `/ByteRange ${actualByteRange}`.padEnd(origRangeLength, ' ');

      // Tuliskan paddedByteRange langsung ke Uint8Array (in-place)
      for (let i = 0; i < paddedByteRange.length; i++) {
        pdfBytes[byteRangePos + i] = paddedByteRange.charCodeAt(i);
      }

      // Ambil byte yang dicakup oleh ByteRange untuk di-hash
      const part1 = pdfBytes.subarray(0, offset1);
      const part2 = pdfBytes.subarray(offset2, offset2 + offset3);

      let signedBinary = '';
      const CHUNK_SIZE = 8192;
      for (let i = 0; i < part1.length; i += CHUNK_SIZE) {
        signedBinary += String.fromCharCode.apply(null, part1.subarray(i, Math.min(i + CHUNK_SIZE, part1.length)));
      }
      for (let i = 0; i < part2.length; i += CHUNK_SIZE) {
        signedBinary += String.fromCharCode.apply(null, part2.subarray(i, Math.min(i + CHUNK_SIZE, part2.length)));
      }

      // Buat struktur CMS/PKCS#7 Detached
      const p7 = forge.pkcs7.createSignedData();
      p7.content = forge.util.createBuffer(signedBinary);
      p7.addCertificate(certObj.cert);
      p7.addSigner({
        key: certObj.keys.privateKey,
        certificate: certObj.cert,
        digestAlgorithm: forge.pki.oids.sha256,
        authenticatedAttributes: [
          {
            type: forge.pki.oids.contentType,
            value: forge.pki.oids.data
          },
          {
            type: forge.pki.oids.messageDigest
          },
          {
            type: forge.pki.oids.signingTime,
            value: new Date()
          }
        ]
      });

      p7.sign({ detached: true });

      const rawDer = forge.asn1.toDer(p7.toAsn1()).getBytes();
      const hexSignature = forge.util.bytesToHex(rawDer);
      const paddedHex = hexSignature.padEnd(this.SIGNATURE_SLOT_SIZE, '0');

      // Tuliskan hex signature ke dalam placeholder /Contents
      for (let i = 0; i < paddedHex.length; i++) {
        pdfBytes[contentsStart + i] = paddedHex.charCodeAt(i);
      }

      return pdfBytes;
    },

    /**
     * Membubuhkan Tanda Tangan Digital Tambahan via Incremental Update (ISO 32000-1 PAdES)
     * Menjaga integritas revisi sebelumnya dan memunculkan semua penandatangan di Adobe Acrobat
     */
    appendSignatureRevision(currentBytes, widgetRefObjNum, rectCoords, signerUser, fieldName, reasonText, pageRefStr) {
      const certObj = this.generateCertificate(signerUser);
      const str = this.bytesToString(currentBytes);

      const startxrefPos = str.lastIndexOf('startxref');
      const prevXrefStr = str.slice(startxrefPos + 9, str.indexOf('%%EOF', startxrefPos)).trim();
      const prevXref = parseInt(prevXrefStr, 10);

      const sizeMatch = str.match(/\/Size\s+(\d+)/g);
      const lastSizeMatch = sizeMatch[sizeMatch.length - 1];
      const curSize = parseInt(lastSizeMatch.replace(/[^0-9]/g, ''), 10);

      const rootMatch = str.match(/\/Root\s+(\d+\s+\d+\s+R)/);
      const rootRef = rootMatch ? rootMatch[1] : '2 0 R';

      const infoMatch = str.match(/\/Info\s+(\d+\s+\d+\s+R)/);
      const infoRef = infoMatch ? infoMatch[1] : null;

      const newSigObjNum = curSize;
      const newSize = curSize + 1;
      const baseLen = currentBytes.length;

      let appendStr = '\n';

      // 1. Sig object
      const sigOffsetInAppend = appendStr.length;
      appendStr += `${newSigObjNum} 0 obj\n`;
      const dummyZeros = '0'.repeat(this.SIGNATURE_SLOT_SIZE);
      const dateFormatted = `D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}+07'00'`;
      const _escPdfLit = (s) => String(s == null ? '' : s)
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/[\r\n]+/g, ' ');
      const safeReason = _escPdfLit(String(reasonText || 'Dokumen Elektronik Internal TRANSKEP - Verifikasi QR Server'));
      const safeSignerName = _escPdfLit((signerUser && signerUser.nama) || 'Aparatur PA Indramayu');
      appendStr += `<<
/Type /Sig
/Filter /Adobe.PPKLite
/SubFilter /adbe.pkcs7.detached
/ByteRange [ 0 1000000000 1000000000 1000000000 ]
/Contents <${dummyZeros}>
/Reason (${safeReason})
/M (${dateFormatted})
/Name (${safeSignerName})
/Location (Indramayu)
>>
endobj\n`;

      // 2. Updated Widget object
      const widgetOffsetInAppend = appendStr.length;
      appendStr += `${widgetRefObjNum} 0 obj\n`;
      appendStr += `<<
/Type /Annot
/Subtype /Widget
/FT /Sig
/Rect [ ${rectCoords.join(' ')} ]
/V ${newSigObjNum} 0 R
/T (${fieldName})
/F 132
/P ${pageRefStr}
>>
endobj\n`;

      // 3. xref table
      const xrefOffsetInAppend = appendStr.length;
      const absXrefOffset = baseLen + xrefOffsetInAppend;

      const entries = [
        { num: widgetRefObjNum, offset: baseLen + widgetOffsetInAppend },
        { num: newSigObjNum, offset: baseLen + sigOffsetInAppend }
      ].sort((a, b) => a.num - b.num);

      let xrefStr = 'xref\n';
      for (const ent of entries) {
        xrefStr += `${ent.num} 1\n`;
        xrefStr += String(ent.offset).padStart(10, '0') + ' 00000 n \n';
      }
      appendStr += xrefStr;

      // 4. trailer
      appendStr += `trailer
<<
/Size ${newSize}
/Root ${rootRef}
${infoRef ? ('/Info ' + infoRef + '\n') : ''}/Prev ${prevXref}
>>
startxref
${absXrefOffset}
%%EOF`;

      const appendBytes = this.stringToBytes(appendStr);
      let newPdfBytes = new Uint8Array(baseLen + appendBytes.length);
      newPdfBytes.set(currentBytes, 0);
      newPdfBytes.set(appendBytes, baseLen);

      const fullStr = this.bytesToString(newPdfBytes);
      const brPos = fullStr.lastIndexOf('/ByteRange [');
      const ctPos = fullStr.lastIndexOf('/Contents <');

      return this.signPdfBytes(newPdfBytes, certObj, {
        reason: reasonText,
        location: 'Indramayu',
        signerName: signerUser.nama
      }, brPos, ctPos);
    },

    /**
     * Memformat singkatan jabatan resmi PA Indramayu
     */
    formatJabatanSingkat(jab) {
      if (!jab) return '-';
      const j = String(jab).toUpperCase();
      if (j.includes('KEPALA SUB BAGIAN PERENCANAAN, TI DAN PELAPORAN')) return 'Kasubbag PTIP';
      if (j.includes('KEPALA SUB BAGIAN UMUM DAN KEUANGAN')) return 'Kasubbag Umum dan Keuangan';
      if (j.includes('KEPALA SUB BAGIAN KEPEGAWAIAN, ORTALA') || j.includes('KEPALA SUB BAGIAN KEPEGAWAIAN DAN ORTALA')) return 'Kasubbag Kepegawaian & ORTALA';
      return jab;
    },

    /**
     * Memformat tanggal cetak resmi Indonesia (contoh: 18 Oktober 2026)
     */
    formatDateIndoCetak(dateStr) {
      if (!dateStr) return '-';
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      let parts = String(dateStr).split('-');
      if (parts.length === 3) {
        return parseInt(parts[2], 10) + ' ' + months[parseInt(parts[1], 10) - 1] + ' ' + parts[0];
      }
      parts = String(dateStr).split('/');
      if (parts.length === 3) {
        return parseInt(parts[0], 10) + ' ' + months[parseInt(parts[1], 10) - 1] + ' ' + parts[2];
      }
      return String(dateStr);
    },

    /**
     * Membangun file PDF Formulir Cuti A4 Utuh yang 1:1 Identik dengan Blanko Resmi
     * @param {Object} log Data Cuti
     * @param {Object} pns Data Pemohon
     * @param {Object} atasan Data Atasan
     * @param {Object} pejabat Data Pejabat
     * @param {Object} qrDataUrls { pemohon, atasan, pejabat, paraf }
     * @returns {Promise<Uint8Array>}
     */
    async buildSignedCutiPdf(log, pns, atasan, pejabat, qrDataUrls, options = {}) {
      if (!this.isReady() && typeof global.ensureVendorLibs === 'function') {
        await global.ensureVendorLibs(['pdf-lib', 'forge']);
      }
      if (!this.isReady()) throw new Error('Pustaka pdf-lib atau forge belum siap.');
      const PDFLib = global.PDFLib;
      const { PDFDocument, StandardFonts, rgb, PDFName, PDFNumber, PDFHexString, PDFString } = PDFLib;

      const pdfDoc = await PDFDocument.create();
      // Kertas A4: 595.28 x 841.89 points
      const page = pdfDoc.addPage([595.28, 841.89]);
      const { width, height } = page.getSize();

      const fontRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
      const fontBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

      // Warna
      const black = rgb(0, 0, 0);
      const headerBg = rgb(0.95, 0.95, 0.95); // Shading abu-abu resmi #f2f2f2

      // Embed Barcodes PNG & TTD Basah Scan Transparan (jika tersedia)
      let qrPemohonImg = null;
      let qrAtasanImg = null;
      let qrPejabatImg = null;
      let qrParafImg = null;
      let wetPemohonImg = null;
      let wetAtasanImg = null;
      let wetPejabatImg = null;
      let wetStempelImg = null;
      const wetSigs = (options && options.wetSigs) ? options.wetSigs : {};

      try {
        if (qrDataUrls && qrDataUrls.pemohon) qrPemohonImg = await pdfDoc.embedPng(qrDataUrls.pemohon);
        if (qrDataUrls && qrDataUrls.atasan) qrAtasanImg = await pdfDoc.embedPng(qrDataUrls.atasan);
        if (qrDataUrls && qrDataUrls.pejabat) qrPejabatImg = await pdfDoc.embedPng(qrDataUrls.pejabat);
        if (qrDataUrls && qrDataUrls.paraf) qrParafImg = await pdfDoc.embedPng(qrDataUrls.paraf);
        if (wetSigs.pemohon && wetSigs.pemohon.dataUri) wetPemohonImg = await pdfDoc.embedPng(wetSigs.pemohon.dataUri);
        if (wetSigs.atasan && wetSigs.atasan.dataUri) wetAtasanImg = await pdfDoc.embedPng(wetSigs.atasan.dataUri);
        if (wetSigs.pejabat && wetSigs.pejabat.dataUri) wetPejabatImg = await pdfDoc.embedPng(wetSigs.pejabat.dataUri);
        if (wetPejabatImg && wetSigs.stempel && wetSigs.stempel.dataUri) wetStempelImg = await pdfDoc.embedPng(wetSigs.stempel.dataUri);
      } catch (err) {
        console.warn('⚠️ Gagal embed barcode / TTD PNG:', err);
      }

      const qrSize = 44;
      function drawSigOrQr(wetImg, wetMeta, qrImg, x, baselineBottomY) {
        if (wetImg) {
          const rawScale = Number(wetMeta && wetMeta.scale_pct);
          const scalePct = isNaN(rawScale) ? 100 : Math.max(50, Math.min(200, rawScale));
          const rawOffset = Number(wetMeta && wetMeta.offset_y_px);
          const offsetY = (wetMeta && wetMeta.offset_y_px !== undefined && wetMeta.offset_y_px !== null && wetMeta.offset_y_px !== '' && !isNaN(rawOffset))
            ? Math.max(-30, Math.min(30, rawOffset))
            : -8;
          const targetH = 54 * (scalePct / 100);
          const maxW = 145 * Math.max(1, scalePct / 100);
          const aspect = (wetImg.width && wetImg.height) ? (wetImg.width / wetImg.height) : 2.0;
          let drawH = targetH;
          let drawW = drawH * aspect;
          if (drawW > maxW) {
            drawW = maxW;
            drawH = drawW / Math.max(0.2, aspect);
          }
          page.drawImage(wetImg, {
            x: x,
            y: baselineBottomY + (offsetY * 0.75),
            width: drawW,
            height: drawH
          });
          return;
        }
        if (qrImg) {
          page.drawImage(qrImg, {
            x: x,
            y: baselineBottomY,
            width: qrSize,
            height: qrSize
          });
        }
      }

      const marginX = 20;
      const contentWidth = width - (marginX * 2); // 555.28 points (identik margin CSS HTML)
      let currentY = height - 24; // 817.89 points

      // Helper Menggambar Tanda Centang Vektor Presisi (Anti-Error WinAnsi Encoding)
      function drawCheckmark(cx, cy, size = 8.5) {
        const x1 = cx - size * 0.35;
        const y1 = cy + size * 0.05;
        const x2 = cx - size * 0.05;
        const y2 = cy - size * 0.35;
        const x3 = cx + size * 0.45;
        const y3 = cy + size * 0.45;

        page.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness: 1.4,
          color: black
        });
        page.drawLine({
          start: { x: x2, y: y2 },
          end: { x: x3, y: y3 },
          thickness: 1.4,
          color: black
        });
      }

      // Sanitasi Teks dari Karakter di Luar WinAnsi (Windows-1252)
      function safeWinAnsi(str) {
        if (str === null || str === undefined) return '';
        return String(str)
          .replace(/[\u2018\u2019]/g, "'")
          .replace(/[\u201C\u201D]/g, '"')
          .replace(/[\u2013\u2014]/g, '-')
          .replace(/\u2022/g, '-')
          .replace(/\u2026/g, '...')
          .replace(/[^\x00-\xFF]/g, '');
      }

      // Helper Pemecah Baris Teks Otomatis (Mencegah Teks Terpotong)
      function wrapText(text, font, size, maxWidth) {
        const words = String(text || '').split(' ');
        const lines = [];
        let curLine = '';
        for (let i = 0; i < words.length; i++) {
          const w = words[i];
          const testLine = curLine ? `${curLine} ${w}` : w;
          if (font.widthOfTextAtSize(testLine, size) <= maxWidth) {
            curLine = testLine;
          } else {
            if (curLine) lines.push(curLine);
            curLine = w;
          }
        }
        if (curLine) lines.push(curLine);
        return lines;
      }

      // Helper Menggambar Kotak Tabel Presisi
      function drawTableRow(x, y, w, h, cols, bg = null) {
        if (bg) {
          page.drawRectangle({
            x: x, y: y, width: w, height: h,
            color: bg,
            borderColor: black, borderWidth: 0.6
          });
        } else {
          page.drawRectangle({
            x: x, y: y, width: w, height: h,
            borderColor: black, borderWidth: 0.6
          });
        }
        let curX = x;
        for (let i = 0; i < cols.length; i++) {
          const col = cols[i];
          if (i > 0 && !col.skipLeftBorder) {
            page.drawLine({
              start: { x: curX, y: y },
              end: { x: curX, y: y + h },
              color: black, thickness: 0.6
            });
          }
          if (col.check) {
            drawCheckmark(curX + col.w / 2, y + h / 2, col.checkSize || 8.5);
          } else if (col.richType === 'hari_bulan_tahun') {
            // Render Hari / Bulan (strikethrough) / Tahun (strikethrough) identik 1:1 dengan HTML
            const fSize = col.size || 9.5;
            const sHari = 'Hari / ';
            const sBulan = 'Bulan';
            const sSlash = ' / ';
            const sTahun = 'Tahun';
            const wHari = fontRegular.widthOfTextAtSize(sHari, fSize);
            const wBulan = fontRegular.widthOfTextAtSize(sBulan, fSize);
            const wSlash = fontRegular.widthOfTextAtSize(sSlash, fSize);
            const wTahun = fontRegular.widthOfTextAtSize(sTahun, fSize);
            const totalW = wHari + wBulan + wSlash + wTahun;
            let rx = curX + (col.w - totalW) / 2;
            const ry = y + (h / 2 - fSize / 2.5);

            page.drawText(sHari, { x: rx, y: ry, size: fSize, font: fontRegular, color: black });
            rx += wHari;
            page.drawText(sBulan, { x: rx, y: ry, size: fSize, font: fontRegular, color: black });
            page.drawLine({ start: { x: rx - 1, y: ry + fSize * 0.35 }, end: { x: rx + wBulan + 1, y: ry + fSize * 0.35 }, thickness: 0.7, color: black });
            rx += wBulan;
            page.drawText(sSlash, { x: rx, y: ry, size: fSize, font: fontRegular, color: black });
            rx += wSlash;
            page.drawText(sTahun, { x: rx, y: ry, size: fSize, font: fontRegular, color: black });
            page.drawLine({ start: { x: rx - 1, y: ry + fSize * 0.35 }, end: { x: rx + wTahun + 1, y: ry + fSize * 0.35 }, thickness: 0.7, color: black });
          } else if (col.lines && Array.isArray(col.lines)) {
            const fSize = col.size || 9.5;
            const font = col.bold ? fontBold : fontRegular;
            const lineH = col.lineHeight || 12;
            let startLineY = y + h - (col.padTop || 12);
            for (const lineStr of col.lines) {
              const t = safeWinAnsi(lineStr);
              let tx = curX + (col.padX || 5);
              if (col.align === 'center') {
                tx = curX + (col.w - font.widthOfTextAtSize(t, fSize)) / 2;
              }
              page.drawText(t, { x: tx, y: startLineY, size: fSize, font, color: black });
              startLineY -= lineH;
            }
          } else if (col.text !== undefined && col.text !== null && col.text !== '') {
            const rawText = String(col.text);
            if (rawText.includes('✓') || rawText.includes('\u2713')) {
              drawCheckmark(curX + col.w / 2, y + h / 2, 8.5);
            } else {
              const fontSize = col.size || 9.5;
              const font = col.bold ? fontBold : fontRegular;
              const text = safeWinAnsi(rawText);
              let textX = curX + (col.padX !== undefined ? col.padX : 5);
              let textY = y + (col.padY !== undefined ? col.padY : (h / 2 - fontSize / 2.5));
              if (col.align === 'center') {
                const tw = font.widthOfTextAtSize(text, fontSize);
                textX = curX + (col.w - tw) / 2;
              } else if (col.align === 'right') {
                const tw = font.widthOfTextAtSize(text, fontSize);
                textX = curX + col.w - tw - 5;
              }
              page.drawText(text, {
                x: textX,
                y: textY,
                size: fontSize,
                font: font,
                color: black
              });
            }
          }
          curX += col.w;
        }
      }

      // =============================================================
      // HEADER KIRI & KANAN (TUJUAN & TANGGAL DINAS)
      // =============================================================
      page.drawText('Kepada Yth.', { x: marginX, y: currentY - 10, size: 9.5, font: fontRegular, color: black });
      page.drawText('Ketua Pengadilan Agama Indramayu', { x: marginX, y: currentY - 22, size: 9.5, font: fontBold, color: black });
      page.drawText('Di-', { x: marginX, y: currentY - 34, size: 9.5, font: fontRegular, color: black });
      page.drawText('    Indramayu', { x: marginX, y: currentY - 46, size: 9.5, font: fontRegular, color: black });

      // Header Kanan (Tanggal)
      const tglLengkapStr = this.formatDateIndoCetak(log.tgl_pengajuan || '');
      const tglText = `Indramayu, ${tglLengkapStr}`;
      const tglWidth = fontRegular.widthOfTextAtSize(tglText, 9.5);
      page.drawText(tglText, { x: width - marginX - tglWidth, y: currentY - 10, size: 9.5, font: fontRegular, color: black });

      currentY -= 54;

      // =============================================================
      // JUDUL RESMI BLANKO
      // =============================================================
      const titleText = 'PERMINTAAN DAN PEMBERIAN CUTI';
      const titleW = fontBold.widthOfTextAtSize(titleText, 11.5);
      const titleX = (width - titleW) / 2;
      page.drawText(titleText, { x: titleX, y: currentY - 10, size: 11.5, font: fontBold, color: black });
      page.drawLine({ start: { x: titleX, y: currentY - 11.5 }, end: { x: titleX + titleW, y: currentY - 11.5 }, color: black, thickness: 0.8 });

      const partsTgl = String(log.tgl_pengajuan || '').split('/');
      const romawiArr = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
      const romawiCetak = (partsTgl[1] ? romawiArr[parseInt(partsTgl[1], 10) - 1] : 'X') || 'X';
      const tahunCetak = partsTgl[2] || new Date().getFullYear();
      const defaultNoSurat = `Nomor :          /KPA.W10-A/KP5.3/${romawiCetak}/${tahunCetak}`;
      const rawNomor = String(log.nomor_surat || '').trim();
      const isValidNomor = rawNomor !== '' && !rawNomor.includes('NOMOR_MYSIMS_TERCATAT') && !rawNomor.includes('undefined');
      const noSurat = isValidNomor ? `Nomor : ${rawNomor}` : defaultNoSurat;
      const noW = fontRegular.widthOfTextAtSize(noSurat, 9.5);
      page.drawText(noSurat, { x: (width - noW) / 2, y: currentY - 24, size: 9.5, font: fontRegular, color: black });

      currentY -= 32;

      // =============================================================
      // I. DATA PEGAWAI
      // =============================================================
      const secTitleH = 15;
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'I. DATA PEGAWAI', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      const c1 = 80;
      const c2 = 250;
      const c3 = 100;
      const c4 = contentWidth - c1 - c2 - c3;
      const rowH1 = 17;

      drawTableRow(marginX, currentY - rowH1, contentWidth, rowH1, [
        { text: 'Nama', w: c1, size: 9.5 },
        { text: pns.nama || '-', w: c2, bold: true, size: 10 },
        { text: 'NIP', w: c3, size: 9.5 },
        { text: pns.nip || '-', w: c4, bold: true, size: 10 }
      ]);
      currentY -= rowH1;

      drawTableRow(marginX, currentY - rowH1, contentWidth, rowH1, [
        { text: 'Jabatan', w: c1, size: 9.5 },
        { text: this.formatJabatanSingkat(pns.jabatan) || '-', w: c2, size: 9.5 },
        { text: 'Masa Kerja', w: c3, size: 9.5 },
        { text: '-', w: c4, align: 'center', size: 9.5 }
      ]);
      currentY -= rowH1;

      drawTableRow(marginX, currentY - rowH1, contentWidth, rowH1, [
        { text: 'Unit Kerja', w: c1, size: 9.5 },
        { text: 'Pengadilan Agama Indramayu', w: contentWidth - c1, size: 9.5 }
      ]);
      currentY -= rowH1 + 6;

      // =============================================================
      // II. JENIS CUTI YANG DIAMBIL
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'II. JENIS CUTI YANG DIAMBIL', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      const jW1 = 222;
      const jW2 = 55.64;
      const jW3 = 222;
      const jW4 = contentWidth - jW1 - jW2 - jW3;
      const rowH2 = 16.5;

      const chkTahunan = (log.jenis === 'Tahunan');
      const chkBesar = (log.jenis === 'Besar');
      const chkSakit = (log.jenis === 'Sakit');
      const chkMelahirkan = (log.jenis === 'Melahirkan');
      const chkPenting = (log.jenis === 'Alasan Penting' || log.jenis === 'Penting');
      const chkCltn = (log.jenis === 'CLTN');

      drawTableRow(marginX, currentY - rowH2, contentWidth, rowH2, [
        { text: '1. Cuti Tahunan', w: jW1, size: 9.5 },
        { check: chkTahunan, w: jW2 },
        { text: '4. Cuti Melahirkan', w: jW3, size: 9.5 },
        { check: chkMelahirkan, w: jW4 }
      ]);
      currentY -= rowH2;

      drawTableRow(marginX, currentY - rowH2, contentWidth, rowH2, [
        { text: '2. Cuti Besar', w: jW1, size: 9.5 },
        { check: chkBesar, w: jW2 },
        { text: '5. Cuti Karena Alasan Penting', w: jW3, size: 9.5 },
        { check: chkPenting, w: jW4 }
      ]);
      currentY -= rowH2;

      drawTableRow(marginX, currentY - rowH2, contentWidth, rowH2, [
        { text: '3. Cuti Sakit', w: jW1, size: 9.5 },
        { check: chkSakit, w: jW2 },
        { text: '6. Cuti di Luar Tanggungan Negara', w: jW3, size: 9.5 },
        { check: chkCltn, w: jW4 }
      ]);
      currentY -= rowH2 + 6;

      // =============================================================
      // III. ALASAN CUTI
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'III. ALASAN CUTI', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      let alasanText = log.alasan || '-';
      if (alasanText.includes('[USULAN PEMBATALAN]:')) {
        const p = alasanText.split('[USULAN PEMBATALAN]:');
        alasanText = p[0].trim() + ' [USULAN PEMBATALAN]: ' + p[1].trim();
      }
      const rowH3 = 24;
      drawTableRow(marginX, currentY - rowH3, contentWidth, rowH3, [
        { text: alasanText, w: contentWidth, size: 9.5, padY: 7 }
      ]);
      currentY -= rowH3 + 6;

      // =============================================================
      // IV. LAMANYA CUTI
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'IV. LAMANYA CUTI', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      const durasiStr = String(log.sisa_cuti || log.durasi || '1');
      const tglMulaiStr = this.formatDateIndoCetak(log.tgl_mulai);
      const tglSelesaiStr = this.formatDateIndoCetak(log.tgl_selesai);
      const rowH4 = 17.5;

      drawTableRow(marginX, currentY - rowH4, contentWidth, rowH4, [
        { text: 'Selama', w: 56, size: 9.5 },
        { text: durasiStr, w: 45, align: 'center', bold: true, size: 10 },
        { richType: 'hari_bulan_tahun', w: 115 },
        { text: 'mulai tanggal', w: 85, size: 9.5 },
        { text: tglMulaiStr, w: 110, align: 'center', size: 9.5 },
        { text: 's.d', w: 28, align: 'center', size: 9.5 },
        { text: tglSelesaiStr, w: contentWidth - 56 - 45 - 115 - 85 - 110 - 28, align: 'center', size: 9.5 }
      ]);
      currentY -= rowH4 + 6;

      // =============================================================
      // V. CATATAN CUTI
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'V. CATATAN CUTI', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      let hist = {};
      if (log.history) {
        try { hist = typeof log.history === 'string' ? JSON.parse(log.history) : log.history; } catch (e) { hist = {}; }
      }

      let leaveYear = Number(hist.year_n) || 0;
      if (!leaveYear && log.tgl_mulai) {
        const pMulai = String(log.tgl_mulai).trim().split(/[-/]/);
        if (pMulai.length === 3) {
          const cand = pMulai[0].length === 4 ? parseInt(pMulai[0], 10) : parseInt(pMulai[2], 10);
          if (cand >= 2020 && cand <= 2100) leaveYear = cand;
        }
      }
      if (!leaveYear && log.tgl_pengajuan) {
        const pAju = String(log.tgl_pengajuan).trim().split(/[-/]/);
        if (pAju.length === 3) {
          const cand = pAju[0].length === 4 ? parseInt(pAju[0], 10) : parseInt(pAju[2], 10);
          if (cand >= 2020 && cand <= 2100) leaveYear = cand;
        }
      }
      if (!leaveYear) leaveYear = new Date().getFullYear();

      const statusLower = String(log.status || '').trim().toLowerCase();
      const isRefunded = (statusLower === 'ditolak' || statusLower === 'perubahan' || statusLower === 'dibatalkan');
      const hY24 = (!isRefunded && log.jenis === 'Tahunan') ? Number(hist.y24 || 0) : 0;
      const hY25 = (!isRefunded && log.jenis === 'Tahunan') ? Number(hist.y25 || 0) : 0;
      const hY26 = (!isRefunded && log.jenis === 'Tahunan') ? Number(hist.y26 || 0) : 0;
      const hHangusN2 = (!isRefunded && log.jenis === 'Tahunan') ? Number(hist.hangus_n2 || 0) : 0;
      const hHangusBesar = (!isRefunded && log.jenis === 'Besar') ? Number(hist.hangus_n_besar || 0) : 0;

      let sAw24, sAw25, sAw26, sAk24, sAk25, sAk26;
      if (Array.isArray(hist.snap_awal) && hist.snap_awal.length === 3 && Array.isArray(hist.snap_akhir) && hist.snap_akhir.length === 3) {
        sAw24 = Number(hist.snap_awal[0] || 0);
        sAw25 = Number(hist.snap_awal[1] || 0);
        sAw26 = Number(hist.snap_awal[2] || 0);
        sAk24 = isRefunded ? sAw24 : Number(hist.snap_akhir[0] || 0);
        sAk25 = isRefunded ? sAw25 : Number(hist.snap_akhir[1] || 0);
        sAk26 = isRefunded ? sAw26 : Number(hist.snap_akhir[2] || 0);
      } else {
        sAw24 = Number(pns.s_tahunan_2024 || 0) + hY24 + hHangusN2;
        sAw25 = Number(pns.s_tahunan_2025 || 0) + hY25;
        sAw26 = Number(pns.s_tahunan_2026 || 0) + hY26 + hHangusBesar;
        sAk24 = Math.max(0, sAw24 - hY24 - hHangusN2);
        sAk25 = Math.max(0, sAw25 - hY25);
        sAk26 = Math.max(0, sAw26 - hY26 - hHangusBesar);
      }

      const vW1 = 40;
      const vW2 = 74;
      const vW3 = 106;
      const leftW = vW1 + vW2 + vW3; // 220 pt (Kolom 1-3)
      const vW4 = 100; // 100 pt (Kolom 4 Paraf)
      const parafX = marginX + leftW; // Titik awal Kolom 4
      const rightX = parafX + vW4; // Titik awal Kolom 5-6
      const vW5 = 190;
      const vW6 = contentWidth - leftW - vW4 - vW5; // 45.28 pt
      const rightW = vW5 + vW6; // 235.28 pt (Kolom 5-6)
      const rowH5 = 14.5; // Ketinggian baris proporsional & rapat rapih identik HTML

      const sec5TopY = currentY;

      // -------------------------------------------------------------
      // Baris 1: Row 1
      // -------------------------------------------------------------
      const yRow1 = sec5TopY - rowH5;
      // Kiri: 1. Cuti Tahunan
      drawTableRow(marginX, yRow1, leftW, rowH5, [
        { text: '1. Cuti Tahunan', w: leftW, bold: true, size: 9.5 }
      ]);
      // Kanan: 2. Cuti Besar
      drawTableRow(rightX, yRow1, rightW, rowH5, [
        { text: '2. Cuti Besar', w: vW5, size: 9.5 },
        { text: String(pns.s_besar || '0'), w: vW6, align: 'center', bold: true, size: 9.5 }
      ]);

      // -------------------------------------------------------------
      // Baris 2: Row 2 (Sub-Header Tabel Cuti Tahunan)
      // -------------------------------------------------------------
      const yRow2 = sec5TopY - (rowH5 * 2);
      // Kiri: Tahun | Sisa (Awal) | Keterangan (Sisa)
      drawTableRow(marginX, yRow2, leftW, rowH5, [
        { text: 'Tahun', w: vW1, align: 'center', bold: true, size: 9.5 },
        { text: 'Sisa (Awal)', w: vW2, align: 'center', bold: true, size: 9.5 },
        { text: 'Keterangan (Sisa)', w: vW3, align: 'center', bold: true, size: 9.5 }
      ]);
      // Kanan: 3. Cuti Sakit
      drawTableRow(rightX, yRow2, rightW, rowH5, [
        { text: '3. Cuti Sakit', w: vW5, size: 9.5 },
        { text: String(pns.s_sakit || '0'), w: vW6, align: 'center', bold: true, size: 9.5 }
      ]);

      // -------------------------------------------------------------
      // Baris 3: Row 3 (N-2)
      // -------------------------------------------------------------
      const yRow3 = sec5TopY - (rowH5 * 3);
      // Kiri: Tahun N-2
      drawTableRow(marginX, yRow3, leftW, rowH5, [
        { text: String(leaveYear - 2), w: vW1, align: 'center', size: 9.5 },
        { text: String(sAw24), w: vW2, align: 'center', size: 9.5 },
        { text: String(sAk24), w: vW3, align: 'center', size: 9.5 }
      ]);
      // Kanan: 4. Cuti Melahirkan
      drawTableRow(rightX, yRow3, rightW, rowH5, [
        { text: '4. Cuti Melahirkan', w: vW5, size: 9.5 },
        { text: String(pns.s_melahirkan || '0'), w: vW6, align: 'center', bold: true, size: 9.5 }
      ]);

      // -------------------------------------------------------------
      // Baris 4: Row 4 (N-1)
      // -------------------------------------------------------------
      const yRow4 = sec5TopY - (rowH5 * 4);
      // Kiri: Tahun N-1
      drawTableRow(marginX, yRow4, leftW, rowH5, [
        { text: String(leaveYear - 1), w: vW1, align: 'center', size: 9.5 },
        { text: String(sAw25), w: vW2, align: 'center', size: 9.5 },
        { text: String(sAk25), w: vW3, align: 'center', size: 9.5 }
      ]);
      // Kanan: 5. Cuti Karena Alasan Penting
      drawTableRow(rightX, yRow4, rightW, rowH5, [
        { text: '5. Cuti Karena Alasan Penting', w: vW5, size: 9.5 },
        { text: String(pns.s_penting || '0'), w: vW6, align: 'center', bold: true, size: 9.5 }
      ]);

      // -------------------------------------------------------------
      // Baris 5: Row 5 (N)
      // -------------------------------------------------------------
      const yRow5 = sec5TopY - (rowH5 * 5);
      // Kiri: Tahun N
      drawTableRow(marginX, yRow5, leftW, rowH5, [
        { text: String(leaveYear), w: vW1, align: 'center', size: 9.5 },
        { text: String(sAw26), w: vW2, align: 'center', size: 9.5 },
        { text: String(sAk26), w: vW3, align: 'center', size: 9.5 }
      ]);
      // Kanan: 6. Cuti di Luar Tanggungan Negara
      drawTableRow(rightX, yRow5, rightW, rowH5, [
        { text: '6. Cuti di Luar Tanggungan Negara', w: vW5, size: 9.5 },
        { text: String(pns.s_cltn || '0'), w: vW6, align: 'center', bold: true, size: 9.5 }
      ]);

      // -------------------------------------------------------------
      // Kolom 4 (Paraf Petugas Cuti): 2 Kotak Bersih Seamless Identik HTML
      // -------------------------------------------------------------
      // Kotak 1 (Header): Rowspan 2 baris (Row 1 & 2), tinggi 29 pt (rapih & proporsional)
      page.drawRectangle({
        x: parafX,
        y: yRow2,
        width: vW4,
        height: rowH5 * 2,
        borderColor: black,
        borderWidth: 0.6
      });
      const parafTitle = 'Paraf Petugas Cuti';
      const parafTitleW = fontBold.widthOfTextAtSize(parafTitle, 9.5);
      page.drawText(parafTitle, {
        x: parafX + (vW4 - parafTitleW) / 2,
        y: yRow2 + ((rowH5 * 2) - 9.5) / 2 + 1,
        size: 9.5,
        font: fontBold,
        color: black
      });

      // Kotak 2 (QR Barcode): Rowspan 3 baris (Row 3, 4, 5), tinggi 43.5 pt tanpa sekat horizontal
      page.drawRectangle({
        x: parafX,
        y: yRow5,
        width: vW4,
        height: rowH5 * 3,
        borderColor: black,
        borderWidth: 0.6
      });

      // Gambar Barcode QR Paraf persis di tengah Kotak 2
      if (qrParafImg) {
        const pQrSize = 35;
        page.drawImage(qrParafImg, {
          x: parafX + (vW4 - pQrSize) / 2,
          y: yRow5 + ((rowH5 * 3) - pQrSize) / 2,
          width: pQrSize,
          height: pQrSize
        });
      }

      currentY = yRow5 - 6;

      // =============================================================
      // VI. ALAMAT SELAMA MENJALANKAN CUTI & SIGNATURE PEMOHON
      // =============================================================
      const viLeftW = 345;
      const telpColW = 95;
      const alamatColW = viLeftW - telpColW; // 250 pt

      const alamatRaw = log.alamat || '-';
      const alamatLines = wrapText(alamatRaw, fontRegular, 9.5, alamatColW - 14);

      // Tinggi tabel alamat kiri proporsional (mengikuti baris teks seperti HTML)
      const viContentH = Math.max(32, (alamatLines.length * 12.5) + 8);
      const viTableTotalH = secTitleH + viContentH;

      // 1. Header Tabel Alamat & Telepon (Kiri)
      page.drawRectangle({
        x: marginX,
        y: currentY - secTitleH,
        width: viLeftW,
        height: secTitleH,
        color: headerBg,
        borderColor: black,
        borderWidth: 0.6
      });
      page.drawText('VI. ALAMAT SELAMA MENJALANKAN CUTI', {
        x: marginX + 6,
        y: currentY - 11,
        size: 9.5,
        font: fontBold,
        color: black
      });
      const telpHeaderTxt = 'TELPON / HP';
      const telpHeaderW = fontBold.widthOfTextAtSize(telpHeaderTxt, 9.5);
      page.drawText(telpHeaderTxt, {
        x: marginX + alamatColW + (telpColW - telpHeaderW) / 2,
        y: currentY - 11,
        size: 9.5,
        font: fontBold,
        color: black
      });

      // 2. Kotak Konten Alamat & Telepon (Kiri)
      page.drawRectangle({
        x: marginX,
        y: currentY - viTableTotalH,
        width: viLeftW,
        height: viContentH,
        borderColor: black,
        borderWidth: 0.6
      });
      // Garis Pemisah Vertikal Alamat dan Telepon
      page.drawLine({
        start: { x: marginX + alamatColW, y: currentY },
        end: { x: marginX + alamatColW, y: currentY - viTableTotalH },
        color: black,
        thickness: 0.6
      });

      // 3. Teks Isi Alamat (Bungkus Baris Rapi dengan Padding Seimbang Atas & Bawah)
      let alY = currentY - secTitleH - 12;
      for (const aLine of alamatLines) {
        page.drawText(safeWinAnsi(aLine), { x: marginX + 6, y: alY, size: 9.5, font: fontRegular, color: black });
        alY -= 12.5;
      }

      // 4. Teks No HP (Tengah Vertikal & Horizontal Presisi)
      const hpText = safeWinAnsi(pns.no_hp || log.no_hp || '-');
      const hpTextW = fontBold.widthOfTextAtSize(hpText, 9.5);
      const hpY = (currentY - viTableTotalH) + ((viContentH - 9.5) / 2) + 1;
      page.drawText(hpText, {
        x: marginX + alamatColW + (telpColW - hpTextW) / 2,
        y: hpY,
        size: 9.5,
        font: fontBold,
        color: black
      });

      // 5. Area TTD Pemohon (Kanan, rata rapih berdampingan)
      const pemohonX = marginX + viLeftW + 25;
      const pemohonY = currentY;
      page.drawText('Hormat Saya,', { x: pemohonX, y: currentY - 10, size: 9.5, font: fontRegular, color: black });

      const ttdBottomY = currentY - 13 - qrSize;
      drawSigOrQr(wetPemohonImg, wetSigs.pemohon, qrPemohonImg, pemohonX, ttdBottomY);

      const pnsNama = safeWinAnsi(pns.nama || '-');
      const pnsNamaW = fontBold.widthOfTextAtSize(pnsNama, 9.5);
      page.drawText(pnsNama, { x: pemohonX, y: ttdBottomY - 12, size: 9.5, font: fontBold, color: black });
      page.drawLine({
        start: { x: pemohonX, y: ttdBottomY - 13.5 },
        end: { x: pemohonX + pnsNamaW, y: ttdBottomY - 13.5 },
        color: black,
        thickness: 0.6
      });
      page.drawText(safeWinAnsi(`NIP. ${pns.nip || '-'}`), {
        x: pemohonX,
        y: ttdBottomY - 24,
        size: 9,
        font: fontRegular,
        color: black
      });

      const totalSec6H = Math.max(viTableTotalH, 13 + qrSize + 26);
      currentY -= totalSec6H + 6;

      // =============================================================
      // VII. PERTIMBANGAN ATASAN LANGSUNG
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'VII. PERTIMBANGAN ATASAN LANGSUNG', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      const col4W = contentWidth / 4;
      const statusAtasan = (log.status_atasan || log.status || '').toUpperCase();
      const isSetujuAtasan = statusAtasan.includes('SETUJU') || statusAtasan.includes('ACC') || statusAtasan.includes('SELESAI');

      const atasanRowH1 = 15.5;
      drawTableRow(marginX, currentY - atasanRowH1, contentWidth, atasanRowH1, [
        { text: 'DISETUJUI', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'PERUBAHAN', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'DITANGGUHKAN', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'TIDAK DISETUJUI', w: col4W, align: 'center', bold: true, size: 9.5 }
      ]);
      currentY -= atasanRowH1;

      const atasanRowH2 = 16.5;
      drawTableRow(marginX, currentY - atasanRowH2, contentWidth, atasanRowH2, [
        { check: isSetujuAtasan, w: col4W },
        { text: '', w: col4W },
        { text: '', w: col4W },
        { text: '', w: col4W }
      ]);
      currentY -= atasanRowH2;

      // Blok TTD Atasan
      const atasanBlockH = 80;
      const atasanX = marginX + contentWidth - 210;
      const atasanY = currentY;
      const atasanJabatan = safeWinAnsi(this.formatJabatanSingkat(atasan.jabatan) || 'Atasan Langsung');
      page.drawText(atasanJabatan, { x: atasanX, y: currentY - 10, size: 9.5, font: fontBold, color: black });

      if (isSetujuAtasan) {
        drawSigOrQr(wetAtasanImg, wetSigs.atasan, qrAtasanImg, atasanX, currentY - 14 - qrSize);
      }

      const atasanNama = safeWinAnsi(atasan.nama || '-');
      const atasanNamaW = fontBold.widthOfTextAtSize(atasanNama, 9.5);
      page.drawText(atasanNama, { x: atasanX, y: currentY - 69, size: 9.5, font: fontBold, color: black });
      page.drawLine({ start: { x: atasanX, y: currentY - 70.5 }, end: { x: atasanX + atasanNamaW, y: currentY - 70.5 }, color: black, thickness: 0.6 });
      page.drawText(safeWinAnsi(`NIP. ${atasan.nip || '-'}`), { x: atasanX, y: currentY - 80, size: 9, font: fontRegular, color: black });

      currentY -= atasanBlockH + 7;

      // =============================================================
      // VIII. KEPUTUSAN PEJABAT YANG BERWENANG
      // =============================================================
      drawTableRow(marginX, currentY - secTitleH, contentWidth, secTitleH, [
        { text: 'VIII. KEPUTUSAN PEJABAT YANG BERWENANG MEMBERIKAN CUTI', w: contentWidth, bold: true, size: 9.5 }
      ], headerBg);
      currentY -= secTitleH;

      const statusPejabat = (log.status_pejabat || log.status || '').toUpperCase();
      const isSetujuPejabat = statusPejabat.includes('SETUJU') || statusPejabat.includes('ACC') || statusPejabat.includes('SELESAI');

      drawTableRow(marginX, currentY - atasanRowH1, contentWidth, atasanRowH1, [
        { text: 'DISETUJUI', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'PERUBAHAN', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'DITANGGUHKAN', w: col4W, align: 'center', bold: true, size: 9.5 },
        { text: 'TIDAK DISETUJUI', w: col4W, align: 'center', bold: true, size: 9.5 }
      ]);
      currentY -= atasanRowH1;

      drawTableRow(marginX, currentY - atasanRowH2, contentWidth, atasanRowH2, [
        { check: isSetujuPejabat, w: col4W },
        { text: '', w: col4W },
        { text: '', w: col4W },
        { text: '', w: col4W }
      ]);
      currentY -= atasanRowH2;

      // Blok TTD Pejabat
      const pejabatBlockH = 80;
      const pejabatX = marginX + contentWidth - 210;
      const pejabatY = currentY;
      page.drawText(safeWinAnsi(pejabat.jabatan || 'Ketua'), { x: pejabatX, y: currentY - 10, size: 9.5, font: fontBold, color: black });

      if (isSetujuPejabat) {
        drawSigOrQr(wetPejabatImg, wetSigs.pejabat, qrPejabatImg, pejabatX, currentY - 14 - qrSize);
        if (wetPejabatImg && wetStempelImg) {
          const stMeta = wetSigs.stempel || {};
          const rawSScale = Number(stMeta.scale_pct);
          const sScale = isNaN(rawSScale) ? 100 : Math.max(60, Math.min(160, rawSScale));
          const rawSX = Number(stMeta.offset_x_px);
          const sOffsetX = (stMeta.offset_x_px !== undefined && stMeta.offset_x_px !== null && stMeta.offset_x_px !== '' && !isNaN(rawSX))
            ? Math.max(-110, Math.min(20, rawSX)) : -58;
          const rawSY = Number(stMeta.offset_y_px);
          const sOffsetY = (stMeta.offset_y_px !== undefined && stMeta.offset_y_px !== null && stMeta.offset_y_px !== '' && !isNaN(rawSY))
            ? Math.max(-40, Math.min(30, rawSY)) : -18;
          const rawSOp = Number(stMeta.opacity_pct);
          const sOpacity = isNaN(rawSOp) ? 0.85 : Math.max(0.5, Math.min(1, rawSOp / 100));
          const stempelH = 81 * (sScale / 100);
          const stempelAspect = (wetStempelImg.width && wetStempelImg.height) ? (wetStempelImg.width / wetStempelImg.height) : 0.786;
          const stempelW = stempelH * stempelAspect;
          const stempelX = Math.max(marginX + 2, pejabatX + (sOffsetX * 0.75));
          const stempelY = Math.max(8, (currentY - 14 - qrSize) + (sOffsetY * 0.75));
          page.drawImage(wetStempelImg, {
            x: stempelX,
            y: stempelY,
            width: stempelW,
            height: stempelH,
            opacity: sOpacity
          });
        }
      }

      const pejabatNama = safeWinAnsi(pejabat.nama || '-');
      const pejabatNamaW = fontBold.widthOfTextAtSize(pejabatNama, 9.5);
      page.drawText(pejabatNama, { x: pejabatX, y: currentY - 69, size: 9.5, font: fontBold, color: black });
      page.drawLine({ start: { x: pejabatX, y: currentY - 70.5 }, end: { x: pejabatX + pejabatNamaW, y: currentY - 70.5 }, color: black, thickness: 0.6 });
      page.drawText(safeWinAnsi(`NIP. ${pejabat.nip || '-'}`), { x: pejabatX, y: currentY - 80, size: 9, font: fontRegular, color: black });

      // =============================================================
      // PEMBUATAN KAMUS TANDA TANGAN DIGITAL MULTI-TIER X.509 PAdES
      // =============================================================
      const byteRangePlaceholder = [
        PDFNumber.of(0),
        PDFNumber.of(1000000000),
        PDFNumber.of(1000000000),
        PDFNumber.of(1000000000)
      ];
      const byteRangeArray = pdfDoc.context.obj(byteRangePlaceholder);
      const dummyContents = PDFHexString.of('0'.repeat(this.SIGNATURE_SLOT_SIZE));

      // Koordinat Area Tanda Tangan Fisik Presisi
      const pemohonRect = [Math.round(pemohonX), Math.round(pemohonY - 82), Math.round(pemohonX + 180), Math.round(pemohonY)];
      const atasanRect = [Math.round(atasanX), Math.round(atasanY - 82), Math.round(atasanX + 180), Math.round(atasanY)];
      const pejabatRect = [Math.round(pejabatX), Math.round(pejabatY - 82), Math.round(pejabatX + 180), Math.round(pejabatY)];

      // 1. Signature Field 1: Pemohon (Pegawai yang mengajukan cuti)
      const sig1Reason = 'Pengajuan Permohonan Cuti Pegawai Pengadilan Agama Indramayu';
      const sig1Dict = pdfDoc.context.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'adbe.pkcs7.detached',
        ByteRange: byteRangeArray,
        Contents: dummyContents,
        Reason: PDFString.of(sig1Reason),
        M: PDFString.of(`D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}+07'00'`),
        Name: PDFString.of(pns.nama || 'Pemohon Cuti'),
        Location: PDFString.of('Indramayu')
      });
      const sig1DictRef = pdfDoc.context.register(sig1Dict);

      const widget1Dict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        Rect: pemohonRect,
        V: sig1DictRef,
        T: PDFString.of('Signature1'),
        F: 132,
        P: page.ref
      });
      const widget1Ref = pdfDoc.context.register(widget1Dict);

      // 2. Signature Field 2: Atasan Langsung
      const widget2Dict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        Rect: atasanRect,
        T: PDFString.of('Signature2'),
        F: 132,
        P: page.ref
      });
      const widget2Ref = pdfDoc.context.register(widget2Dict);

      // 3. Signature Field 3: Pejabat Yang Berwenang
      const widget3Dict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        Rect: pejabatRect,
        T: PDFString.of('Signature3'),
        F: 132,
        P: page.ref
      });
      const widget3Ref = pdfDoc.context.register(widget3Dict);

      page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([widget1Ref, widget2Ref, widget3Ref]));

      const acroFormDict = pdfDoc.context.obj({
        Fields: [widget1Ref, widget2Ref, widget3Ref],
        SigFlags: 3
      });
      pdfDoc.catalog.set(PDFName.of('AcroForm'), acroFormDict);

      // Simpan PDF mentah (Rev 1 Base)
      let signedBytes = await pdfDoc.save({ useObjectStreams: false });

      // Bangkitkan Sertifikat & Tanda Tangani Rev 1: Pemohon (Pegawai)
      const certPemohon = this.generateCertificate(pns);
      signedBytes = this.signPdfBytes(signedBytes, certPemohon, {
        reason: sig1Reason,
        location: 'Indramayu',
        signerName: pns.nama || 'Pemohon Cuti'
      });

      const pageRefStr = (page.ref && page.ref.tag) ? page.ref.tag : `${page.ref.objectNumber} ${page.ref.generationNumber || 0} R`;

      // Rev 2: Atasan Langsung (Jika sudah disetujui atasan)
      if (isSetujuAtasan) {
        signedBytes = this.appendSignatureRevision(
          signedBytes,
          widget2Ref.objectNumber,
          atasanRect,
          atasan,
          'Signature2',
          'Persetujuan Cuti Pegawai oleh Atasan Langsung',
          pageRefStr
        );
      }

      // Rev 3: Pejabat Yang Berwenang (Jika sudah disetujui pejabat)
      if (isSetujuPejabat) {
        signedBytes = this.appendSignatureRevision(
          signedBytes,
          widget3Ref.objectNumber,
          pejabatRect,
          pejabat,
          'Signature3',
          'Pengesahan Formulir Cuti oleh Pejabat Yang Berwenang',
          pageRefStr
        );
      }

      return signedBytes;
    },

    /**
     * Membangun dan mengunduh file PDF ber-TTE Digital berdasarkan ID Cuti
     * @param {string|number} id
     */
    async downloadSignedCutiPdf(id) {
      try {
        if (!this.isReady() && typeof global.ensureVendorLibs === 'function') {
          await global.ensureVendorLibs(['pdf-lib', 'forge']);
        }
        if (!this.isReady()) {
          throw new Error('Pustaka kriptografi belum siap. Silakan muat ulang halaman.');
        }

        const notify = global.showNotify || console.log;
        notify('Memproses TTE Digital', 'Sedang merakit dokumen PDF biner & membubuhkan TTE 3 pihak...', 'info');

        const stateObj = global.state || (global.window && global.window.state) || {};
        const cutiLogs = stateObj.cutiLogs || [];
        const usersList = stateObj.usersList || [];

        const log = cutiLogs.find(l => String(l.id) === String(id));
        if (!log) throw new Error('Data transaksi cuti tidak ditemukan.');

        const pns = usersList.find(u => String(u.nip) === String(log.nip)) || { nama: log.nama || '-', nip: log.nip || '-', jabatan: log.jabatan || '-' };
        const atasan = usersList.find(u => String(u.nip) === String(log.atasan_nip)) || { nama: log.atasan_nama || '-', nip: log.atasan_nip || '-', jabatan: log.atasan_jabatan || 'Atasan Langsung' };
        const pejabat = usersList.find(u => String(u.nip) === String(log.pejabat_nip)) || { nama: log.pejabat_nama || 'H. Zulkifli, S.Ag., S.H., M.H.', nip: log.pejabat_nip || '197309081998031001', jabatan: 'Ketua' };

        const baseUrl = (global.window && global.window.location) ? (global.window.location.origin + global.window.location.pathname) : '';
        const verifyUrlPemohon = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=pemohon&nip=' + encodeURIComponent(pns.nip);
        const verifyUrlAtasan = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=atasan&nip=' + encodeURIComponent(atasan.nip);
        const verifyUrlPejabat = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=pejabat&nip=' + encodeURIComponent(pejabat.nip);

        const statusAtasan = (log.status_atasan || log.status || '').toUpperCase();
        const isSetujuAtasan = statusAtasan.includes('SETUJU') || statusAtasan.includes('ACC') || statusAtasan.includes('SELESAI');

        const statusPejabat = (log.status_pejabat || log.status || '').toUpperCase();
        const isSetujuPejabat = statusPejabat.includes('SETUJU') || statusPejabat.includes('ACC') || statusPejabat.includes('SELESAI');

        let qrPemohonDataUrl = '';
        let qrAtasanDataUrl = '';
        let qrPejabatDataUrl = '';
        let qrParafDataUrl = '';

        const qrWithLogo = (typeof window !== 'undefined' && window.generateQRCodeWithLogo) || global.generateQRCodeWithLogo;
        const qrEngine = (typeof window !== 'undefined' && window.TranskepQrEngine) || global.TranskepQrEngine;
        const logoEmblemUrl = 'img/Logo_PA_Imy.png';

        if (qrWithLogo) {
          qrPemohonDataUrl = await qrWithLogo(verifyUrlPemohon, { size: 300, logoSrc: logoEmblemUrl });
          if (isSetujuAtasan) {
            qrAtasanDataUrl = await qrWithLogo(verifyUrlAtasan, { size: 300, logoSrc: logoEmblemUrl });
          }
          if (isSetujuPejabat) {
            qrPejabatDataUrl = await qrWithLogo(verifyUrlPejabat, { size: 300, logoSrc: logoEmblemUrl });
          }
        } else if (qrEngine) {
          qrPemohonDataUrl = await qrEngine.generateQrDataUrl(verifyUrlPemohon, { size: 300, logoRatio: 0.28, logoSrc: logoEmblemUrl });
          if (isSetujuAtasan) {
            qrAtasanDataUrl = await qrEngine.generateQrDataUrl(verifyUrlAtasan, { size: 300, logoRatio: 0.28, logoSrc: logoEmblemUrl });
          }
          if (isSetujuPejabat) {
            qrPejabatDataUrl = await qrEngine.generateQrDataUrl(verifyUrlPejabat, { size: 300, logoRatio: 0.28, logoSrc: logoEmblemUrl });
          }
        }

        const qrSimple = (typeof window !== 'undefined' && window.generateQRCodeDataURL) || global.generateQRCodeDataURL;
        if (qrSimple) {
          qrParafDataUrl = qrSimple('Sudah diparaf oleh Petugas Cuti PA Indramayu', { size: 100 });
        } else if (qrEngine) {
          qrParafDataUrl = await qrEngine.generateQrDataUrl('Sudah diparaf oleh Petugas Cuti PA Indramayu', { size: 100 });
        }

        let wetSigs = {};
        if (typeof window !== 'undefined' && typeof window.fetchAuthorizedCutiSignatures === 'function') {
          try {
            wetSigs = await window.fetchAuthorizedCutiSignatures(log.id);
          } catch (eWet) {
            wetSigs = {};
          }
        }

        const signedBytes = await this.buildSignedCutiPdf(log, pns, atasan, pejabat, {
          pemohon: qrPemohonDataUrl,
          atasan: qrAtasanDataUrl,
          pejabat: qrPejabatDataUrl,
          paraf: qrParafDataUrl
        }, { wetSigs });

        // Trigger browser file download dengan nama terstandarisasi
        const blob = new Blob([signedBytes], { type: 'application/pdf' });
        const rawName = pns.nama || 'Pegawai';
        const cleanName = rawName
          .replace(/[^a-zA-Z0-9\s]/g, '')
          .trim()
          .replace(/\s+/g, '_');
        const fileName = `TRANSKEP_${cleanName}_sign_sign_sign.pdf`;

        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);

        notify('Sukses', `Dokumen PDF Ber-TTE Digital (${fileName}) berhasil diunduh!`, 'success');
      } catch (err) {
        console.error('❌ Gagal memproses TTE Digital:', err);
        const notify = global.showNotify || alert;
        notify('Gagal TTE Digital', err.message || 'Terjadi kesalahan sistem saat membuat PDF.', 'error');
      }
    },

    /**
     * Mengubah Data URI Base64 (mis. hasil canvas.toDataURL) menjadi Uint8Array tanpa fetch() agar lolos CSP.
     */
    dataUrlToUint8Array(dataUrl) {
      const b64 = String(dataUrl || '').split(',')[1] || '';
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
      }
      return out;
    },

    /**
     * Mengubah Uint8Array menjadi string Base64 murni untuk upload Google Drive via GAS.
     */
    uint8ToBase64(bytes) {
      const arr = (bytes instanceof Uint8Array) ? bytes : new Uint8Array(bytes);
      let bin = '';
      const CHUNK = 8192;
      for (let i = 0; i < arr.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, arr.subarray(i, Math.min(i + CHUNK, arr.length)));
      }
      return btoa(bin);
    },

    /**
     * Melindungi PDF SK (Flatten halaman menjadi gambar menyatu via PDF.js + Segel Kriptografis PKCS#7).
     * Otomatis melewati proses apabila PDF sudah membawa tanda tangan digital resmi (mis. BSrE).
     * @param {Uint8Array|ArrayBuffer} pdfBytes
     * @param {Object} options { flatten, seal, signerUser, noSk, judulSk }
     * @returns {Promise<{bytes: Uint8Array, flattened: boolean, signed: boolean, skippedExistingSig: boolean, numPages: number}>}
     */
    async protectAndSealPdf(pdfBytes, options = {}) {
      if (!this.isReady() && typeof global.ensureVendorLibs === 'function') {
        await global.ensureVendorLibs(['pdf-lib', 'forge']);
      }
      if (!this.isReady()) {
        throw new Error('Pustaka pdf-lib atau forge belum siap.');
      }
      const PDFLib = global.PDFLib;
      const { PDFDocument, PDFName, PDFNumber, PDFHexString, PDFString, StandardFonts, rgb } = PDFLib;

      const inputBytes = (pdfBytes instanceof Uint8Array) ? pdfBytes : new Uint8Array(pdfBytes);

      // Pengaman wajib: jangan ubah/timpa PDF yang sudah membawa tanda tangan digital (mis. TTE BSrE)
      if (global.SkDocParser && typeof global.SkDocParser.detectEmbeddedPdfSignature === 'function') {
        const sigCheck = global.SkDocParser.detectEmbeddedPdfSignature(inputBytes);
        if (sigCheck && sigCheck.isExternalOrSigned) {
          return {
            bytes: inputBytes,
            flattened: false,
            signed: false,
            skippedExistingSig: true,
            numPages: 0
          };
        }
      }

      const wantFlatten = options.flatten !== false;
      const wantSeal = options.seal !== false;

      let pdfDoc = null;
      let didFlatten = false;
      let numPages = 0;

      if (wantFlatten) {
        if (typeof global.pdfjsLib === 'undefined' && typeof global.ensureVendorLibs === 'function') {
          await global.ensureVendorLibs(['pdfjs']);
        }
        if (typeof global.pdfjsLib === 'undefined' || typeof document === 'undefined') {
          throw new Error('Pembaca PDF (pdf.js) atau Canvas browser belum tersedia untuk proses Flatten.');
        }
        if (global.pdfjsLib.GlobalWorkerOptions && !global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
          global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
        }

        const loadingTask = global.pdfjsLib.getDocument({ data: inputBytes.slice(0), isEvalSupported: false });
        const srcPdf = await loadingTask.promise;
        numPages = srcPdf.numPages || 0;

        // Skala dan kompresi JPEG adaptif agar multi-halaman tetap tajam dan hemat ukuran (< 10 MB)
        const renderScale = numPages <= 6 ? 2.0 : (numPages <= 15 ? 1.65 : 1.4);
        const jpegQuality = numPages <= 6 ? 0.88 : (numPages <= 15 ? 0.80 : 0.72);

        pdfDoc = await PDFDocument.create();
        for (let p = 1; p <= numPages; p++) {
          const srcPage = await srcPdf.getPage(p);
          const origVp = srcPage.getViewport({ scale: 1 });
          const hiResVp = srcPage.getViewport({ scale: renderScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(hiResVp.width));
          canvas.height = Math.max(1, Math.round(hiResVp.height));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await srcPage.render({ canvasContext: ctx, viewport: hiResVp }).promise;
          const jpgDataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
          const jpgBytes = this.dataUrlToUint8Array(jpgDataUrl);
          const jpgImage = await pdfDoc.embedJpg(jpgBytes);

          const outPage = pdfDoc.addPage([origVp.width, origVp.height]);
          outPage.drawImage(jpgImage, {
            x: 0,
            y: 0,
            width: origVp.width,
            height: origVp.height
          });
        }
        didFlatten = true;
      } else {
        pdfDoc = await PDFDocument.load(inputBytes);
        numPages = pdfDoc.getPageCount();
      }

      const pages = pdfDoc.getPages();
      if (pages.length === 0) {
        throw new Error('Dokumen PDF tidak memiliki halaman yang valid.');
      }
      const lastPage = pages[pages.length - 1];


      if (!wantSeal) {
        const plainBytes = await pdfDoc.save({ useObjectStreams: false });
        return {
          bytes: plainBytes,
          flattened: didFlatten,
          signed: false,
          skippedExistingSig: false,
          numPages
        };
      }

      // Suntikkan kamus AcroForm + Widget Signature1 untuk segel PKCS#7 Detached
      const signerUser = options.signerUser || {
        nama: 'Arsip Digital TRANSKEP PA Indramayu',
        nip: '-',
        jabatan: 'Administrator Sistem Kepegawaian'
      };
      const certObj = this.generateCertificate(signerUser);

      const byteRangeArray = pdfDoc.context.obj([
        PDFNumber.of(0),
        PDFNumber.of(1000000000),
        PDFNumber.of(1000000000),
        PDFNumber.of(1000000000)
      ]);
      const dummyContents = PDFHexString.of('0'.repeat(this.SIGNATURE_SLOT_SIZE));
      const cleanJudul = String(options.judulSk || 'Surat Keputusan PA Indramayu').replace(/[^\x20-\x7E]/g, ' ').slice(0, 80);

      const sigDict = pdfDoc.context.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'adbe.pkcs7.detached',
        ByteRange: byteRangeArray,
        Contents: dummyContents,
        Reason: PDFString.of(`Segel Integritas Arsip SK TRANSKEP: ${cleanJudul}`),
        M: PDFString.of(`D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}+07'00'`),
        Name: PDFString.of(String(signerUser.nama || 'TRANSKEP PA Indramayu').replace(/[^\x20-\x7E]/g, ' ')),
        Location: PDFString.of('Indramayu')
      });
      const sigDictRef = pdfDoc.context.register(sigDict);

      const widgetDict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        Rect: [0, 0, 0, 0],
        V: sigDictRef,
        T: PDFString.of('TranskepSeal1'),
        F: 132,
        P: lastPage.ref
      });
      const widgetRef = pdfDoc.context.register(widgetDict);

      // Pertahankan annot yang mungkin sudah ada pada halaman apabila tidak di-flatten
      const existingAnnots = lastPage.node.lookup(PDFName.of('Annots'));
      if (existingAnnots && typeof existingAnnots.asArray === 'function') {
        existingAnnots.push(widgetRef);
      } else {
        lastPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([widgetRef]));
      }

      const acroFormDict = pdfDoc.context.obj({
        Fields: [widgetRef],
        SigFlags: 3
      });
      pdfDoc.catalog.set(PDFName.of('AcroForm'), acroFormDict);

      const rawDocBytes = await pdfDoc.save({ useObjectStreams: false });
      const signedBytes = this.signPdfBytes(rawDocBytes, certObj, {
        reason: `Segel Integritas Arsip SK TRANSKEP: ${cleanJudul}`,
        location: 'Indramayu',
        signerName: String(signerUser.nama || 'TRANSKEP PA Indramayu').replace(/[^\x20-\x7E]/g, ' ')
      });

      return {
        bytes: signedBytes,
        flattened: didFlatten,
        signed: true,
        skippedExistingSig: false,
        numPages
      };
    }
  };

  global.TranskepPdfSigner = TranskepPdfSigner;
  global.downloadSignedCutiPdf = function(id) {
    TranskepPdfSigner.downloadSignedCutiPdf(id);
  };

})(typeof window !== 'undefined' ? window : this);
