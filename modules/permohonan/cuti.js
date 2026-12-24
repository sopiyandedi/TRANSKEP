// ==========================================
// FILE: cuti.js (Modul Cuti Pegawai)
// ==========================================

// ==========================================
// FILE: permohonan.js (TRANSKEP Modular)
// ENGINE: TRANSKEP Core v1.0.0
// ==========================================

// --- Source: permohonan/js_permohonan_view.html ---
// =========================================================================
  // LOGIKA CLIENT-SIDE: RENDER VIEW & TABEL PERMOHONAN (MIGRATED TO VUE)
  // =========================================================================

  // 1. FUNGSI VANILLA EKSISTING (DIBIARKAN AGAR NAVIGASI AMAN - TAHAP 2 NANTI)
  function switchCutiTab(tabId) {
      document.querySelectorAll('.cuti-tab-content').forEach(function(el) {
          el.classList.add('hidden');
          el.classList.remove('block'); 
          el.style.opacity = '0';
          el.style.transition = 'none';
      });
      
      const targetContent = document.getElementById('tab-' + tabId);
      if (targetContent) {
          targetContent.classList.remove('hidden');
          targetContent.classList.add('block');
          
          setTimeout(() => {
              targetContent.style.transition = 'opacity 0.4s ease-in-out';
              targetContent.style.opacity = '1';
          }, 20);
      }

      const tabs = ['riwayat', 'verifikasi', 'rekapitulasi'];
      tabs.forEach(function(id) {
          const btn = document.getElementById('btn-tab-' + id);
          if (!btn) return;
          
          if (id === tabId) {
              btn.classList.add('bg-indigo-600', 'text-white', 'shadow-lg', 'shadow-indigo-600/20');
              btn.classList.remove('text-slate-400', 'hover:text-slate-200', 'hover:bg-slate-800');
          } else {
              btn.classList.remove('bg-indigo-600', 'text-white', 'shadow-lg', 'shadow-indigo-600/20');
              btn.classList.add('text-slate-400', 'hover:text-slate-200', 'hover:bg-slate-800');
          }
      });
      
      if (tabId === 'verifikasi' && typeof renderPersetujuanView === 'function') renderPersetujuanView();
      if (tabId === 'rekapitulasi' && typeof renderRekapitulasiView === 'function') renderRekapitulasiView();
  }

  function updateBadgePermohonan() {
      if (!state || !state.user) return;
      const myRole = state.user.role;
      const myNip = String(state.user.nip);
      const isAdmin = (myRole === 'Admin' || myRole === 'Operator');

      let pendingCount = 0;
      let countAtasan = 0;
      let countPejabat = 0;

      if (state.cutiLogs) {
          state.cutiLogs.forEach(function(log) {
              const isPendingBatal = (log.status === 'Menunggu Pembatalan');
              if (log.status !== 'Menunggu' && !isPendingBatal) return;
              
              if (isAdmin) {
                  pendingCount++;
                  if (log.status_atasan === 'Menunggu') countAtasan++;
                  if (log.status_pejabat === 'Menunggu' && log.status_atasan === 'Disetujui') countPejabat++;
                  if (isPendingBatal) countPejabat++; 
              } else {
                  if (isPendingBatal && String(log.pejabat_nip) === myNip) pendingCount++;
                  else if (!isPendingBatal && String(log.atasan_nip) === myNip && log.status_atasan === 'Menunggu') pendingCount++;
                  else if (!isPendingBatal && String(log.pejabat_nip) === myNip && log.status_pejabat === 'Menunggu' && log.status_atasan === 'Disetujui') pendingCount++;
              }
          });
      }

      if (state.ikLogs) {
          state.ikLogs.forEach(function(log) {
              if (log.status !== 'Menunggu') return;
              if (isAdmin) { pendingCount++; countAtasan++; }
              else if (String(log.atasan_nip) === myNip) pendingCount++;
          });
      }

      if (state.ipLogs) {
          state.ipLogs.forEach(function(log) {
              if (log.status !== 'Menunggu') return;
              if (isAdmin) { pendingCount++; countAtasan++; }
              else if (String(log.atasan_nip) === myNip) pendingCount++;
          });
      }

      if (state.wfhLogs) {
          state.wfhLogs.forEach(function(log) {
              if (log.status_rencana === 'Menunggu' || log.status_laporan === 'Menunggu') {
                  if (isAdmin) { pendingCount++; countAtasan++; }
                  else if (String(log.atasan_nip) === myNip) pendingCount++;
              }
          });
      }

      const badgeVerifikasi = document.getElementById('badge-verifikasi');
      if (badgeVerifikasi) {
          if (pendingCount > 0) {
              badgeVerifikasi.innerText = pendingCount;
              badgeVerifikasi.classList.remove('hidden');
          } else {
              badgeVerifikasi.classList.add('hidden');
          }
      }

      const badgePermohonanMob = document.getElementById('badge-permohonan-mob');
      if (badgePermohonanMob) {
          if (pendingCount > 0) {
              badgePermohonanMob.innerText = pendingCount > 99 ? '99+' : pendingCount;
              badgePermohonanMob.classList.remove('hidden');
          } else {
              badgePermohonanMob.classList.add('hidden');
          }
      }

      if (isAdmin) {
          const btnAtasan = document.getElementById('btnBypassAtasan');
          const btnPejabat = document.getElementById('btnBypassPejabat');
          if (btnAtasan) btnAtasan.innerText = `Atasan Langsung (${countAtasan})`;
          if (btnPejabat) btnPejabat.innerText = `Pejabat Berwenang (${countPejabat})`;
      }

      const navPermohonan = document.getElementById('nav-permohonan');
      if (navPermohonan) {
          let badgeSidebar = document.getElementById('badge-permohonan-nav');
          if (!badgeSidebar) {
              navPermohonan.classList.add('relative');
              badgeSidebar = document.createElement('span');
              badgeSidebar.id = 'badge-permohonan-nav';
              badgeSidebar.className = 'absolute top-2 left-[28px] z-10 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] text-white font-bold shadow-[0_0_10px_rgba(244,63,94,0.8)] border-[1.5px] border-slate-900 animate-pulse hidden pointer-events-none';
              navPermohonan.appendChild(badgeSidebar);
          }
          if (pendingCount > 0) {
              badgeSidebar.innerText = pendingCount > 99 ? '99+' : pendingCount;
              badgeSidebar.classList.remove('hidden');
          } else {
              badgeSidebar.classList.add('hidden');
          }
      }
  }

  // =========================================================================
  // MESIN KALENDER SKB 3 MENTERI (2026 & 2027) & SIMULATOR SALDO SE SEKMA 13/2019
  // =========================================================================
  window.TRANSKEP_HOLIDAYS_MAP = {
      // --- HARI LIBUR NASIONAL & CUTI BERSAMA TAHUN 2026 ---
      '2026-01-01': 'Tahun Baru 2026 Masehi',
      '2026-01-16': 'Isra Mikraj Nabi Muhammad S.A.W.',
      '2026-02-16': 'Cuti Bersama Tahun Baru Imlek 2577 Kongzili',
      '2026-02-17': 'Tahun Baru Imlek 2577 Kongzili',
      '2026-03-18': 'Cuti Bersama Hari Suci Nyepi',
      '2026-03-19': 'Hari Suci Nyepi (Tahun Baru Saka 1948)',
      '2026-03-20': 'Cuti Bersama Idul Fitri 1447 H',
      '2026-03-21': 'Idul Fitri 1447 Hijriah',
      '2026-03-22': 'Idul Fitri 1447 Hijriah',
      '2026-03-23': 'Cuti Bersama Idul Fitri 1447 H',
      '2026-03-24': 'Cuti Bersama Idul Fitri 1447 H',
      '2026-04-03': 'Wafat Yesus Kristus',
      '2026-04-05': 'Kebangkitan Yesus Kristus (Paskah)',
      '2026-05-01': 'Hari Buruh Internasional',
      '2026-05-14': 'Kenaikan Yesus Kristus',
      '2026-05-15': 'Cuti Bersama Kenaikan Yesus Kristus',
      '2026-05-27': 'Idul Adha 1447 Hijriah',
      '2026-05-28': 'Cuti Bersama Idul Adha 1447 H',
      '2026-05-31': 'Hari Raya Waisak 2570 BE',
      '2026-06-01': 'Hari Lahir Pancasila',
      '2026-06-16': 'Tahun Baru Islam 1448 Hijriah',
      '2026-08-17': 'Proklamasi Kemerdekaan RI',
      '2026-08-25': 'Maulid Nabi Muhammad S.A.W.',
      '2026-12-24': 'Cuti Bersama Kelahiran Yesus Kristus',
      '2026-12-25': 'Kelahiran Yesus Kristus',

      // --- HARI LIBUR NASIONAL & CUTI BERSAMA TAHUN 2027 (SKB Nomor 1205/3/2 Tahun 2026) ---
      '2027-01-01': 'Tahun Baru 2027 Masehi',
      '2027-01-05': 'Isra Mikraj Nabi Muhammad S.A.W. 1448 H',
      '2027-02-05': 'Cuti Bersama Tahun Baru Imlek 2578 Kongzili',
      '2027-02-06': 'Tahun Baru Imlek 2578 Kongzili',
      '2027-03-08': 'Hari Suci Nyepi (Tahun Baru Saka 1949)',
      '2027-03-09': 'Cuti Bersama Idul Fitri 1448 H',
      '2027-03-10': 'Idul Fitri 1448 Hijriah',
      '2027-03-11': 'Idul Fitri 1448 Hijriah',
      '2027-03-12': 'Cuti Bersama Idul Fitri 1448 H',
      '2027-03-15': 'Cuti Bersama Idul Fitri 1448 H',
      '2027-03-25': 'Cuti Bersama Wafat Yesus Kristus',
      '2027-03-26': 'Wafat Yesus Kristus',
      '2027-03-28': 'Kebangkitan Yesus Kristus (Paskah)',
      '2027-05-01': 'Hari Buruh Internasional',
      '2027-05-06': 'Kenaikan Yesus Kristus',
      '2027-05-17': 'Idul Adha 1448 Hijriah',
      '2027-05-18': 'Cuti Bersama Idul Adha 1448 H',
      '2027-05-19': 'Cuti Bersama Hari Raya Waisak 2571 BE',
      '2027-05-20': 'Hari Raya Waisak 2571 BE',
      '2027-06-01': 'Hari Lahir Pancasila',
      '2027-06-06': '1 Muharam Tahun Baru Islam 1449 H',
      '2027-08-15': 'Maulid Nabi Muhammad S.A.W.',
      '2027-08-17': 'Proklamasi Kemerdekaan RI',
      '2027-12-24': 'Cuti Bersama Kelahiran Yesus Kristus',
      '2027-12-25': 'Kelahiran Yesus Kristus',
      '2027-12-26': 'Isra Mikraj Nabi Muhammad S.A.W. 1449 H'
  };

  window.getActiveCutiYears = function(userObj) {
      const liveYear = new Date().getFullYear();
      if (userObj && Array.isArray(userObj.cuti_years) && userObj.cuti_years.length === 3 && Number(userObj.cuti_years[2]) >= liveYear) {
          return userObj.cuti_years.map(Number);
      }
      return [liveYear - 2, liveYear - 1, liveYear];
  };

  window.parseLocalYmdCuti = function(str) {
      if (!str) return null;
      const s = String(str).trim();
      const parts = s.includes('/') ? s.split('/') : s.split('-');
      if (parts.length === 3) {
          if (parts[0].length === 4) {
              return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 12, 0, 0);
          } else {
              const yr = parts[2].length === 2 ? parseInt('20' + parts[2], 10) : parseInt(parts[2], 10);
              return new Date(yr, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10), 12, 0, 0);
          }
      }
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  };

  window.hitungHariKerjaCuti = function(startStr, endStr) {
      const d1 = window.parseLocalYmdCuti(startStr);
      const d2 = window.parseLocalYmdCuti(endStr);
      if (!d1 || !d2 || d2 < d1) {
          return { durasi: 0, holidayCount: 0, weekendCount: 0, skippedHolidays: [], invalidOrder: Boolean(d1 && d2 && d2 < d1) };
      }
      let durasi = 0, holidayCount = 0, weekendCount = 0;
      const skippedHolidays = [];
      for (let d = new Date(d1.getTime()); d <= d2; d.setDate(d.getDate() + 1)) {
          const dow = d.getDay();
          if (dow === 0 || dow === 6) {
              weekendCount++;
              continue;
          }
          const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
          if (window.TRANSKEP_HOLIDAYS_MAP[ymd]) {
              holidayCount++;
              skippedHolidays.push({ date: ymd, name: window.TRANSKEP_HOLIDAYS_MAP[ymd] });
          } else {
              durasi++;
          }
      }
      return { durasi, holidayCount, weekendCount, skippedHolidays, invalidOrder: false };
  };

  window.simulasiPotongCutiClient = function(userObj, jenis, durasi, editLog) {
      const years = window.getActiveCutiYears(userObj);
      if (!userObj) return { valid: true, durasi, years };

      let sN2 = Math.max(0, Number(userObj.s_tahunan_2024 || 0));
      let sN1 = Math.max(0, Number(userObj.s_tahunan_2025 || 0));
      let sN  = Math.max(0, Number(userObj.s_tahunan_2026 || 0));
      let sSakit = Math.max(0, Number(userObj.s_sakit || 0));
      let sPenting = Math.max(0, Number(userObj.s_penting || 0));
      let sBesar = Math.max(0, Number(userObj.s_besar || 0));
      let sMelahirkan = Math.max(0, Number(userObj.s_melahirkan || 0));

      // Jika sedang mode Edit pengajuan berstatus Menunggu, pulihkan dulu potongan lama secara virtual
      if (editLog && String(editLog.status || '').toLowerCase() === 'menunggu') {
          let h = {};
          try { h = (typeof editLog.history === 'string') ? JSON.parse(editLog.history || '{}') : (editLog.history || {}); } catch(e) {}
          if (editLog.jenis === 'Tahunan') {
              sN2 += (Number(h.y24) || 0) + (Number(h.hangus_n2) || 0);
              sN1 += (Number(h.y25) || 0);
              sN  += (Number(h.y26) || 0);
          } else {
              const oldDur = Number(h.dur || editLog.sisa_cuti || 0);
              if (editLog.jenis === 'Sakit') sSakit += oldDur;
              else if (editLog.jenis === 'Alasan Penting' || editLog.jenis === 'Penting') sPenting += oldDur;
              else if (editLog.jenis === 'Besar') {
                  sBesar += oldDur;
                  sN += (Number(h.hangus_n_besar) || 0);
              }
              else if (editLog.jenis === 'Melahirkan') sMelahirkan += oldDur;
          }
      }

      if (jenis === 'Dinas Luar' || jenis === 'CLTN') {
          return { valid: durasi > 0 || jenis === 'Dinas Luar', durasi, years, tersedia: '-', sisaAkhir: '-', hangusN2: 0, hangusNBesar: 0 };
      }

      if (durasi <= 0) {
          return {
              valid: false,
              errorMsg: 'Rentang tanggal yang dipilih seluruhnya akhir pekan atau Libur Nasional / Cuti Bersama SKB (0 hari kerja efektif).',
              durasi: 0, years, tersedia: 0, sisaAkhir: 0, hangusN2: 0, hangusNBesar: 0
          };
      }

      if (jenis === 'Tahunan') {
          const totalTersedia = sN2 + sN1 + sN;
          const batasTanpaN2 = sN1 + sN;
          if (totalTersedia < durasi) {
              return {
                  valid: false,
                  errorMsg: 'Maaf, sisa kuota Cuti Tahunan (' + totalTersedia + ' Hari) tidak mencukupi untuk pengajuan ' + durasi + ' Hari.',
                  durasi, years, tersedia: totalTersedia, sisaAkhir: totalTersedia - durasi,
                  sN2_awal: sN2, sN1_awal: sN1, sN_awal: sN, batasTanpaN2, hangusN2: 0, hangusNBesar: 0
              };
          }

          let potongN2 = 0, potongN1 = 0, potongN = 0, hangusN2 = 0;
          let sN2_akhir = sN2, sN1_akhir = sN1, sN_akhir = sN;
          let sisa = durasi;

          if (sN2 > 0 && durasi <= batasTanpaN2) {
              hangusN2 = sN2;
              sN2_akhir = 0;
              if (sN1 >= sisa) { potongN1 = sisa; sN1_akhir = sN1 - sisa; sisa = 0; }
              else { potongN1 = sN1; sisa -= sN1; sN1_akhir = 0; }
              if (sisa > 0) { potongN = sisa; sN_akhir = sN - sisa; sisa = 0; }
          } else {
              if (sN2 >= sisa) { potongN2 = sisa; sN2_akhir = sN2 - sisa; sisa = 0; }
              else { potongN2 = sN2; sisa -= sN2; sN2_akhir = 0; }
              if (sisa > 0) {
                  if (sN1 >= sisa) { potongN1 = sisa; sN1_akhir = sN1 - sisa; sisa = 0; }
                  else { potongN1 = sN1; sisa -= sN1; sN1_akhir = 0; }
              }
              if (sisa > 0) { potongN = sisa; sN_akhir = sN - sisa; sisa = 0; }
          }

          return {
              valid: true, durasi, years,
              tersedia: totalTersedia,
              sisaAkhir: sN2_akhir + sN1_akhir + sN_akhir,
              sN2_awal: sN2, sN1_awal: sN1, sN_awal: sN,
              sN2_akhir, sN1_akhir, sN_akhir,
              potongN2, potongN1, potongN,
              batasTanpaN2, hangusN2, hangusNBesar: 0
          };
      }

      const poolMap = { 'Sakit': sSakit, 'Alasan Penting': sPenting, 'Penting': sPenting, 'Besar': sBesar, 'Melahirkan': sMelahirkan };
      const tersedia = poolMap[jenis] !== undefined ? poolMap[jenis] : 0;
      if (tersedia < durasi) {
          return {
              valid: false,
              errorMsg: 'Maaf, sisa kuota Cuti ' + jenis + ' (' + tersedia + ' Hari) tidak mencukupi untuk pengajuan ' + durasi + ' Hari.',
              durasi, years, tersedia, sisaAkhir: tersedia - durasi, hangusN2: 0, hangusNBesar: 0
          };
      }

      const hangusNBesar = (jenis === 'Besar' && sN > 0) ? sN : 0;
      return {
          valid: true, durasi, years,
          tersedia,
          sisaAkhir: tersedia - durasi,
          sN_akhir: hangusNBesar > 0 ? 0 : sN,
          hangusN2: 0,
          hangusNBesar
      };
  };

  window.terapkanPotongCutiClient = function(userObj, jenis, historyOrSim, durasiFallback) {
      if (!userObj || jenis === 'Dinas Luar' || jenis === 'CLTN') return;
      let h = {};
      if (historyOrSim) {
          try { h = (typeof historyOrSim === 'string') ? JSON.parse(historyOrSim) : historyOrSim; } catch(e) {}
      }
      if (jenis === 'Tahunan') {
          const p24 = Number(h.y24 !== undefined ? h.y24 : h.potongN2) || 0;
          const p25 = Number(h.y25 !== undefined ? h.y25 : h.potongN1) || 0;
          const p26 = Number(h.y26 !== undefined ? h.y26 : h.potongN) || 0;
          const hgN2 = Number(h.hangus_n2 !== undefined ? h.hangus_n2 : h.hangusN2) || 0;
          userObj.s_tahunan_2024 = Math.max(0, Number(userObj.s_tahunan_2024 || 0) - p24 - hgN2);
          userObj.s_tahunan_2025 = Math.max(0, Number(userObj.s_tahunan_2025 || 0) - p25);
          userObj.s_tahunan_2026 = Math.max(0, Number(userObj.s_tahunan_2026 || 0) - p26);
      } else {
          const mapCol = { 'Sakit': 's_sakit', 'Alasan Penting': 's_penting', 'Penting': 's_penting', 'Besar': 's_besar', 'Melahirkan': 's_melahirkan' };
          const fld = mapCol[jenis];
          const dur = Number(h.dur || durasiFallback || 0);
          if (fld && userObj[fld] !== undefined) {
              userObj[fld] = Math.max(0, Number(userObj[fld] || 0) - dur);
          }
          const hgBesar = Number(h.hangus_n_besar !== undefined ? h.hangus_n_besar : h.hangusNBesar) || 0;
          if (jenis === 'Besar' && hgBesar > 0) {
              userObj.s_tahunan_2026 = Math.max(0, Number(userObj.s_tahunan_2026 || 0) - hgBesar);
          }
      }
  };

  window.terapkanRefundCutiClient = function(userObj, logRecord) {
      if (!userObj || !logRecord || logRecord.jenis === 'Dinas Luar') return;
      let h = {};
      try { h = (typeof logRecord.history === 'string') ? JSON.parse(logRecord.history || '{}') : (logRecord.history || {}); } catch(e) {}
      if (logRecord.jenis === 'Tahunan') {
          userObj.s_tahunan_2024 = Number(userObj.s_tahunan_2024 || 0) + (Number(h.y24) || 0) + (Number(h.hangus_n2) || 0);
          userObj.s_tahunan_2025 = Number(userObj.s_tahunan_2025 || 0) + (Number(h.y25) || 0);
          userObj.s_tahunan_2026 = Number(userObj.s_tahunan_2026 || 0) + (Number(h.y26) || 0);
      } else {
          let field = '';
          if (logRecord.jenis === 'Sakit') field = 's_sakit';
          else if (logRecord.jenis === 'Alasan Penting' || logRecord.jenis === 'Penting') field = 's_penting';
          else if (logRecord.jenis === 'Besar') field = 's_besar';
          else if (logRecord.jenis === 'Melahirkan') field = 's_melahirkan';
          else if (logRecord.jenis === 'CLTN') field = 's_cltn';
          const dur = Number(h.dur || logRecord.sisa_cuti || 0);
          if (field !== '') userObj[field] = Number(userObj[field] || 0) + dur;
          if (logRecord.jenis === 'Besar' && Number(h.hangus_n_besar) > 0) {
              userObj.s_tahunan_2026 = Number(userObj.s_tahunan_2026 || 0) + Number(h.hangus_n_besar);
          }
      }
  };

  function calculateDuration(start, end) {
      return window.hitungHariKerjaCuti(start, end).durasi;
  }

  function renderPermohonanView() {
      const btnVerifikasi = document.getElementById('btn-tab-verifikasi');
      if (state && state.user && btnVerifikasi) {
          const myRole = state.user.role;
          if (['Admin', 'Operator', 'Atasan Langsung', 'Pejabat Berwenang'].includes(myRole)) {
              btnVerifikasi.classList.remove('hidden');
          } else {
              btnVerifikasi.classList.add('hidden');
              const tabVerifikasi = document.getElementById('tab-verifikasi');
              if (tabVerifikasi && !tabVerifikasi.classList.contains('hidden')) switchCutiTab('riwayat');
          }
      }
      if(typeof updateBadgePermohonan === 'function') updateBadgePermohonan();
  }


  // 2. VUE COMPONENT INITIALIZATION
  document.addEventListener("DOMContentLoaded", () => {
      const { createApp } = Vue;

      window.vmRiwayatPermohonan = createApp({
          data() {
              return {
                  s: window.vueState || state, // Mengikat variabel global state/vueState ke dalam lokal Vue
                  activeDropdownId: null, // TAHAP 43: ID Dropdown aksi yang sedang terbuka
                  isPengajuanLainOpen: false, // TAHAP 222: Klik-toggle dropdown Pengajuan Lain (ramah mobile)
                  isRefreshing: false
              };
          },
          computed: {
              // Engine Pengolah Data Otomatis
              formattedLogs() {
                  const userObj = (this.s && this.s.user) || (window.vueState && window.vueState.user) || state.user;
                  if (!userObj || !userObj.nip) return [];

                  const myLogs = [];
                  const myNipClean = String(userObj.nip).replace(/[^0-9]/g, '');
                  
                  const cutiList = (this.s && this.s.cutiLogs && this.s.cutiLogs.length > 0) ? this.s.cutiLogs : ((window.vueState && window.vueState.cutiLogs) || state.cutiLogs || []);
                  if (cutiList && cutiList.length > 0) {
                      cutiList.filter(l => {
                          const lNip = String(l.nip || '').replace(/[^0-9]/g, '');
                          return lNip === myNipClean;
                      }).forEach(l => {
                          let idSort = 0;
                          if (l.id) {
                            const parts = String(l.id).split('-');
                            idSort = parseInt(parts[1] || parts[0]) || 0;
                          }
                          myLogs.push(Object.assign({}, l, { z_type: 'Cuti', z_sort: idSort }));
                      });
                  }

                  const ikList = (this.s && this.s.ikLogs && this.s.ikLogs.length > 0) ? this.s.ikLogs : ((window.vueState && window.vueState.ikLogs) || state.ikLogs || []);
                  if (ikList && ikList.length > 0) {
                      ikList.filter(l => String(l.nip || '').replace(/[^0-9]/g, '') === myNipClean).forEach(l => {
                          let idSort = 0;
                          if (l.id) {
                            const parts = String(l.id).split('-');
                            idSort = parseInt(parts[1] || parts[0]) || 0;
                          }
                          myLogs.push(Object.assign({}, l, { z_type: 'IK', z_sort: idSort }));
                      });
                  }

                  const ipList = (this.s && this.s.ipLogs && this.s.ipLogs.length > 0) ? this.s.ipLogs : ((window.vueState && window.vueState.ipLogs) || state.ipLogs || []);
                  if (ipList && ipList.length > 0) {
                      ipList.filter(l => String(l.nip || '').replace(/[^0-9]/g, '') === myNipClean).forEach(l => {
                          let idSort = 0;
                          if (l.id) {
                            const parts = String(l.id).split('-');
                            idSort = parseInt(parts[1] || parts[0]) || 0;
                          }
                          myLogs.push(Object.assign({}, l, { z_type: 'IP', z_sort: idSort }));
                      });
                  }

                  const wfhList = (this.s && this.s.wfhLogs && this.s.wfhLogs.length > 0) ? this.s.wfhLogs : ((window.vueState && window.vueState.wfhLogs) || state.wfhLogs || []);
                  if (wfhList && wfhList.length > 0) {
                      wfhList.filter(l => String(l.nip || '').replace(/[^0-9]/g, '') === myNipClean).forEach(l => {
                          let idSort = 0;
                          if (l.id) {
                            const parts = String(l.id).split('-');
                            idSort = parseInt(parts[1] || parts[0]) || 0;
                          }
                          myLogs.push(Object.assign({}, l, { z_type: 'WFH', z_sort: idSort }));
                      });
                  }

                  myLogs.sort((a, b) => b.z_sort - a.z_sort);

                  // Translasi Data Mentah ke Objek View
                  return myLogs.map((log) => {
                      let atasan = this.s.usersList.find(u => u.nip === log.atasan_nip) || { nama: 'Tidak Diketahui' };
                      let pejabat = { nama: '-' };

                      let jenisText = "";
                      let tgl_1 = "", tgl_2 = "";
                      let durasiObj = { text: '', class: '' };
                      let statusAkhir = log.status;
                      let statusColor = "text-amber-400 bg-amber-500/10 border-amber-500/20";
                      let atasanDot = "text-amber-500";
                      let pejabatDot = "text-slate-600";
                      let hasDropdown = false;
                      let actions = [];

                      // --- LOGIKA CUTI ---
                      if (log.z_type === 'Cuti') {
                          jenisText = log.jenis;
                          tgl_1 = log.tgl_mulai; tgl_2 = `s.d ${log.tgl_selesai}`;
                          pejabat = this.s.usersList.find(u => u.nip === log.pejabat_nip) || { nama: 'Tidak Diketahui' };
                          
                          durasiObj = { text: `Durasi: ${log.sisa_cuti || calculateDuration(log.tgl_mulai, log.tgl_selesai)} Hari`, class: 'border-indigo-500/20 bg-indigo-500/10 text-indigo-400' };
                          
                          atasanDot = log.status_atasan === 'Disetujui' ? 'text-emerald-500' : (log.status_atasan === 'Ditolak' ? 'text-rose-500' : 'text-amber-500');
                          pejabatDot = log.status_pejabat === 'Disetujui' ? 'text-emerald-500' : (log.status_pejabat === 'Ditolak' ? 'text-rose-500' : 'text-amber-500');
                          
                          const sNorm = String(log.status || '').trim().toLowerCase();
                          const isRoleAdmin = String((userObj && userObj.role) || '').trim() === 'Admin';
                          hasDropdown = false;
                          if (log.jenis !== 'Dinas Luar') {
                              if (sNorm === 'disetujui') {
                                  if (isRoleAdmin) {
                                      hasDropdown = true; // Khusus Role Admin: tetap 1 tombol dropdown 2 opsi (Cetak Permohonan & Download Persetujuan)
                                  } else {
                                      actions.push({
                                          actionType: 'unduhSignedCuti',
                                          icon: 'fa-download',
                                          text: 'Download Persetujuan',
                                          css: 'px-2.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-600 text-emerald-400 hover:text-white border border-emerald-500/30 hover:border-emerald-500 rounded-lg transition shadow-md shadow-emerald-950/30 text-xs font-semibold flex items-center justify-center gap-1',
                                          tooltip: 'Download Persetujuan (PDF ber-TTE digital resmi)'
                                      });
                                  }
                              } else {
                                  actions.push({ actionType: 'cetakCuti', icon: 'fa-print', text: '', css: 'p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30 text-xs', tooltip: 'Cetak Formulir' });
                              }
                          }
                          
                          const sAtasanNorm = String(log.status_atasan || '').trim().toLowerCase();
                          if (sNorm === 'menunggu') {
                              if (sAtasanNorm === 'menunggu') {
                                  actions.push({ actionType: 'editCuti', icon: 'fa-pen-to-square', text: '', css: 'px-2 py-1.5 bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-lg transition', tooltip: 'Ubah Pengajuan' });
                                  actions.push({ actionType: 'batalCuti', icon: 'fa-trash-can', text: '', css: 'px-2 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-lg transition', tooltip: 'Tarik Pengajuan' });
                              }
                          } else if (sNorm === 'perubahan' || sNorm === 'ditolak') {
                              actions.push({ actionType: 'batalCuti', icon: 'fa-trash-can', text: '', css: 'px-2 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-lg transition', tooltip: sNorm === 'perubahan' ? 'Tarik Pengajuan' : 'Hapus Pengajuan' });
                          }
                      } 
                      // --- LOGIKA IZIN KELUAR ---
                      else if (log.z_type === 'IK') {
                          jenisText = "Izin Keluar Kantor";
                          tgl_1 = log.tanggal; tgl_2 = `Jam: ${log.jam_keluar || "-"} - ${log.jam_kembali || "-"}`;
                          
                          durasiObj = { text: 'IK (Short Leave)', class: 'border-sky-500/20 bg-sky-500/10 text-sky-400' };
                          atasanDot = log.status === 'Disetujui' ? 'text-emerald-500' : (log.status === 'Ditolak' ? 'text-rose-500' : 'text-amber-500');
                          
                          actions.push({ actionType: 'cetakIK', icon: 'fa-print', text: 'Cetak IK', css: 'px-3 py-1.5 bg-sky-900/50 hover:bg-sky-700 text-sky-300 border border-sky-700 rounded-lg transition shadow-md shadow-sky-900/20', tooltip: 'Cetak IK' });
                          
                          if (log.status === 'Menunggu') {
                              actions.push({ actionType: 'editIK', icon: 'fa-pen-to-square', text: '', css: 'px-2 py-1.5 bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-lg transition', tooltip: 'Ubah Pengajuan' });
                              actions.push({ actionType: 'batalIK', icon: 'fa-trash-can', text: '', css: 'px-2 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-lg transition', tooltip: 'Tarik Pengajuan' });
                          }
                      }
                      // --- LOGIKA IZIN PRIBADI ---
                      else if (log.z_type === 'IP') {
                          jenisText = "Izin Pribadi";
                          tgl_1 = log.tanggal || log.tgl_mulai; tgl_2 = ``; 
                          
                          durasiObj = { text: 'Izin Pribadi', class: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400' };
                          pejabat = this.s.usersList.find(u => String(u.nip) === String(log.pejabat_nip)) || { nama: 'Menunggu/Tidak Diisi' };
                          
                          atasanDot = log.status === 'Disetujui' ? 'text-emerald-500' : (log.status === 'Ditolak' ? 'text-rose-500' : 'text-amber-500');
                          pejabatDot = log.status === 'Disetujui' ? 'text-emerald-500' : (log.status === 'Ditolak' ? 'text-rose-500' : 'text-amber-500');
                          
                          actions.push({ actionType: 'cetakIP', icon: 'fa-print', text: 'Cetak IP', css: 'px-3 py-1.5 bg-emerald-900/50 hover:bg-emerald-700 text-emerald-300 border border-emerald-700 rounded-lg transition shadow-md shadow-emerald-900/20', tooltip: 'Cetak IP' });
                          
                          if (log.status === 'Menunggu') {
                              actions.push({ actionType: 'editIP', icon: 'fa-pen-to-square', text: '', css: 'px-2 py-1.5 bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-lg transition', tooltip: 'Ubah Pengajuan' });
                              actions.push({ actionType: 'batalIP', icon: 'fa-trash-can', text: '', css: 'px-2 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-lg transition', tooltip: 'Tarik Pengajuan' });
                          }
                      }
                      // --- LOGIKA WORK FROM HOME ---
                      else if (log.z_type === 'WFH') {
                          jenisText = "Work From Home (WFH)";
                          tgl_1 = log.tanggal; tgl_2 = `Pekerjaan Remote`;
                          
                          durasiObj = { text: 'WFH', class: 'border-amber-500/20 bg-amber-500/10 text-amber-400' };
                          
                          if (log.status_rencana === 'Menunggu' || log.status_rencana === 'Ditolak') {
                              statusAkhir = log.status_rencana;
                              atasanDot = log.status_rencana === 'Ditolak' ? 'text-rose-500' : 'text-amber-500';
                              
                              actions.push({ actionType: 'cetakWFHPlan', icon: 'fa-print', text: 'Plan', css: 'px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30', tooltip: 'Cetak Plan' });
                              
                              if (log.status_rencana === 'Menunggu') {
                                  actions.push({ actionType: 'editWFHPlan', icon: 'fa-pen-to-square', text: '', css: 'px-2 py-1.5 bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-lg transition', tooltip: 'Ubah Rencana' });
                                  actions.push({ actionType: 'batalWFH', icon: 'fa-trash-can', text: '', css: 'px-2 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 hover:border-rose-500 text-rose-400 hover:text-white rounded-lg transition', tooltip: 'Tarik Plan' });
                              }
                          } else {
                              atasanDot = 'text-emerald-500'; 
                              
                              if (log.status_laporan === 'Belum Lapor') {
                                  statusAkhir = 'Isi Laporan';
                                  actions.push({ actionType: 'cetakWFHPlan', icon: 'fa-print', text: 'Plan', css: 'px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30', tooltip: 'Cetak Plan' });
                                  actions.push({ actionType: 'laporWFH', icon: 'fa-pen-to-square', text: 'Lapor', css: 'px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white border border-amber-500 rounded-lg transition shadow-lg shadow-amber-500/30 animate-pulse', tooltip: 'Isi Laporan WFH' });
                              } else if (log.status_laporan === 'Menunggu') {
                                  statusAkhir = 'Laporan Diperiksa';
                                  actions.push({ actionType: 'cetakWFHPlan', icon: 'fa-print', text: 'Plan', css: 'px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30', tooltip: 'Cetak Plan' });
                                  actions.push({ actionType: 'cetakWFHLap', icon: 'fa-print', text: 'Lap.', css: 'px-2 py-1.5 bg-emerald-700/50 hover:bg-emerald-600 text-emerald-300 border border-emerald-600 rounded-lg transition shadow-md shadow-emerald-900/20', tooltip: 'Cetak Lap.' });
                                  actions.push({ actionType: 'editWFHLap', icon: 'fa-pen-to-square', text: '', css: 'px-2 py-1.5 bg-indigo-500/10 hover:bg-indigo-500 border border-indigo-500/20 hover:border-indigo-500 text-indigo-400 hover:text-white rounded-lg transition', tooltip: 'Ubah Laporan' });
                              } else if (log.status_laporan === 'Ditolak') {
                                  statusAkhir = 'Laporan Ditolak';
                                  actions.push({ actionType: 'cetakWFHPlan', icon: 'fa-print', text: 'Plan', css: 'px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30', tooltip: 'Cetak Plan' });
                                  actions.push({ actionType: 'editWFHLap', icon: 'fa-pen-to-square', text: 'Revisi', css: 'px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white border border-amber-500 rounded-lg transition shadow-lg shadow-amber-500/30', tooltip: 'Revisi Laporan' });
                              } else {
                                  statusAkhir = 'Disetujui';
                                  actions.push({ actionType: 'cetakWFHPlan', icon: 'fa-print', text: 'Plan', css: 'px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition shadow-md shadow-slate-900/30', tooltip: 'Cetak Plan' });
                                  actions.push({ actionType: 'cetakWFHLap', icon: 'fa-print', text: 'Lap.', css: 'px-2 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-600 rounded-lg transition shadow-lg shadow-emerald-600/30', tooltip: 'Cetak Lap.' });
                              }
                          }
                      }

                      // --- PEWARNAAN BADGE STATUS ---
                      if (statusAkhir === 'Disetujui') statusColor = "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
                      else if (statusAkhir === 'Ditolak' || statusAkhir === 'Laporan Ditolak') statusColor = "text-rose-400 bg-rose-500/10 border-rose-500/20";
                      else if (statusAkhir === 'Menunggu Pembatalan') statusColor = "text-purple-400 bg-purple-500/10 border-purple-500/20";
                      else if (statusAkhir === 'DIBATALKAN') statusColor = "text-slate-400 bg-slate-800 border-slate-700";
                      else if (statusAkhir === 'Isi Laporan') statusColor = "text-amber-400 bg-amber-500/10 border-amber-500/50 border-dashed animate-pulse";
                      else if (statusAkhir === 'Laporan Diperiksa') statusColor = "text-sky-400 bg-sky-500/10 border-sky-500/20";

                      let tglDecor = statusAkhir === 'DIBATALKAN' ? 'line-through text-slate-500' : 'text-slate-300';
                      
                      const esc = window.escHtml || (v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])));
                      let pejabatHtml = '';
                      if (log.z_type === 'Cuti' || log.z_type === 'IP') {
                          const safePejabatNama = esc(pejabat.nama);
                          pejabatHtml = `<div class="flex items-center gap-1.5"><i class="fa-solid fa-circle text-[8px] ${pejabatDot}"></i><span class="text-slate-400 truncate max-w-[120px]" title="${safePejabatNama}">Pejabat: ${safePejabatNama}</span></div>`;
                      } else {
                          pejabatHtml = `<div class="flex items-center gap-1.5 opacity-50"><i class="fa-solid fa-minus text-[8px] text-slate-600"></i><span class="text-slate-500">Tanpa Pejabat</span></div>`;
                      }
                      const statusHtml = esc(statusAkhir).replace(' ', '<br>');

                      return {
                          ...log,
                          atasanNama: atasan.nama,
                          pejabatNama: pejabat.nama,
                          jenisText, tgl_1, tgl_2, tglDecor,
                          durasiObj, statusAkhir, statusHtml, statusColor,
                          atasanDot, pejabatDot, pejabatHtml,
                          hasDropdown,
                          actions
                      };
                  });
              }
          },
          methods: {
              // TAHAP 46: Trigger Refresh Sinkronisasi Riwayat Cuti
              async refreshData() {
                  if (this.isRefreshing) return;
                  this.isRefreshing = true;
                  try {
                      if (typeof syncBackgroundData === 'function') {
                          syncBackgroundData();
                      } else if (typeof syncAllServerData === 'function') {
                          syncAllServerData(true);
                      }
                      setTimeout(() => {
                          this.isRefreshing = false;
                      }, 1500);
                  } catch (err) {
                      this.isRefreshing = false;
                  }
              },

              // TAHAP 43: Kontroler Dropdown Aksi Cuti Disetujui
              toggleActionDropdown(id) {
                  this.activeDropdownId = (this.activeDropdownId === id) ? null : id;
              },
              closeActionDropdown() {
                  this.activeDropdownId = null;
              },

              // TAHAP 222: Kontroler Klik-Toggle Dropdown Pengajuan Lain (Mobile & Desktop)
              togglePengajuanLain() {
                  this.isPengajuanLainOpen = !this.isPengajuanLainOpen;
              },
              closePengajuanLain() {
                  this.isPengajuanLainOpen = false;
              },
              openPengajuanLainItem(type) {
                  this.isPengajuanLainOpen = false;
                  if (type === 'IP' && typeof window.openModalIP === 'function') window.openModalIP();
                  if (type === 'IK' && typeof window.openModalIK === 'function') window.openModalIK();
                  if (type === 'WFH' && typeof window.openModalWFH === 'function') window.openModalWFH();
              },

              // TAHAP 3: Membersihkan Pemanggil Eksternal (Safe Short-Circuit Standarisasi Vue)
              executeAction(actionType, id) {
                  this.activeDropdownId = null;
                  // --- FUNGSI EDIT / TAMPIL ---
                  if (actionType === 'editCuti') this.editCuti(id);
                  if (actionType === 'editIK') window.openModalIK && window.openModalIK(id);
                  if (actionType === 'editIP') window.openModalIP && window.openModalIP(id);
                  if (actionType === 'editWFHPlan') window.openModalWFH && window.openModalWFH(id);
                  if (actionType === 'laporWFH' || actionType === 'editWFHLap') window.openModalLaporanWFH && window.openModalLaporanWFH(id);
                  
                  // --- FUNGSI DELETE / BATAL (NATIVE VUE) ---
                  if (actionType === 'batalCuti') this.deleteCutiRecord(id);
                  if (actionType === 'batalIK') this.deleteIK(id);
                  if (actionType === 'batalIP') this.deleteIP(id);
                  if (actionType === 'batalWFH') this.deleteWFH(id);
                  if (actionType === 'usulBatalCuti') {
                      if (typeof window.openCancelModal === 'function') {
                          window.openCancelModal(id);
                      } else if (window.vmFormCuti && typeof window.vmFormCuti.openCancelModal === 'function') {
                          window.vmFormCuti.openCancelModal(id);
                      }
                  }
                  
                  // --- FUNGSI CETAK ---
                  if (actionType === 'cetakCuti') window.printCutiForm && window.printCutiForm(id);
                  if (actionType === 'unduhSignedCuti') window.downloadSignedCutiPdf && window.downloadSignedCutiPdf(id);
                  if (actionType === 'cetakIK') window.cetakIzinKeluar && window.cetakIzinKeluar(id);
                  if (actionType === 'cetakIP') window.cetakIzinPribadi && window.cetakIzinPribadi(id);
                  if (actionType === 'cetakWFHPlan') window.cetakRencanaWFH && window.cetakRencanaWFH(id);
                  if (actionType === 'cetakWFHLap') window.cetakLaporanWFH && window.cetakLaporanWFH(id);
              },

              // ----------------------------------------------------
              // INJEKSI NATIVE VUE: LOGIKA DELETE DAN REFUND SALDO
              // ----------------------------------------------------
              editCuti(id) {
                  const log = this.s.cutiLogs.find(l => String(l.id) === String(id));
                  if (!log) {
                      if (window.showNotify) window.showNotify("Error", "Data pengajuan cuti tidak ditemukan.", "error");
                      return;
                  }
                  if (window.vmFormCuti) {
                      window.vmFormCuti.openModal(false, log);
                  } else {
                      if (window.showNotify) window.showNotify("Error Modul", "Sistem Vue Form belum termuat. Coba muat ulang halaman.", "error");
                  }
              },
              
              deleteCutiRecord(id) {
                  const token = localStorage.getItem('transkep_session_token');
                  const currentNip = this.s && this.s.user ? this.s.user.nip : '';
                  const confirmFn = window.showCustomConfirm || function(t, m, cb) {
                      if (confirm(`${t}\n\n${m}`)) cb();
                  };

                  confirmFn("Tarik Pengajuan", "Batalkan dan tarik pengajuan ini? Saldo cuti Anda akan dikembalikan utuh.", () => {
                      if (window.showLoading) window.showLoading("Menarik data...");
                      const delPromise = (typeof CutiDataService !== 'undefined')
                          ? CutiDataService.deleteCutiLog(id, false, currentNip, token)
                          : new Promise((resolve, reject) => {
                              if (typeof google !== 'undefined' && google.script) {
                                  google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).deleteCutiLog(id, false, currentNip, token);
                              } else {
                                  resolve({ status: 'success', message: 'Pengajuan ditarik [Demo]' });
                              }
                          });

                      delPromise
                          .then((res) => {
                              if (window.hideLoading) window.hideLoading();
                              if (res && res.status === 'success') {
                                  if (window.showNotify) window.showNotify("Ditarik", res.message, "success");
                                  
                                  const logIndex = this.s.cutiLogs.findIndex(l => String(l.id) === String(id));
                                  if (logIndex !== -1) {
                                      const logToCancel = this.s.cutiLogs[logIndex];
                                      const logStatus = String(logToCancel.status || '').trim().toLowerCase();
                                      // Proses Refund Saldo (Hanya jika belum pernah ditolak, diminta perubahan, atau dibatalkan)
                                      if (logStatus !== 'ditolak' && logStatus !== 'perubahan' && logStatus !== 'dibatalkan') {
                                          window.terapkanRefundCutiClient(this.s.user, logToCancel);
                                      }
                                      
                                      // Update juga referensi di usersList agar data admin tidak desinkronisasi
                                      if (this.s.usersList) {
                                          const uIdx = this.s.usersList.findIndex(u => String(u.nip) === String(this.s.user.nip));
                                          if (uIdx !== -1) this.s.usersList[uIdx] = Object.assign({}, this.s.user);
                                      }
                                      
                                      // Secara Reaktif hapus dari UI
                                      this.s.cutiLogs.splice(logIndex, 1);
                                  }

                                  // Background server sync jika fungsi tersedia
                                  if (typeof syncAllServerData === 'function') {
                                      syncAllServerData(true);
                                  }
                              } else { 
                                  if (window.showNotify) window.showNotify("Gagal Membatalkan", res ? res.message : "Gagal membatalkan cuti.", "error"); 
                              }
                          })
                          .catch((err) => {
                              if (window.hideLoading) window.hideLoading();
                              if (window.showNotify) window.showNotify("Error Jaringan", err.message || err.toString(), "error");
                          });
                  });
              },
              
              deleteIK(id) {
                  const token = localStorage.getItem('transkep_session_token'); 
                  const currentNip = this.s && this.s.user ? this.s.user.nip : '';
                  const confirmFn = window.showCustomConfirm || function(t, m, cb) {
                      if (confirm(`${t}\n\n${m}`)) cb();
                  };
                  confirmFn("Tarik Pengajuan", "Batalkan dan tarik pengajuan Izin Keluar ini?", () => {
                      if (window.showLoading) window.showLoading("Menarik data...");
                      const delPromise = (typeof CutiDataService !== 'undefined')
                          ? CutiDataService.deleteIzinKeluarLog(id, false, currentNip, token)
                          : new Promise((resolve, reject) => {
                              if (typeof google !== 'undefined' && google.script) {
                                  google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).deleteIzinKeluarLog(id, false, currentNip, token);
                              } else {
                                  resolve({ status: 'success', message: 'Izin Keluar ditarik [Demo]' });
                              }
                          });

                      delPromise
                          .then((res) => {
                              if (window.hideLoading) window.hideLoading();
                              if (res && res.status === 'success') {
                                  if (window.showNotify) window.showNotify("Ditarik", res.message, "success");
                                  const idx = this.s.ikLogs.findIndex(l => String(l.id) === String(id));
                                  if (idx !== -1) this.s.ikLogs.splice(idx, 1);
                                  if (typeof syncAllServerData === 'function') syncAllServerData(true);
                              } else { 
                                  if (window.showNotify) window.showNotify("Gagal Membatalkan", res ? res.message : "Gagal membatalkan IK.", "error"); 
                              }
                          })
                          .catch((err) => {
                              if (window.hideLoading) window.hideLoading();
                              if (window.showNotify) window.showNotify("Error Jaringan", err.message || err.toString(), "error");
                          });
                  });
              },
              
              deleteIP(id) {
                  const token = localStorage.getItem('transkep_session_token'); 
                  const currentNip = this.s && this.s.user ? this.s.user.nip : '';
                  const confirmFn = window.showCustomConfirm || function(t, m, cb) {
                      if (confirm(`${t}\n\n${m}`)) cb();
                  };
                  confirmFn("Tarik Pengajuan", "Batalkan dan tarik pengajuan Izin Pribadi ini?", () => {
                      if (window.showLoading) window.showLoading("Menarik data...");
                      const delPromise = (typeof CutiDataService !== 'undefined')
                          ? CutiDataService.deleteIzinPribadiLog(id, false, currentNip, token)
                          : new Promise((resolve, reject) => {
                              if (typeof google !== 'undefined' && google.script) {
                                  google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).deleteIzinPribadiLog(id, false, currentNip, token);
                              } else {
                                  resolve({ status: 'success', message: 'Izin Pribadi ditarik [Demo]' });
                              }
                          });

                      delPromise
                          .then((res) => {
                              if (window.hideLoading) window.hideLoading();
                              if (res && res.status === 'success') {
                                  if (window.showNotify) window.showNotify("Ditarik", res.message, "success");
                                  const idx = this.s.ipLogs.findIndex(l => String(l.id) === String(id));
                                  if (idx !== -1) this.s.ipLogs.splice(idx, 1);
                                  if (typeof syncAllServerData === 'function') syncAllServerData(true);
                              } else { 
                                  if (window.showNotify) window.showNotify("Gagal Membatalkan", res ? res.message : "Gagal membatalkan IP.", "error"); 
                              }
                          })
                          .catch((err) => {
                              if (window.hideLoading) window.hideLoading();
                              if (window.showNotify) window.showNotify("Error Jaringan", err.message || err.toString(), "error");
                          });
                  });
              },
              
              deleteWFH(id) {
                  const token = localStorage.getItem('transkep_session_token'); 
                  const currentNip = this.s && this.s.user ? this.s.user.nip : '';
                  const confirmFn = window.showCustomConfirm || function(t, m, cb) {
                      if (confirm(`${t}\n\n${m}`)) cb();
                  };
                  confirmFn("Tarik Pengajuan", "Batalkan dan tarik pengajuan WFH ini?", () => {
                      if (window.showLoading) window.showLoading("Menarik data...");
                      const delPromise = (typeof CutiDataService !== 'undefined')
                          ? CutiDataService.deleteWfhLog(id, false, currentNip, token)
                          : new Promise((resolve, reject) => {
                              if (typeof google !== 'undefined' && google.script) {
                                  google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).deleteWfhLog(id, false, currentNip, token);
                              } else {
                                  resolve({ status: 'success', message: 'WFH ditarik [Demo]' });
                              }
                          });

                      delPromise
                          .then((res) => {
                              if (window.hideLoading) window.hideLoading();
                              if (res && res.status === 'success') {
                                  if (window.showNotify) window.showNotify("Ditarik", res.message, "success");
                                  const idx = this.s.wfhLogs.findIndex(l => String(l.id) === String(id));
                                  if (idx !== -1) this.s.wfhLogs.splice(idx, 1);
                                  if (typeof syncAllServerData === 'function') syncAllServerData(true);
                              } else { 
                                  if (window.showNotify) window.showNotify("Gagal Membatalkan", res ? res.message : "Gagal membatalkan WFH.", "error"); 
                              }
                          })
                          .catch((err) => {
                              if (window.hideLoading) window.hideLoading();
                              if (window.showNotify) window.showNotify("Error Jaringan", err.message || err.toString(), "error");
                          });
                  });
              }
          },
          mounted() {
              // TAHAP 43 & 222: Auto-close dropdown saat pengguna klik di luar container
              document.addEventListener('click', (e) => {
                  if (!e.target.closest('.dropdown-action-container')) {
                      this.activeDropdownId = null;
                  }
                  if (!e.target.closest('.pengajuan-lain-container')) {
                      this.isPengajuanLainOpen = false;
                  }
              });
          }
      }).mount('#vue-riwayat-permohonan');
  });

