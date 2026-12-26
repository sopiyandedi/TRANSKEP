// ==========================================
// FILE: cetak_cuti.js
// MODUL CETAK MANDIRI (Clean Architecture)
// ==========================================

// --- Source: permohonan/js_cetak_cuti.html ---
// =========================================================================
  // LOGIKA CLIENT-SIDE: CETAK FORMULIR CUTI (SAFE IFRAME PRINT MODE)
  // =========================================================================

  function formatJabatanSingkat(jab) {
      if (!jab) return "-";
      let j = jab.toUpperCase();
      if (j.includes("KEPALA SUB BAGIAN PERENCANAAN, TI DAN PELAPORAN")) return "Kasubbag PTIP";
      if (j.includes("KEPALA SUB BAGIAN UMUM DAN KEUANGAN")) return "Kasubbag Umum dan Keuangan";
      if (j.includes("KEPALA SUB BAGIAN KEPEGAWAIAN, ORTALA") || j.includes("KEPALA SUB BAGIAN KEPEGAWAIAN DAN ORTALA")) return "Kasubbag Kepegawaian & ORTALA";
      return jab;
  }

  function formatDateIndoCetak(dateStr) {
      if (!dateStr) return "-";
      const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
      
      // Jika formatnya YYYY-MM-DD (contoh: dari kalender mulai/selesai cuti)
      let parts = dateStr.split('-');
      if (parts.length === 3) {
          return parseInt(parts[2], 10) + " " + months[parseInt(parts[1], 10) - 1] + " " + parts[0];
      }
      
      // Jika formatnya DD/MM/YYYY (contoh: dari database tgl_pengajuan)
      parts = dateStr.split('/');
      if (parts.length === 3) {
          return parseInt(parts[0], 10) + " " + months[parseInt(parts[1], 10) - 1] + " " + parts[2];
      }
      
      return dateStr;
  }

  // TRANSKEP: Ukuran slot tanda tangan wajib identik baik sebelum maupun sesudah disetujui/barcode
  function buildCutiTtdSlotHtml(imgSrc, altText, options) {
      const safeSrc = String(imgSrc || '').replace(/'/g, '&#39;');
      const safeAlt = String(altText || 'TTD').replace(/'/g, '&#39;');
      const opts = options || {};
      if (opts.isWetSignature && safeSrc) {
          const rawScale = Number(opts.scale_pct);
          const scalePct = isNaN(rawScale) ? 100 : Math.max(50, Math.min(200, Math.round(rawScale)));
          const rawOffset = Number(opts.offset_y_px);
          const offsetY = (opts.offset_y_px === undefined || opts.offset_y_px === null || opts.offset_y_px === '' || isNaN(rawOffset))
              ? -8
              : Math.max(-30, Math.min(30, Math.round(rawOffset)));
          const imgH = Math.round(76 * scalePct / 100);
          const maxW = Math.round(185 * Math.max(1, scalePct / 100));
          let stempelImgHtml = '';
          if (opts.stempel && opts.stempel.dataUri) {
              const safeStempelSrc = String(opts.stempel.dataUri || '').replace(/'/g, '&#39;');
              const rawSScale = Number(opts.stempel.scale_pct);
              const sScale = isNaN(rawSScale) ? 100 : Math.max(60, Math.min(160, Math.round(rawSScale)));
              const rawSX = Number(opts.stempel.offset_x_px);
              const sOffsetX = (opts.stempel.offset_x_px !== undefined && opts.stempel.offset_x_px !== null && opts.stempel.offset_x_px !== '' && !isNaN(rawSX))
                  ? Math.max(-110, Math.min(20, Math.round(rawSX)))
                  : -58;
              const rawSY = Number(opts.stempel.offset_y_px);
              const sOffsetY = (opts.stempel.offset_y_px !== undefined && opts.stempel.offset_y_px !== null && opts.stempel.offset_y_px !== '' && !isNaN(rawSY))
                  ? Math.max(-40, Math.min(30, Math.round(rawSY)))
                  : -18;
              const rawSOp = Number(opts.stempel.opacity_pct);
              const sOpacity = (isNaN(rawSOp) ? 85 : Math.max(50, Math.min(100, Math.round(rawSOp)))) / 100;
              const stempelH = Math.round(108 * sScale / 100);
              stempelImgHtml = "<img class='cuti-stempel-img' src='" + safeStempelSrc + "' alt='Stempel Dinas' style='position: absolute; left: " + sOffsetX + "px; bottom: " + sOffsetY + "px; height: " + stempelH + "px; width: auto; max-width: none; max-height: none; opacity: " + sOpacity.toFixed(2) + "; mix-blend-mode: multiply; pointer-events: none; z-index: 3;' />";
          }
          return "<div class='cuti-ttd-slot cuti-ttd-slot-wet' style='width: 100%; min-width: 64px; height: 64px; margin: 2px 0 4px 0; position: relative; overflow: visible; box-sizing: border-box; flex-shrink: 0;'>" +
                 "<img class='cuti-ttd-wet-img' src='" + safeSrc + "' alt='" + safeAlt + "' style='position: absolute; left: 0; bottom: " + offsetY + "px; height: " + imgH + "px; width: auto; max-width: " + maxW + "px; object-fit: contain; object-position: left bottom; pointer-events: none; z-index: 2;' />" +
                 stempelImgHtml +
                 "</div>";
      }
      if (safeSrc) {
          return "<div class='cuti-ttd-slot' style='width: 64px; height: 64px; margin: 2px 0 4px 0; display: flex; align-items: center; justify-content: flex-start; box-sizing: border-box; flex-shrink: 0;'>" +
                 "<img src='" + safeSrc + "' width='64' height='64' alt='" + safeAlt + "' style='display: block; width: 64px; height: 64px; object-fit: contain;' />" +
                 "</div>";
      }
      return "<div class='cuti-ttd-slot cuti-ttd-slot-empty' style='width: 64px; height: 64px; margin: 2px 0 4px 0; display: block; box-sizing: border-box; flex-shrink: 0;'></div>";
  }
  if (typeof window !== 'undefined') window.buildCutiTtdSlotHtml = buildCutiTtdSlotHtml;

  function fetchAuthorizedCutiSignatures(cutiId) {
      return new Promise(function(resolve) {
          if (!cutiId || typeof google === 'undefined' || !google.script || !google.script.run) {
              return resolve({});
          }
          const token = (typeof localStorage !== 'undefined' && (localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token'))) || '';
          const callerNip = (typeof state !== 'undefined' && state.user && state.user.nip)
              || (typeof localStorage !== 'undefined' && (localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip')))
              || '';
          if (!callerNip || !token) return resolve({});
          let settled = false;
          const timer = setTimeout(function() {
              if (!settled) {
                  settled = true;
                  resolve({});
              }
          }, 20000);
          try {
              google.script.run
                  .withSuccessHandler(function(res) {
                      if (settled) return;
                      settled = true;
                      clearTimeout(timer);
                      resolve((res && res.status === 'success' && res.signatures) ? res.signatures : {});
                  })
                  .withFailureHandler(function() {
                      if (settled) return;
                      settled = true;
                      clearTimeout(timer);
                      resolve({});
                  })
                  .getCutiAuthorizedSignatures(cutiId, callerNip, token);
          } catch (eRpc) {
              if (!settled) {
                  settled = true;
                  clearTimeout(timer);
                  resolve({});
              }
          }
      });
  }
  if (typeof window !== 'undefined') window.fetchAuthorizedCutiSignatures = fetchAuthorizedCutiSignatures;

  async function printCutiForm(id) {
      // =========================================================================
      // PENGATURAN CETAK (UBAH DI SINI)
      // =========================================================================
      const JARAK_TANDA_TANGAN = "40px"; // <-- UBAH ANGKA INI UNTUK MENGATUR SPASI TANDA TANGAN
      // =========================================================================

      const log = state.cutiLogs.find(function(l) { return String(l.id) === String(id); });
      if (!log) {
          showNotify("Error Cetak", "Data transaksi cuti tidak ditemukan.", "error");
          return;
      }

      const pns = state.usersList.find(function(u) { return String(u.nip) === String(log.nip); }) || { nama: '-', nip: '-', jabatan: '-', no_hp: '-' };
      const atasan = state.usersList.find(function(u) { return String(u.nip) === String(log.atasan_nip); }) || { nama: '-', nip: '-', jabatan: '-' };
      const pejabat = state.usersList.find(function(u) { return String(u.nip) === String(log.pejabat_nip); }) || { nama: '-', nip: '-', jabatan: '-' };

      const templateContainer = document.getElementById('template-cetak-container');
      if (!templateContainer) {
          showNotify("Error Template", "Template cetak belum di-load ke dalam sistem.", "error");
          return;
      }

      showLoading("Menyiapkan dokumen cetak & TTE...");

      let htmlContent = templateContainer.innerHTML;

      let cTahunan = "", cBesar = "", cSakit = "", cMelahirkan = "", cPenting = "", cCltn = "";
      if (log.jenis === 'Tahunan') cTahunan = "✓";
      else if (log.jenis === 'Besar') cBesar = "✓";
      else if (log.jenis === 'Sakit') cSakit = "✓";
      else if (log.jenis === 'Melahirkan') cMelahirkan = "✓";
      else if (log.jenis === 'Alasan Penting' || log.jenis === 'Penting') cPenting = "✓";
      else if (log.jenis === 'CLTN') cCltn = "✓";

      let cAtasanSetuju = "", cAtasanUbah = "", cAtasanTangguh = "", cAtasanTolak = "";
      if (log.status_atasan === 'Disetujui') cAtasanSetuju = "✓";
      else if (log.status_atasan === 'Perubahan') cAtasanUbah = "✓";
      else if (log.status_atasan === 'Ditolak') cAtasanTolak = "✓";
      else if (log.status === 'DIBATALKAN') cAtasanTangguh = "✓"; 

      let cPejabatSetuju = "", cPejabatUbah = "", cPejabatTangguh = "", cPejabatTolak = "";
      if (log.status_pejabat === 'Disetujui') cPejabatSetuju = "✓";
      else if (log.status_pejabat === 'Perubahan') cPejabatUbah = "✓";
      else if (log.status_pejabat === 'Ditolak') cPejabatTolak = "✓";
      else if (log.status === 'DIBATALKAN') cPejabatTangguh = "✓";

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

      let sisaAw24, sisaAw25, sisaAw26, sisaAk24, sisaAk25, sisaAk26;
      if (Array.isArray(hist.snap_awal) && hist.snap_awal.length === 3 && Array.isArray(hist.snap_akhir) && hist.snap_akhir.length === 3) {
          sisaAw24 = Number(hist.snap_awal[0] || 0);
          sisaAw25 = Number(hist.snap_awal[1] || 0);
          sisaAw26 = Number(hist.snap_awal[2] || 0);
          sisaAk24 = isRefunded ? sisaAw24 : Number(hist.snap_akhir[0] || 0);
          sisaAk25 = isRefunded ? sisaAw25 : Number(hist.snap_akhir[1] || 0);
          sisaAk26 = isRefunded ? sisaAw26 : Number(hist.snap_akhir[2] || 0);
      } else {
          sisaAw24 = Number(pns.s_tahunan_2024 || 0) + hY24 + hHangusN2;
          sisaAw25 = Number(pns.s_tahunan_2025 || 0) + hY25;
          sisaAw26 = Number(pns.s_tahunan_2026 || 0) + hY26 + hHangusBesar;
          sisaAk24 = Math.max(0, sisaAw24 - hY24 - hHangusN2);
          sisaAk25 = Math.max(0, sisaAw25 - hY25);
          sisaAk26 = Math.max(0, sisaAw26 - hY26 - hHangusBesar);
      }

      // TRANSKEP: Generator Barcode Mandiri Berlogo Pengadilan Agama (TTE In-House)
      const baseUrl = window.location.origin + window.location.pathname;
      const verifyUrlPegawai = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=pemohon&nip=' + encodeURIComponent(pns.nip);
      const verifyUrlAtasan = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=atasan&nip=' + encodeURIComponent(atasan.nip);
      const verifyUrlPejabat = baseUrl + '?action=verifyCuti&id=' + encodeURIComponent(log.id) + '&type=pejabat&nip=' + encodeURIComponent(pejabat.nip);

      let qrPegawai = "";
      let qrAtasan = "";
      let qrPejabat = "";
      let qrParaf = "";

      try {
          if (window.generateQRCodeWithLogo) {
              qrPegawai = await window.generateQRCodeWithLogo(verifyUrlPegawai, { size: 300, logoSrc: 'img/Logo_PA_Imy.png' });
              if (log.status_atasan === 'Disetujui') {
                  qrAtasan = await window.generateQRCodeWithLogo(verifyUrlAtasan, { size: 300, logoSrc: 'img/Logo_PA_Imy.png' });
              }
              if (log.status_pejabat === 'Disetujui') {
                  qrPejabat = await window.generateQRCodeWithLogo(verifyUrlPejabat, { size: 300, logoSrc: 'img/Logo_PA_Imy.png' });
              }
          }
          if (window.generateQRCodeDataURL) {
              qrParaf = window.generateQRCodeDataURL("Sudah diparaf oleh Petugas Cuti PA Indramayu", { size: 100 });
          }
      } catch (errEngine) {
          console.warn("⚠️ [Cetak Cuti] Gagal merender QR Mandiri:", errEngine);
      }

      if (!qrPegawai) qrPegawai = "img/Logo_PA_Imy.png";
      if (!qrParaf) qrParaf = "img/Logo_PA_Imy.png";

      let atasanJabatanStr = formatJabatanSingkat(atasan.jabatan);
      let pejabatJabatanStr = formatJabatanSingkat(pejabat.jabatan);

      // Ambil TTD Basah Scan Terotorisasi dari Brankas Privat Drive (Paraf Petugas tetap QR)
      const authSigs = await fetchAuthorizedCutiSignatures(log.id);
      const wetPemohon = authSigs && authSigs.pemohon && authSigs.pemohon.dataUri ? authSigs.pemohon : null;
      const wetAtasan = authSigs && authSigs.atasan && authSigs.atasan.dataUri ? authSigs.atasan : null;
      const wetPejabat = authSigs && authSigs.pejabat && authSigs.pejabat.dataUri ? authSigs.pejabat : null;
      const wetStempel = (wetPejabat && authSigs && authSigs.stempel && authSigs.stempel.dataUri) ? authSigs.stempel : null;

      let viewPemohonSig = wetPemohon
          ? buildCutiTtdSlotHtml(wetPemohon.dataUri, 'TTD Pemohon', { isWetSignature: true, scale_pct: wetPemohon.scale_pct, offset_y_px: wetPemohon.offset_y_px })
          : buildCutiTtdSlotHtml(qrPegawai, 'TTE Pegawai');

      let viewQrAtasan = (log.status_atasan === 'Disetujui')
          ? (wetAtasan
              ? buildCutiTtdSlotHtml(wetAtasan.dataUri, 'TTD Atasan', { isWetSignature: true, scale_pct: wetAtasan.scale_pct, offset_y_px: wetAtasan.offset_y_px })
              : buildCutiTtdSlotHtml(qrAtasan, 'QR Atasan'))
          : buildCutiTtdSlotHtml('', 'QR Atasan');

      let viewQrPejabat = (log.status_pejabat === 'Disetujui')
          ? (wetPejabat
              ? buildCutiTtdSlotHtml(wetPejabat.dataUri, 'TTD Pejabat', { isWetSignature: true, scale_pct: wetPejabat.scale_pct, offset_y_px: wetPejabat.offset_y_px, stempel: wetStempel })
              : buildCutiTtdSlotHtml(qrPejabat, 'QR Pejabat'))
          : buildCutiTtdSlotHtml('', 'QR Pejabat');

      let atasanSig = "<div style='width: 100%; display: flex; justify-content: flex-end;'>" +
                            "<div style='width: 38%; display: flex; flex-direction: column; align-items: flex-start; text-align: left; min-width: 180px;'>" +
                              
                              "<div style='font-size: 10pt !important; font-family: \"Times New Roman\", Times, serif; font-weight: bold; margin-bottom: 2px;'>" + 
                                ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(atasanJabatanStr) : String(atasanJabatanStr || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) + 
                              "</div>" +
                              
                              viewQrAtasan +
                              "<div style='font-size: 10pt !important; line-height: 1.2; font-family: \"Times New Roman\", Times, serif; margin-top: 2px; position: relative; z-index: 1;'>" +
                                "<span style='text-decoration: underline; font-weight: bold;'>" + ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(atasan.nama) : String(atasan.nama || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) + "</span><br>" +
                                "NIP. " + ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(atasan.nip) : String(atasan.nip || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) +
                              "</div>" +

                            "</div>" +
                          "</div>";

      let pejabatSig = "<div style='width: 100%; display: flex; justify-content: flex-end;'>" +
                             "<div style='width: 38%; display: flex; flex-direction: column; align-items: flex-start; text-align: left; min-width: 180px;'>" +
                               
                               "<div style='font-size: 10pt !important; font-family: \"Times New Roman\", Times, serif; font-weight: bold; margin-bottom: 2px;'>" + 
                                 ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(pejabatJabatanStr) : String(pejabatJabatanStr || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) + 
                               "</div>" +
                               
                               viewQrPejabat +
                               "<div style='font-size: 10pt !important; line-height: 1.2; font-family: \"Times New Roman\", Times, serif; margin-top: 2px; position: relative; z-index: 1;'>" +
                                 "<span style='text-decoration: underline; font-weight: bold;'>" + ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(pejabat.nama) : String(pejabat.nama || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) + "</span><br>" +
                                 "NIP. " + ((typeof window !== 'undefined' && typeof window.escHtml === 'function') ? window.escHtml(pejabat.nip) : String(pejabat.nip || '').replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); })) +
                               "</div>" +

                             "</div>" +
                           "</div>";

      let showAlasan = log.alasan;
      if (log.alasan.includes("[USULAN PEMBATALAN]:")) {
          let parts = log.alasan.split("[USULAN PEMBATALAN]:");
          showAlasan = parts[0].trim() + " [USULAN PEMBATALAN]: " + parts[1].trim();
      }

      const romawiBulan = (log.tgl_pengajuan && log.tgl_pengajuan.split('/')[1] ? ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"][parseInt(log.tgl_pengajuan.split('/')[1], 10)-1] : "-");
      const tahunPengajuan = (log.tgl_pengajuan ? log.tgl_pengajuan.split('/')[2] : "-");
      const defaultNomorBlanko = "&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/KPA.W10-A2/KP5.3/" + romawiBulan + "/" + tahunPengajuan;
      const rawNomor = String(log.nomor_surat || '').trim();
      const isValidNomor = rawNomor !== '' && !rawNomor.includes('NOMOR_MYSIMS_TERCATAT') && !rawNomor.includes('undefined');
      const nomorSuratCetak = isValidNomor ? rawNomor : defaultNomorBlanko;

      const _escCuti = (v) => (typeof window !== 'undefined' && typeof window.escHtml === 'function')
        ? window.escHtml(v)
        : String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const replacements = {
          "{{formatPengajuanLengkap}}": _escCuti(formatDateIndoCetak(log.tgl_pengajuan)),
          "{{nomorSuratCetak}}": isValidNomor ? _escCuti(rawNomor) : defaultNomorBlanko,
          "{{romawiCetak}}": _escCuti(romawiBulan),
          "{{tahunCetak}}": _escCuti(tahunPengajuan),
          
          "{{pns_nama}}": _escCuti(pns.nama),
          "{{pns_nip}}": _escCuti(pns.nip),
          "{{pns_jabatan}}": _escCuti(formatJabatanSingkat(pns.jabatan)),
          "{{pns_no_hp}}": _escCuti(pns.no_hp),
          
          "{{chk_tahunan}}": cTahunan, "{{chk_besar}}": cBesar, "{{chk_sakit}}": cSakit, 
          "{{chk_melahirkan}}": cMelahirkan, "{{chk_penting}}": cPenting, "{{chk_cltn}}": cCltn,
          
          "{{log_alasan}}": _escCuti(showAlasan),
          "{{log_sisa_cuti}}": _escCuti(log.sisa_cuti || 0),
          "{{log_tgl_mulai}}": _escCuti(formatDateIndoCetak(log.tgl_mulai)),
          "{{log_tgl_selesai}}": _escCuti(formatDateIndoCetak(log.tgl_selesai)),
          "{{log_alamat}}": _escCuti(log.alamat || '-'),
          
          "{{yearN2}}": (leaveYear - 2),
          "{{yearN1}}": (leaveYear - 1),
          "{{yearN}}": leaveYear,
          "{{before24}}": _escCuti(sisaAw24), "{{after24}}": _escCuti(sisaAk24),
          "{{before25}}": _escCuti(sisaAw25), "{{after25}}": _escCuti(sisaAk25),
          "{{before26}}": _escCuti(sisaAw26), "{{after26}}": _escCuti(sisaAk26),
          
          "{{cuti_besar}}": _escCuti(pns.s_besar || 0), "{{cuti_sakit}}": _escCuti(pns.s_sakit || 0),
          "{{cuti_melahirkan}}": _escCuti(pns.s_melahirkan || 0), "{{cuti_penting}}": _escCuti(pns.s_penting || 0),
          "{{cuti_cltn}}": _escCuti(pns.s_cltn || 0),
          
          "{{qrPegawaiImg}}": viewPemohonSig,
          "{{qrParafImg}}": "<img src='" + _escCuti(qrParaf) + "' width='45' height='45' alt='Paraf' style='margin: 0 auto; display: block;' />",
          "{{qrPegawaiUrl}}": _escCuti(qrPegawai),
          "{{qrParafUrl}}": _escCuti(qrParaf),
          "{{atasanSignatureContent}}": atasanSig,
          "{{pejabatSignatureContent}}": pejabatSig,
          
          "{{jarak_ttd}}": JARAK_TANDA_TANGAN,
          
          "{{chk_atasan_setuju}}": cAtasanSetuju, "{{chk_atasan_ubah}}": cAtasanUbah, "{{chk_atasan_tangguh}}": cAtasanTangguh, "{{chk_atasan_tolak}}": cAtasanTolak,
          "{{chk_pejabat_setuju}}": cPejabatSetuju, "{{chk_pejabat_ubah}}": cPejabatUbah, "{{chk_pejabat_tangguh}}": cPejabatTangguh, "{{chk_pejabat_tolak}}": cPejabatTolak
      };

      for (let key in replacements) {
          htmlContent = htmlContent.split(key).join(replacements[key]);
      }

      let finalHTML = "<!DOCTYPE html><html lang='id'><head><meta charset='UTF-8'><title>Cetak Cuti - " + _escCuti(pns.nama) + "</title>";
      finalHTML += "</head><body>";
      finalHTML += htmlContent;
      finalHTML += "</body></html>";

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(finalHTML);
      doc.close();

      setTimeout(function() {
          hideLoading();
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          
          setTimeout(function() {
              if (document.body.contains(iframe)) {
                  document.body.removeChild(iframe);
              }
          }, 3000);
      }, 1500);
  }

  window.printCutiForm = printCutiForm;
  window.downloadSignedCutiPdf = function(id) {
      if (window.TranskepPdfSigner) {
          window.TranskepPdfSigner.downloadSignedCutiPdf(id);
      } else {
          console.error("TranskepPdfSigner belum siap.");
      }
  };