// --- Source: permohonan/js_permohonan_form.html ---
// =========================================================================
  // LOGIKA CLIENT-SIDE: FORM PENGAJUAN CUTI & BYPASS (VUE MIGRATED - TAHAP 5)
  // =========================================================================

  document.addEventListener("DOMContentLoaded", () => {
      const { createApp } = Vue;

      window.vmFormCuti = createApp({
          data() {
              return {
                  s: state, // Mengambil reference state global dari javascript.html
                  isBypassMode: false,
                  isSubmittingCuti: false,
                  isSubmittingCancel: false,
                  currentEditId: null,
                  form: {
                      bypassNip: '',
                      jenis: 'Tahunan',
                      mulai: '',
                      selesai: '',
                      alasan: '',
                      alamat: '',
                      plh: '',
                      atasan: '',
                      pejabat: ''
                  },
                  fileData: null,
                  fileName: null,
                  fileMimeType: null,
                  
                  // Variabel untuk Modal Pembatalan Cuti
                  cancelForm: { id: '', alasan: '' },

                  // FIX: Variabel untuk Searchable Dropdown Bypass & Picker Pejabat Cuti
                  bypassSearchQuery: '',
                  isBypassDropdownOpen: false,
                  bypassHighlightIdx: 0,
                  atasanSearchQuery: '',
                  isAtasanDropdownOpen: false,
                  atasanHighlightIdx: 0,
                  pejabatSearchQuery: '',
                  isPejabatDropdownOpen: false,
                  pejabatHighlightIdx: 0,
                  plhSearchQuery: '',
                  isPlhDropdownOpen: false,
                  plhHighlightIdx: 0
              };
          },
          computed: {
              targetUser() {
                  if (this.isBypassMode && this.form.bypassNip) {
                      return this.s.usersList.find(u => String(u.nip) === String(this.form.bypassNip));
                  }
                  return this.s.user;
              },
              cutiPreviewInfo() {
                  if (!this.form.mulai || !this.form.selesai) return null;
                  const calc = window.hitungHariKerjaCuti(this.form.mulai, this.form.selesai);
                  if (calc.invalidOrder) {
                      return {
                          isError: true,
                          durasi: 0,
                          holidayCount: 0,
                          holidayNames: '',
                          errorText: 'Tanggal selesai tidak boleh mendahului tanggal mulai pelaksanaan.'
                      };
                  }
                  const editObj = this.currentEditId && this.s && this.s.cutiLogs
                      ? this.s.cutiLogs.find(l => String(l.id) === String(this.currentEditId))
                      : null;
                  const sim = window.simulasiPotongCutiClient(this.targetUser, this.form.jenis, calc.durasi, editObj);
                  const yrs = sim.years || window.getActiveCutiYears(this.targetUser);
                  const holidayNames = (calc.skippedHolidays || []).map(h => h.date + ' (' + h.name + ')').join(', ');

                  if (!sim.valid) {
                      return {
                          isError: true,
                          durasi: calc.durasi,
                          holidayCount: calc.holidayCount,
                          holidayNames,
                          errorText: sim.errorMsg
                      };
                  }

                  let rincianSisa = '';
                  if (this.form.jenis === 'Tahunan' && sim.sN2_akhir !== undefined) {
                      rincianSisa = yrs[0] + ': ' + sim.sN2_akhir + ' | ' + yrs[1] + ': ' + sim.sN1_akhir + ' | ' + yrs[2] + ': ' + sim.sN_akhir;
                  }

                  return {
                      isError: false,
                      durasi: calc.durasi,
                      holidayCount: calc.holidayCount,
                      holidayNames,
                      sisaAkhir: sim.sisaAkhir,
                      rincianSisa,
                      hangusN2: sim.hangusN2 || 0,
                      batasTanpaN2: sim.batasTanpaN2 || 18,
                      hangusNBesar: sim.hangusNBesar || 0,
                      yearN2: yrs[0],
                      yearN1: yrs[1],
                      yearN: yrs[2]
                  };
              },
              // FIX: Logika filtering untuk kolom pencarian bypass & picker Atasan/Pejabat/Plh
              filteredBypassUsers() {
                  if (!this.s || !this.s.usersList) return [];
                  let users = this.s.usersList;
                  if (this.bypassSearchQuery) {
                      const q = this.bypassSearchQuery.toLowerCase().trim();
                      users = users.filter(u =>
                          String(u.nama || '').toLowerCase().includes(q) ||
                          String(u.jabatan || '').toLowerCase().includes(q) ||
                          String(u.nip || '').includes(q)
                      );
                  }
                  return users;
              },
              filteredAtasanOpts() {
                  return this.filterPersonPickerList((this.opsi && this.opsi.atasanOpts) || [], this.atasanSearchQuery);
              },
              filteredPejabatOpts() {
                  return this.filterPersonPickerList((this.opsi && this.opsi.pejabatOpts) || [], this.pejabatSearchQuery);
              },
              filteredPlhOpts() {
                  return this.filterPersonPickerList((this.opsi && this.opsi.plhOpts) || [], this.plhSearchQuery);
              },
              opsi() {
                  const u = this.targetUser;
                  if (!u) return { atasanOpts: [], pejabatOpts: [], plhOpts: [], adaPlh: false };

                  const j = u.jabatan.toLowerCase();
                  let atasanOpts = [];
                  let pejabatOpts = [];
                  let plhOpts = [];
                  let adaPlh = false;

                  const getPegawai = (keyword) => this.s.usersList.filter(x => x.nip !== u.nip && x.jabatan.toLowerCase().includes(keyword));

                  let ketua = getPegawai("ketua").find(x => x.jabatan.toLowerCase() === "ketua");
                  if (ketua && !this.isPegawaiAbsent(ketua.nip)) {
                      pejabatOpts.push(ketua);
                  } else {
                      adaPlh = true;
                      let wakil = getPegawai("wakil ketua").find(x => x.jabatan.toLowerCase() === "wakil ketua");
                      if (wakil && !this.isPegawaiAbsent(wakil.nip)) pejabatOpts.push(wakil);
                      else {
                          let hakims = getPegawai("hakim").filter(x => !this.isPegawaiAbsent(x.nip));
                          pejabatOpts.push(...hakims);
                      }
                  }

                  if (j === "ketua") { atasanOpts = this.s.usersList.filter(x => x.nip !== u.nip); }
                  else if (j.includes("wakil ketua") || j.includes("hakim") || (j.includes("panitera") && !j.includes("muda") && !j.includes("pengganti")) || j === "sekretaris") {
                      atasanOpts = [...pejabatOpts];
                  }
                  else if (j.includes("panitera muda") || j.includes("panitera pengganti") || j.includes("jurusita") || j.includes("juru sita")) {
                      let panitera = getPegawai("panitera").find(x => x.jabatan.toLowerCase() === "panitera");
                      if (panitera && !this.isPegawaiAbsent(panitera.nip)) { atasanOpts.push(panitera); }
                      else {
                          adaPlh = true;
                          let panmuds = getPegawai("panitera muda").filter(x => !this.isPegawaiAbsent(x.nip));
                          atasanOpts.push(...panmuds);
                      }
                  }
                  else if (j.includes("kepala sub bagian") || j.includes("kasubbag")) {
                      let sekretaris = getPegawai("sekretaris").find(x => x.jabatan.toLowerCase() === "sekretaris");
                      if (sekretaris && !this.isPegawaiAbsent(sekretaris.nip)) { atasanOpts.push(sekretaris); }
                      else {
                          adaPlh = true;
                          let kasubbags = getPegawai("kepala sub bagian").filter(x => !this.isPegawaiAbsent(x.nip));
                          if(kasubbags.length === 0) kasubbags = getPegawai("kasubbag").filter(x => !this.isPegawaiAbsent(x.nip));
                          atasanOpts.push(...kasubbags);
                      }
                  }
                  else {
                      let panmuds = getPegawai("panitera muda").filter(x => !this.isPegawaiAbsent(x.nip));
                      let kasubbags = getPegawai("kepala sub bagian").filter(x => !this.isPegawaiAbsent(x.nip));
                      if(kasubbags.length === 0) kasubbags = getPegawai("kasubbag").filter(x => !this.isPegawaiAbsent(x.nip));
                      atasanOpts.push(...panmuds); atasanOpts.push(...kasubbags);
                      let panitera = getPegawai("panitera").find(x => x.jabatan.toLowerCase() === "panitera");
                      if (panitera && !this.isPegawaiAbsent(panitera.nip)) atasanOpts.push(panitera);
                      let sekretaris = getPegawai("sekretaris").find(x => x.jabatan.toLowerCase() === "sekretaris");
                      if (sekretaris && !this.isPegawaiAbsent(sekretaris.nip)) atasanOpts.push(sekretaris);
                  }

                  atasanOpts = [...new Map(atasanOpts.map(item => [item.nip, item])).values()];
                  pejabatOpts = [...new Map(pejabatOpts.map(item => [item.nip, item])).values()];

                  let isPanitera = j === "panitera";
                  let isSekretaris = j === "sekretaris";

                  if (isPanitera) {
                       plhOpts = getPegawai("panitera muda").filter(x => !this.isPegawaiAbsent(x.nip));
                  } else if (isSekretaris) {
                       plhOpts = getPegawai("kepala sub bagian").filter(x => !this.isPegawaiAbsent(x.nip));
                       if(plhOpts.length === 0) plhOpts = getPegawai("kasubbag").filter(x => !this.isPegawaiAbsent(x.nip));
                  }

                  return { atasanOpts, pejabatOpts, plhOpts, adaPlh };
              }
          },
          watch: {
              bypassSearchQuery() {
                  this.bypassHighlightIdx = 0;
              },
              atasanSearchQuery() {
                  this.atasanHighlightIdx = 0;
              },
              pejabatSearchQuery() {
                  this.pejabatHighlightIdx = 0;
              },
              plhSearchQuery() {
                  this.plhHighlightIdx = 0;
              },
              'opsi.atasanOpts'(newVal) {
                  if (newVal.length === 1 && !this.form.atasan) {
                      this.form.atasan = newVal[0].nip;
                      this.atasanSearchQuery = this.formatPickerLabel(newVal[0]);
                  } else if (this.form.atasan && !this.isAtasanDropdownOpen) {
                      this.syncPersonPickerLabel('atasan');
                  }
              },
              'opsi.pejabatOpts'(newVal) {
                  if (newVal.length === 1 && !this.form.pejabat) {
                      this.form.pejabat = newVal[0].nip;
                      this.pejabatSearchQuery = this.formatPickerLabel(newVal[0]);
                  } else if (this.form.pejabat && !this.isPejabatDropdownOpen) {
                      this.syncPersonPickerLabel('pejabat');
                  }
              },
              'opsi.plhOpts'(newVal) {
                  if (!newVal || newVal.length === 0) {
                      this.form.plh = '';
                      this.plhSearchQuery = '';
                      this.isPlhDropdownOpen = false;
                  } else if (this.form.plh && !this.isPlhDropdownOpen) {
                      this.syncPersonPickerLabel('plh');
                  }
              },
              'form.atasan'() {
                  if (!this.isAtasanDropdownOpen) this.syncPersonPickerLabel('atasan');
              },
              'form.pejabat'() {
                  if (!this.isPejabatDropdownOpen) this.syncPersonPickerLabel('pejabat');
              },
              'form.plh'() {
                  if (!this.isPlhDropdownOpen) this.syncPersonPickerLabel('plh');
              },
              targetUser(newVal) {
                  if (newVal && !this.currentEditId) this.form.alamat = newVal.alamat || '';
                  else if (!newVal) this.form.alamat = '';
              }
          },
          methods: {
              formatPickerLabel(u) {
                  if (!u) return '';
                  return u.nama + (u.jabatan ? ' (' + u.jabatan + ')' : '');
              },
              filterPersonPickerList(list, query) {
                  const arr = Array.isArray(list) ? list : [];
                  const q = String(query || '').toLowerCase().trim();
                  if (!q) return arr;
                  return arr.filter(u =>
                      String(u.nama || '').toLowerCase().includes(q) ||
                      String(u.jabatan || '').toLowerCase().includes(q) ||
                      String(u.nip || '').includes(q)
                  );
              },
              getPickerConfig(kind) {
                  if (kind === 'atasan') {
                      return {
                          formKey: 'atasan',
                          queryKey: 'atasanSearchQuery',
                          openKey: 'isAtasanDropdownOpen',
                          idxKey: 'atasanHighlightIdx',
                          refName: 'atasanSearchInput',
                          list: (this.opsi && this.opsi.atasanOpts) || [],
                          filtered: this.filteredAtasanOpts || []
                      };
                  }
                  if (kind === 'pejabat') {
                      return {
                          formKey: 'pejabat',
                          queryKey: 'pejabatSearchQuery',
                          openKey: 'isPejabatDropdownOpen',
                          idxKey: 'pejabatHighlightIdx',
                          refName: 'pejabatSearchInput',
                          list: (this.opsi && this.opsi.pejabatOpts) || [],
                          filtered: this.filteredPejabatOpts || []
                      };
                  }
                  return {
                      formKey: 'plh',
                      queryKey: 'plhSearchQuery',
                      openKey: 'isPlhDropdownOpen',
                      idxKey: 'plhHighlightIdx',
                      refName: 'plhSearchInput',
                      list: (this.opsi && this.opsi.plhOpts) || [],
                      filtered: this.filteredPlhOpts || []
                  };
              },
              syncPersonPickerLabel(kind) {
                  const cfg = this.getPickerConfig(kind);
                  const nipVal = String(this.form[cfg.formKey] || '').trim();
                  if (!nipVal) {
                      this[cfg.queryKey] = '';
                      return;
                  }
                  const found = cfg.list.find(x => String(x.nip) === nipVal) ||
                      ((this.s && this.s.usersList) ? this.s.usersList.find(x => String(x.nip) === nipVal) : null);
                  if (found) this[cfg.queryKey] = this.formatPickerLabel(found);
              },
              syncSingleOpsiDefaults() {
                  const o = this.opsi || {};
                  if (Array.isArray(o.atasanOpts) && o.atasanOpts.length === 1 && !this.form.atasan) {
                      this.form.atasan = o.atasanOpts[0].nip;
                      this.atasanSearchQuery = this.formatPickerLabel(o.atasanOpts[0]);
                  }
                  if (Array.isArray(o.pejabatOpts) && o.pejabatOpts.length === 1 && !this.form.pejabat) {
                      this.form.pejabat = o.pejabatOpts[0].nip;
                      this.pejabatSearchQuery = this.formatPickerLabel(o.pejabatOpts[0]);
                  }
              },
              // FIX: Fungsi interaksi Searchable Dropdown Bypass + Arrow/Enter Keyboard
              openBypassDropdown() {
                  this.isBypassDropdownOpen = true;
                  this.bypassHighlightIdx = 0;
                  // Jika pengguna ingin mencari orang lain, kosongkan query tapi simpan NIP lama sementara
                  if (this.form.bypassNip !== '') {
                      this.bypassSearchQuery = '';
                  }
              },
              onBypassSearchInput() {
                  this.isBypassDropdownOpen = true;
                  this.bypassHighlightIdx = 0;
              },
              moveBypassHighlight(step) {
                  this.isBypassDropdownOpen = true;
                  const list = this.filteredBypassUsers || [];
                  if (list.length === 0) {
                      this.bypassHighlightIdx = 0;
                      return;
                  }
                  let next = Number(this.bypassHighlightIdx || 0) + Number(step || 0);
                  if (next < 0) next = list.length - 1;
                  if (next >= list.length) next = 0;
                  this.bypassHighlightIdx = next;
              },
              confirmBypassEnter() {
                  const list = this.filteredBypassUsers || [];
                  if (list.length === 0) return;
                  const idx = Math.max(0, Math.min(Number(this.bypassHighlightIdx || 0), list.length - 1));
                  this.selectBypassUser(list[idx]);
                  if (this.$refs && this.$refs.bypassSearchInput && typeof this.$refs.bypassSearchInput.blur === 'function') {
                      this.$refs.bypassSearchInput.blur();
                  }
              },
              closeBypassDropdown() {
                  setTimeout(() => {
                      this.isBypassDropdownOpen = false;
                      // Kembalikan nama ke input jika tidak jadi mengganti
                      if (this.form.bypassNip) {
                          const u = this.s.usersList.find(x => String(x.nip) === String(this.form.bypassNip));
                          if (u) this.bypassSearchQuery = u.nama;
                      } else {
                          this.bypassSearchQuery = '';
                      }
                  }, 200);
              },
              selectBypassUser(user) {
                  this.form.bypassNip = user.nip;
                  this.bypassSearchQuery = user.nama;
                  this.isBypassDropdownOpen = false;
                  this.bypassHighlightIdx = 0;
                  this.form.atasan = '';
                  this.form.pejabat = '';
                  this.form.plh = '';
                  this.atasanSearchQuery = '';
                  this.pejabatSearchQuery = '';
                  this.plhSearchQuery = '';
                  this.isAtasanDropdownOpen = false;
                  this.isPejabatDropdownOpen = false;
                  this.isPlhDropdownOpen = false;
                  if (typeof this.$nextTick === 'function') {
                      this.$nextTick(() => this.syncSingleOpsiDefaults());
                  } else {
                      this.syncSingleOpsiDefaults();
                  }
              },
              clearBypassSearch() {
                  this.form.bypassNip = '';
                  this.bypassSearchQuery = '';
                  this.bypassHighlightIdx = 0;
                  this.isBypassDropdownOpen = true;
                  if (this.$refs && this.$refs.bypassSearchInput) this.$refs.bypassSearchInput.focus();
              },
              // Searchable + Arrow/Enter helpers untuk Atasan Langsung, Pejabat Berwenang, & Plh
              openPersonPicker(kind) {
                  const cfg = this.getPickerConfig(kind);
                  this[cfg.openKey] = true;
                  this[cfg.idxKey] = 0;
                  if (this.form[cfg.formKey]) {
                      this[cfg.queryKey] = '';
                  }
              },
              onPersonPickerInput(kind) {
                  const cfg = this.getPickerConfig(kind);
                  this[cfg.openKey] = true;
                  this[cfg.idxKey] = 0;
              },
              movePersonPickerHighlight(kind, step) {
                  const cfg = this.getPickerConfig(kind);
                  this[cfg.openKey] = true;
                  const list = cfg.filtered || [];
                  if (list.length === 0) {
                      this[cfg.idxKey] = 0;
                      return;
                  }
                  let next = Number(this[cfg.idxKey] || 0) + Number(step || 0);
                  if (next < 0) next = list.length - 1;
                  if (next >= list.length) next = 0;
                  this[cfg.idxKey] = next;
              },
              confirmPersonPickerEnter(kind) {
                  const cfg = this.getPickerConfig(kind);
                  const list = cfg.filtered || [];
                  if (list.length === 0) return;
                  const idx = Math.max(0, Math.min(Number(this[cfg.idxKey] || 0), list.length - 1));
                  this.selectPersonPicker(kind, list[idx]);
                  if (this.$refs && this.$refs[cfg.refName] && typeof this.$refs[cfg.refName].blur === 'function') {
                      this.$refs[cfg.refName].blur();
                  }
              },
              selectPersonPicker(kind, user) {
                  const cfg = this.getPickerConfig(kind);
                  this.form[cfg.formKey] = user ? user.nip : '';
                  this[cfg.queryKey] = this.formatPickerLabel(user);
                  this[cfg.openKey] = false;
                  this[cfg.idxKey] = 0;
              },
              closePersonPicker(kind) {
                  const cfg = this.getPickerConfig(kind);
                  setTimeout(() => {
                      this[cfg.openKey] = false;
                      this.syncPersonPickerLabel(kind);
                  }, 200);
              },
              clearPersonPicker(kind) {
                  const cfg = this.getPickerConfig(kind);
                  this.form[cfg.formKey] = '';
                  this[cfg.queryKey] = '';
                  this[cfg.idxKey] = 0;
                  this[cfg.openKey] = true;
                  if (this.$refs && this.$refs[cfg.refName] && typeof this.$refs[cfg.refName].focus === 'function') {
                      this.$refs[cfg.refName].focus();
                  }
              },

              isPegawaiAbsent(nip) {
                  const today = new Date();
                  today.setHours(0,0,0,0);
                  return this.s.cutiLogs.some(log => {
                      if (String(log.nip) === String(nip) && log.status === 'Disetujui') {
                          const start = new Date(log.tgl_mulai);
                          start.setHours(0,0,0,0);
                          const end = new Date(log.tgl_selesai);
                          end.setHours(0,0,0,0);
                          return today >= start && today <= end;
                      }
                      return false;
                  });
              },
              resetForm() {
                  this.form = { bypassNip: '', jenis: 'Tahunan', mulai: '', selesai: '', alasan: '', alamat: '', plh: '', atasan: '', pejabat: '' };
                  this.fileData = null; this.fileName = null; this.fileMimeType = null;
                  
                  // Reset search bypass & picker pejabat
                  this.bypassSearchQuery = '';
                  this.isBypassDropdownOpen = false;
                  this.bypassHighlightIdx = 0;
                  this.atasanSearchQuery = '';
                  this.isAtasanDropdownOpen = false;
                  this.atasanHighlightIdx = 0;
                  this.pejabatSearchQuery = '';
                  this.isPejabatDropdownOpen = false;
                  this.pejabatHighlightIdx = 0;
                  this.plhSearchQuery = '';
                  this.isPlhDropdownOpen = false;
                  this.plhHighlightIdx = 0;

                  const fileInput = document.getElementById('cutiBukti');
                  if (fileInput) fileInput.value = '';
              },
              handleFileUpload(e) {
                  const file = e.target.files[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) { 
                      if(window.showNotify) window.showNotify("File Besar", "Maksimal 2MB.", "error"); 
                      e.target.value = ''; return; 
                  }
                  if(window.showLoading) window.showLoading("Membaca dokumen lampiran...");
                  const readPromise = (typeof CutiDataService !== 'undefined')
                      ? CutiDataService.readFileAsBase64(file)
                      : new Promise((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = () => resolve({ fileData: reader.result.split(',')[1], fileName: file.name, fileMimeType: file.type });
                          reader.onerror = reject;
                          reader.readAsDataURL(file);
                      });

                  readPromise
                      .then((res) => {
                          this.fileData = res.fileData;
                          this.fileName = res.fileName;
                          this.fileMimeType = res.fileMimeType;
                          if(window.hideLoading) window.hideLoading();
                      })
                      .catch((err) => {
                          if(window.hideLoading) window.hideLoading();
                          if(window.showNotify) window.showNotify("Error", "Gagal memproses file: " + (err.message || String(err)), "error");
                      });
              },
              openModal(isBypass = false, editLog = null) {
                  if (!this.s || !this.s.user) {
                      if(window.showNotify) window.showNotify("Sistem Memuat", "Silakan tunggu, data belum siap.", "error"); return;
                  }

                  this.resetForm();
                  this.isBypassMode = isBypass;
                  
                  if (editLog) {
                      this.currentEditId = editLog.id;
                      this.form.jenis = editLog.jenis;
                      this.form.mulai = editLog.tgl_mulai;
                      this.form.selesai = editLog.tgl_selesai;
                      this.form.alasan = editLog.alasan;
                      this.form.alamat = editLog.alamat;
                      
                      setTimeout(() => {
                         this.form.atasan = editLog.atasan_nip;
                         this.form.pejabat = editLog.pejabat_nip;
                         if(editLog.plh_nip) this.form.plh = editLog.plh_nip;
                         this.syncPersonPickerLabel('atasan');
                         this.syncPersonPickerLabel('pejabat');
                         this.syncPersonPickerLabel('plh');
                      }, 50); 
                  } else {
                      this.currentEditId = null;
                      if (!isBypass && this.s.user) this.form.alamat = this.s.user.alamat || "";
                      if (isBypass) {
                          setTimeout(() => {
                              if (this.$refs && this.$refs.bypassSearchInput && typeof this.$refs.bypassSearchInput.focus === 'function') {
                                  this.$refs.bypassSearchInput.focus();
                              }
                          }, 60);
                      }
                  }

                  const modal = document.getElementById('modalFormCuti');
                  if (modal) {
                      if (modal.parentNode !== document.body) document.body.appendChild(modal);
                      modal.classList.remove('hidden');
                      setTimeout(() => { if (modal.firstElementChild) modal.firstElementChild.classList.remove('scale-95'); }, 10);
                  }
              },
              closeModal() {
                  const modal = document.getElementById('modalFormCuti');
                  if (modal) {
                      if (modal.firstElementChild) modal.firstElementChild.classList.add('scale-95');
                      setTimeout(() => { modal.classList.add('hidden'); }, 200);
                  }
              },
              submitCuti() {
                  if (this.isSubmittingCuti) return;
                  if(!this.s.user) { if(window.showNotify) window.showNotify("Error Sesi", "Harap login ulang", "error"); return; }
                  
                  let isEditMode = (this.currentEditId !== null);
                  if (this.form.jenis !== 'Tahunan' && !isEditMode && !this.fileData) {
                      if(window.showNotify) window.showNotify("Validasi", "Bukti dukung wajib dilampirkan!", "error"); return;
                  }

                  let finalNip = this.s.user.nip;
                  if (this.isBypassMode) {
                      finalNip = this.form.bypassNip;
                      if (!finalNip) { if(window.showNotify) window.showNotify("Validasi", "Pilih pegawai pemohon terlebih dahulu!", "error"); return; }
                  }
                  if (!this.form.atasan) {
                      if (window.showNotify) window.showNotify("Validasi", "Pilih Atasan Langsung terlebih dahulu!", "error");
                      return;
                  }
                  if (!this.form.pejabat) {
                      if (window.showNotify) window.showNotify("Validasi", "Pilih Pejabat Berwenang terlebih dahulu!", "error");
                      return;
                  }

                  const payload = {
                      id: this.currentEditId, nip: finalNip, jenis: this.form.jenis,
                      tgl_mulai: this.form.mulai, tgl_selesai: this.form.selesai, alasan: this.form.alasan,
                      alamat: this.form.alamat, atasan_nip: this.form.atasan, pejabat_nip: this.form.pejabat,
                      plh_nip: this.opsi.plhOpts.length > 0 ? this.form.plh : "",
                      fileData: this.fileData, fileName: this.fileName, fileMimeType: this.fileMimeType
                  };

                  const calc = window.hitungHariKerjaCuti(payload.tgl_mulai, payload.tgl_selesai);
                  if (calc.invalidOrder) {
                     if(window.showNotify) window.showNotify("Tanggal Invalid", "Selesai pelaksanaan tidak boleh sebelum tanggal mulai.", "error"); return;
                  }
                  const durasi = calc.durasi;
                  if (payload.jenis !== 'Dinas Luar' && durasi <= 0) {
                     if(window.showNotify) window.showNotify("0 Hari Kerja Efektif", "Rentang tanggal yang dipilih seluruhnya akhir pekan atau Hari Libur Nasional / Cuti Bersama SKB.", "warning"); return;
                  }

                  const newStart = window.parseLocalYmdCuti(payload.tgl_mulai); newStart.setHours(0,0,0,0);
                  const newEnd = window.parseLocalYmdCuti(payload.tgl_selesai); newEnd.setHours(0,0,0,0);

                  const isOverlap = this.s.cutiLogs.some(log => {
                      if (String(log.nip) === String(payload.nip) && log.status !== 'Ditolak' && log.status !== 'DIBATALKAN' && String(log.id) !== String(payload.id)) {
                          const existingStart = window.parseLocalYmdCuti(log.tgl_mulai);
                          const existingEnd = window.parseLocalYmdCuti(log.tgl_selesai);
                          if (!existingStart || !existingEnd) return false;
                          existingStart.setHours(0,0,0,0);
                          existingEnd.setHours(0,0,0,0);
                          return (newStart <= existingEnd && newEnd >= existingStart);
                      }
                      return false;
                  });

                  if (isOverlap) {
                      if(window.showNotify) window.showNotify("Tanggal Bentrok", "Pengajuan gagal! Anda (atau pegawai ini) sudah memiliki izin/cuti yang aktif pada rentang tanggal tersebut.", "warning"); return;
                  }

                  let tUser = this.targetUser;
                  let editLogObj = payload.id ? this.s.cutiLogs.find(l => String(l.id) === String(payload.id)) : null;
                  const sim = window.simulasiPotongCutiClient(tUser, payload.jenis, durasi, editLogObj);
                  if (tUser && !sim.valid) {
                      if(window.showNotify) window.showNotify("Saldo Habis/Kurang", sim.errorMsg, "error"); return;
                  }

                  this.isSubmittingCuti = true;
                  if(window.showLoading) window.showLoading("Memverifikasi ketersediaan Pejabat...");
                  const token = localStorage.getItem('transkep_session_token');
                  const currentNip = this.s.user.nip;

                  const routingPromise = (typeof CutiDataService !== 'undefined')
                      ? CutiDataService.getSmartRouting(payload.atasan_nip, payload.pejabat_nip, payload.tgl_mulai, payload.tgl_selesai, currentNip, token)
                      : new Promise((resolve, reject) => {
                          if (typeof google !== 'undefined' && google.script) {
                              google.script.run
                                  .withSuccessHandler(resolve)
                                  .withFailureHandler(reject)
                                  .getSmartRouting(payload.atasan_nip, payload.pejabat_nip, payload.tgl_mulai, payload.tgl_selesai, currentNip, token);
                          } else {
                              resolve({ status: 'success', data: { atasan_nip: payload.atasan_nip, pejabat_nip: payload.pejabat_nip, pesan: '' } });
                          }
                      });

                  routingPromise
                      .then((routeRes) => {
                          if (routeRes && routeRes.status === 'success') {
                              payload.atasan_nip = routeRes.data.atasan_nip; payload.pejabat_nip = routeRes.data.pejabat_nip;
                              let routingMsg = routeRes.data.pesan;
                              
                              // OPTIMISTIC UI TAHAP 4 (0ms Update & Auto-Rollback)
                              if(window.hideLoading) window.hideLoading();
                              this.closeModal();
                              const backupCutiLogs = JSON.parse(JSON.stringify(this.s.cutiLogs || []));
                              const backupUser = JSON.parse(JSON.stringify(this.s.user || {}));
                              const backupUsersList = this.s.usersList ? JSON.parse(JSON.stringify(this.s.usersList)) : null;

                              const durasiNumber = Number(durasi || 1);
                              const tempOptId = payload.id || ('CUTI-OPT-' + Date.now());

                              if (payload.id) {
                                  const existIdx = this.s.cutiLogs.findIndex(l => String(l.id) === String(payload.id));
                                  if (existIdx > -1) {
                                      this.s.cutiLogs[existIdx].jenis = payload.jenis; this.s.cutiLogs[existIdx].tgl_mulai = payload.tgl_mulai;
                                      this.s.cutiLogs[existIdx].tgl_selesai = payload.tgl_selesai; this.s.cutiLogs[existIdx].alasan = payload.alasan;
                                      this.s.cutiLogs[existIdx].alamat = payload.alamat; this.s.cutiLogs[existIdx].atasan_nip = payload.atasan_nip;
                                      this.s.cutiLogs[existIdx].pejabat_nip = payload.pejabat_nip; this.s.cutiLogs[existIdx].plh_nip = payload.plh_nip;
                                      this.s.cutiLogs[existIdx].sisa_cuti = durasiNumber;
                                  }
                              } else {
                                  const targetPegawai = (String(payload.nip) === String(this.s.user.nip)) ? this.s.user : (this.s.usersList ? this.s.usersList.find(u => String(u.nip) === String(payload.nip)) : null);
                                  if (targetPegawai && payload.jenis !== 'Dinas Luar' && payload.jenis !== 'CLTN') {
                                      window.terapkanPotongCutiClient(targetPegawai, payload.jenis, sim, durasiNumber);
                                      if (this.s.usersList && targetPegawai.nip) {
                                          const uIdx = this.s.usersList.findIndex(u => String(u.nip) === String(targetPegawai.nip));
                                          if (uIdx !== -1) this.s.usersList[uIdx] = Object.assign({}, targetPegawai);
                                      }
                                  }

                                  const optHistObj = {
                                      y24: sim.potongN2 || 0,
                                      y25: sim.potongN1 || 0,
                                      y26: sim.potongN || 0,
                                      hangus_n2: sim.hangusN2 || 0,
                                      hangus_n_besar: sim.hangusNBesar || 0,
                                      year_n: (sim.years && sim.years[2]) || new Date().getFullYear(),
                                      dur: durasiNumber
                                  };
                                  const optimisticLog = {
                                      id: tempOptId, tgl_pengajuan: new Date().toLocaleDateString('id-ID'), nip: payload.nip,
                                      jenis: payload.jenis, tgl_mulai: payload.tgl_mulai, tgl_selesai: payload.tgl_selesai,
                                      alasan: payload.alasan, status: (payload.jenis === 'Dinas Luar' ? 'Disetujui' : 'Menunggu'),
                                      status_atasan: (payload.jenis === 'Dinas Luar' ? 'Disetujui' : 'Menunggu'),
                                      status_pejabat: (payload.jenis === 'Dinas Luar' ? 'Disetujui' : 'Menunggu'),
                                      atasan_nip: payload.atasan_nip, pejabat_nip: payload.pejabat_nip, sisa_cuti: durasiNumber,
                                      alamat: payload.alamat, plh_nip: payload.plh_nip, history: JSON.stringify(optHistObj), isOptimistic: true
                                  };
                                  if (this.s && this.s.cutiLogs) this.s.cutiLogs.unshift(optimisticLog);
                              }

                              if(window.showNotify) {
                                  window.showNotify("Pengajuan Dikirim 🚀", payload.id ? "Perubahan usulan dicatat (0ms)." : "Usulan cuti berhasil dicatat (0ms) & sedang disinkronkan ke server.", "success");
                              }

                              const savePromise = (typeof CutiDataService !== 'undefined')
                                  ? (payload.id ? CutiDataService.updateCutiLog(payload, currentNip, token) : CutiDataService.addCutiLog(payload, currentNip, token))
                                  : new Promise((resolve, reject) => {
                                      if (typeof google !== 'undefined' && google.script) {
                                          const runner = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
                                          if (payload.id) runner.updateCutiLog(payload, currentNip, token);
                                          else runner.addCutiLog(payload, currentNip, token);
                                      } else {
                                          resolve({ status: 'success', message: 'Data cuti tersimpan [Demo]', data: { id: 'CUTI-DEMO-' + Date.now(), tgl_pengajuan: new Date().toISOString(), status: 'Menunggu', durasi: durasiNumber } });
                                      }
                                  });

                              return savePromise.then((res) => {
                                  if (res && res.status === 'success') {
                                      const esc = window.escHtml || (v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])));
                                      if(routingMsg) window.showNotify("Berhasil Disimpan", esc(res.message) + "<br><br><span class='text-[10px] text-amber-400'>Info Pengalihan:</span><br><span class='text-[10px] leading-relaxed'>" + esc(routingMsg) + "</span>", "success");
                                      else window.showNotify("Berhasil Disimpan", res.message, "success");
                                      
                                      if (res.data) {
                                          if (payload.id) {
                                              // Pulihkan saldo baseline lalu terapkan history resmi dari server
                                              this.s.user = JSON.parse(JSON.stringify(backupUser));
                                              if (backupUsersList) this.s.usersList = JSON.parse(JSON.stringify(backupUsersList));
                                              const oldRec = backupCutiLogs.find(l => String(l.id) === String(payload.id));
                                              const targetPegawai = (String(payload.nip) === String(this.s.user.nip)) ? this.s.user : (this.s.usersList ? this.s.usersList.find(u => String(u.nip) === String(payload.nip)) : null);
                                              if (targetPegawai) {
                                                  if (oldRec) window.terapkanRefundCutiClient(targetPegawai, oldRec);
                                                  window.terapkanPotongCutiClient(targetPegawai, payload.jenis, res.data.history, Number(res.data.durasi || durasi));
                                                  if (this.s.usersList && targetPegawai.nip) {
                                                      const uIdx = this.s.usersList.findIndex(u => String(u.nip) === String(targetPegawai.nip));
                                                      if (uIdx !== -1) this.s.usersList[uIdx] = Object.assign({}, targetPegawai);
                                                  }
                                              }
                                              const existIdx = this.s.cutiLogs.findIndex(l => String(l.id) === String(payload.id));
                                              if (existIdx > -1) {
                                                  this.s.cutiLogs[existIdx].jenis = payload.jenis; this.s.cutiLogs[existIdx].tgl_mulai = payload.tgl_mulai;
                                                  this.s.cutiLogs[existIdx].tgl_selesai = payload.tgl_selesai; this.s.cutiLogs[existIdx].alasan = payload.alasan;
                                                  this.s.cutiLogs[existIdx].alamat = payload.alamat; this.s.cutiLogs[existIdx].atasan_nip = payload.atasan_nip;
                                                  this.s.cutiLogs[existIdx].pejabat_nip = payload.pejabat_nip; this.s.cutiLogs[existIdx].plh_nip = payload.plh_nip;
                                                  this.s.cutiLogs[existIdx].sisa_cuti = Number(res.data.durasi || durasi);
                                                  this.s.cutiLogs[existIdx].history = res.data.history;
                                                  if (res.data.fileUrl) this.s.cutiLogs[existIdx].bukti_url = res.data.fileUrl;
                                              }
                                          } else {
                                               // Pulihkan baseline pra-optimistic agar tidak terpotong ganda, lalu terapkan history resmi server
                                               this.s.user = JSON.parse(JSON.stringify(backupUser));
                                               if (backupUsersList) this.s.usersList = JSON.parse(JSON.stringify(backupUsersList));
                                               const durasiServer = Number(res.data.durasi || durasi || 0);
                                               const targetPegawai = (String(payload.nip) === String(this.s.user.nip)) ? this.s.user : (this.s.usersList ? this.s.usersList.find(u => String(u.nip) === String(payload.nip)) : null);
                                               if (targetPegawai && payload.jenis !== 'Dinas Luar' && payload.jenis !== 'CLTN') {
                                                   window.terapkanPotongCutiClient(targetPegawai, payload.jenis, res.data.history, durasiServer);
                                                   if (this.s.usersList && targetPegawai.nip) {
                                                       const uIdx = this.s.usersList.findIndex(u => String(u.nip) === String(targetPegawai.nip));
                                                       if (uIdx !== -1) this.s.usersList[uIdx] = Object.assign({}, targetPegawai);
                                                   }
                                               }

                                               const logVirtual = {
                                                   id: res.data.id, tgl_pengajuan: res.data.tgl_pengajuan, nip: payload.nip,
                                                   jenis: payload.jenis, tgl_mulai: payload.tgl_mulai, tgl_selesai: payload.tgl_selesai,
                                                   alasan: payload.alasan, status: res.data.status, status_atasan: res.data.status,
                                                   atasan_nip: payload.atasan_nip, pejabat_nip: payload.pejabat_nip, sisa_cuti: durasiServer,
                                                   status_pejabat: res.data.status, alamat: payload.alamat, history: res.data.history, bukti_url: res.data.fileUrl,
                                                   plh_nip: payload.plh_nip
                                               };
                                               if (this.s && this.s.cutiLogs) {
                                                   const optIdx = this.s.cutiLogs.findIndex(l => l.id === tempOptId);
                                                   if (optIdx !== -1) this.s.cutiLogs.splice(optIdx, 1, logVirtual);
                                                   else this.s.cutiLogs.unshift(logVirtual);
                                               }
                                           }
                                           if (typeof syncAllServerData === 'function') {
                                               syncAllServerData(true);
                                           } else if (typeof syncBackgroundData === 'function') {
                                               syncBackgroundData();
                                           }
                                      }
                                  } else {
                                      this.s.cutiLogs = backupCutiLogs;
                                      this.s.user = backupUser;
                                      if (backupUsersList) this.s.usersList = backupUsersList;
                                      if(window.showNotify) window.showNotify("Gagal", res ? res.message : "Gagal menyimpan cuti.", "error");
                                  }
                              }).catch((errSave) => {
                                  this.s.cutiLogs = backupCutiLogs;
                                  this.s.user = backupUser;
                                  if (backupUsersList) this.s.usersList = backupUsersList;
                                  throw errSave;
                              });
                          } else {
                              if(window.hideLoading) window.hideLoading();
                              if(window.showNotify) window.showNotify("Error Routing", routeRes ? routeRes.message : "Error routing pejabat.", "error");
                          }
                      })
                      .catch((err) => {
                          if(window.hideLoading) window.hideLoading();
                          if(window.showNotify) window.showNotify("Error Koneksi", "Gagal memproses pengajuan cuti: " + (err.message || err.toString()), "error");
                      })
                      .finally(() => {
                          this.isSubmittingCuti = false;
                      });
              },
              
              // ===============================================
              // FUNGSI MODAL PEMBATALAN CUTI
              // ===============================================
              openCancelModal(id) {
                  this.cancelForm.id = id;
                  this.cancelForm.alasan = '';
                  const modal = document.getElementById('modalCancelCuti');
                  if (modal) {
                      if (modal.parentNode !== document.body) document.body.appendChild(modal);
                      modal.classList.remove('hidden');
                      setTimeout(() => { if(modal.firstElementChild) modal.firstElementChild.classList.remove('scale-95'); }, 10);
                  }
              },
              closeCancelModal() {
                  const modal = document.getElementById('modalCancelCuti');
                  if (modal) {
                      if(modal.firstElementChild) modal.firstElementChild.classList.add('scale-95');
                      setTimeout(() => { modal.classList.add('hidden'); }, 200);
                  }
              },
              submitCancelCuti() {
                  if (this.isSubmittingCancel) return;
                  const id = this.cancelForm.id;
                  const alasanBatal = this.cancelForm.alasan;
                  
                  if (!alasanBatal.trim()) { 
                      if(window.showNotify) window.showNotify("Validasi", "Alasan pembatalan wajib diisi!", "error"); 
                      return; 
                  }

                  this.isSubmittingCancel = true;
                  const token = localStorage.getItem('transkep_session_token');
                  const currentNip = this.s && this.s.user ? this.s.user.nip : '';
                  if(window.showLoading) window.showLoading("Mengajukan pembatalan ke Pejabat...");
                  
                  const cancelPromise = (typeof CutiDataService !== 'undefined')
                      ? CutiDataService.requestCancelCuti(id, alasanBatal, currentNip, token)
                      : new Promise((resolve, reject) => {
                          if (typeof google !== 'undefined' && google.script) {
                              google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).requestCancelCuti(id, alasanBatal, currentNip, token);
                          } else {
                              resolve({ status: 'success', message: 'Usulan pembatalan terkirim [Demo]' });
                          }
                      });

                  cancelPromise
                    .then((res) => {
                        if(window.hideLoading) window.hideLoading();
                        this.closeCancelModal();
                        if (res && res.status === 'success') {
                            if(window.showNotify) window.showNotify("Berhasil Diajukan", "Usulan pembatalan menunggu persetujuan Pejabat.", "success");
                            if (this.s && this.s.cutiLogs) {
                                const logIndex = this.s.cutiLogs.findIndex(l => String(l.id) === String(id));
                                if (logIndex !== -1) {
                                    this.s.cutiLogs[logIndex].status = 'Menunggu Pembatalan';
                                    this.s.cutiLogs[logIndex].alasan += "\n\n[USULAN PEMBATALAN]: " + alasanBatal;
                                }
                            }
                        } else { 
                            if(window.showNotify) window.showNotify("Gagal", res ? res.message : "Gagal membatalkan.", "error"); 
                        }
                    })
                    .catch((err) => { 
                        if(window.hideLoading) window.hideLoading(); 
                        if(window.showNotify) window.showNotify("Error", err.message || err.toString(), "error"); 
                    })
                    .finally(() => {
                        this.isSubmittingCancel = false;
                    });
              }
          }
      }).mount('#vue-form-cuti-wrapper');

      // ---------------------------------------------------------
      // BRIDGING KE TOMBOL VANILLA HTML
      // ---------------------------------------------------------
      window.openFormCutiModal = function(isBypass = false) {
          if (window.vmFormCuti) window.vmFormCuti.openModal(isBypass, null);
      };
      
      window.closeFormCutiModal = function() {
          if (window.vmFormCuti) window.vmFormCuti.closeModal();
      };
      
      window.openCancelModal = function(id) {
          if (window.vmFormCuti) window.vmFormCuti.openCancelModal(id);
      };
  });

// Logika Cetak Cuti dipisahkan ke js/cetak/cetak_cuti.js
