// ==========================================
// FILE: pegawai.js (TRANSKEP Modular)
// ENGINE: TRANSKEP Core v1.0.0
// ==========================================

// --- Source: pegawai/js_manajemen_pegawai.html ---
// ==========================================
  // TRANSKEP: VUE JS COMPONENT - MODUL PEGAWAI
  // ==========================================

  document.addEventListener("DOMContentLoaded", () => {
    window.vmPegawai = Vue.createApp({
      data() {
        return {
          searchPegawai: "",
          expandedPegawai: [],
          visiblePasswords: [],
          showModalPegawai: false,
          isSubmittingPegawai: false,
          modalPegMode: 'add',
          formPegawai: this.getEmptyForm(),
          showModalAntrean: false,
          antreanResetList: [],
          avatarsMap: {},
          showModalBulkFoto: false,
          bulkFotoQueue: [],
          isProcessingBulkFoto: false,
          isUploadingBulkFoto: false,
          bulkUploadProgress: { done: 0, total: 0 },
          isDraggingBulkFoto: false,
          formAvatarPreview: "",
          formAvatarWidth: 240,
          formAvatarHeight: 328,
          formAvatarRemoved: false,
          formAvatarChanged: false,
          ttdStatusMap: {},
          isTtdListLoading: false,
          globalCutiTtdMode: 'wet',
          isUpdatingTtdMode: false,
          formTtdPreview: "",
          formTtdScalePct: 100,
          formTtdOffsetYPx: -8,
          formTtdRemoveBg: true,
          formTtdChanged: false,
          formTtdRemoved: false,
          formTtdMetaChanged: false,
          formTtdLoading: false,
          showModalBulkTtd: false,
          bulkTtdQueue: [],
          bulkTtdRemoveBg: true,
          isProcessingBulkTtd: false,
          isUploadingBulkTtd: false,
          bulkTtdProgress: { done: 0, total: 0 },
          isDraggingBulkTtd: false,
          hasStempelDinas: false,
          stempelMeta: { scale_pct: 100, offset_x_px: -58, offset_y_px: -18, opacity_pct: 85, updated_at: '' },
          showModalStempel: false,
          isLoadingStempel: false,
          isSavingStempel: false,
          isDeletingStempel: false,
          isDraggingStempel: false,
          formStempelPreview: "",
          formStempelScalePct: 100,
          formStempelOffsetXPx: -58,
          formStempelOffsetYPx: -18,
          formStempelOpacityPct: 85,
          formStempelRemoveBg: false,
          formStempelChanged: false,
          hierarkiJabatan: [
            "Ketua", "Wakil Ketua", "Hakim Utama Muda", "Panitera", "Sekretaris",
            "Panitera Muda Gugatan", "Panitera Muda Permohonan", "Panitera Muda Hukum",
            "Kepala Sub Bagian Umum dan Keuangan", "Kepala Sub Bagian Kepegawaian, ORTALA",
            "Kepala Sub Bagian Perencanaan, TI dan Pelaporan", "Panitera Pengganti",
            "Juru Sita", "Juru Sita Pengganti", "Pranata Komputer Ahli Pertama",
            "Operator - Penata Layanan Operasional", "Arsiparis Terampil",
            "Klerek - Analis Perkara Peradilan", "Klerek - Pengelola Penanganan Perkara",
            "Klerek - Pengolah Data dan Informasi", "Penata Layanan Operasional",
            "Pengelola Layanan Operasional", "Operator Layanan Operasional"
          ]
        };
      },
      computed: {
        // Menyambungkan data Vue dengan state global aplikasi
        usersList() {
          return window.vueState ? window.vueState.usersList : [];
        },
        currentUser() {
          return window.vueState ? window.vueState.user : null;
        },
        cutiYears() {
          const u = this.currentUser || (this.usersList && this.usersList[0]);
          const y = new Date().getFullYear();
          if (u && Array.isArray(u.cuti_years) && u.cuti_years.length === 3 && Number(u.cuti_years[2]) >= y) {
            return u.cuti_years.map(Number);
          }
          return [y - 2, y - 1, y];
        },
        filteredUsers() {
          let users = this.usersList.slice() || [];
          
          // Sorting
          users.sort((a, b) => this.getBobotJabatan(a.jabatan) - this.getBobotJabatan(b.jabatan));

          // Filtering
          if (this.searchPegawai.trim() !== "") {
            const keyword = this.searchPegawai.toLowerCase();
            users = users.filter(u => 
              (u.nama && u.nama.toLowerCase().includes(keyword)) ||
              (u.nip && u.nip.toLowerCase().includes(keyword)) ||
              (u.jabatan && u.jabatan.toLowerCase().includes(keyword))
            );
          }
          return users;
        }
      },

      // ==========================================
      // TAMBAHKAN BLOK WATCH INI BRO
      // ==========================================
      watch: {
        // Vue akan "mengawasi" setiap kali Anda mengetik di input pencarian
        searchPegawai(newValue) {
          // Tutup semua baris detail yang sedang terbuka
          this.expandedPegawai = [];
          
          // Tutup juga semua password yang sedang di-intip (opsional, untuk keamanan)
          this.visiblePasswords = [];
        },
        currentUser: {
          immediate: true,
          deep: false,
          handler(newUser) {
            const activeMenu = (window.vueState && window.vueState.currentMenu) || localStorage.getItem('transkep_last_menu');
            if (activeMenu === 'manajemen' && newUser && newUser.nip && this.isAdminOrOperator()) {
              this.loadTtdStatusFromServer();
            }
          }
        }
      },
      // ==========================================

      methods: {
        getEmptyForm() {
          return {
            originalNip: "", nip: "", nama: "", jabatan: "", jenis_jabatan: "Fungsional Umum",
            pangkat: "", role: "Pegawai", no_hp: "", pass: "", alamat: "",
            s_tahunan_2024: 0, s_tahunan_2025: 0, s_tahunan_2026: 12, s_sakit: 30,
            s_penting: 15, s_besar: 90, s_melahirkan: 90, s_cltn: 0, tmt_kgb: "", tmt_knp: "", bup: 58
          };
        },
        getBobotJabatan(jabatan) {
          if (!jabatan) return 999;
          const index = this.hierarkiJabatan.findIndex(j => j.toLowerCase() === jabatan.toLowerCase().trim());
          return index !== -1 ? index : 999;
        },
        getRoleStyle(role) {
          if (role === 'Admin') return "text-indigo-400 bg-indigo-500/10 border-indigo-500/20";
          if (role === 'Pejabat Berwenang') return "text-blue-400 bg-blue-500/10 border-blue-500/20";
          if (role === 'Atasan Langsung') return "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
          if (role === 'Operator') return "text-amber-400 bg-amber-500/10 border-amber-500/20";
          return "text-slate-400 bg-slate-900 border-slate-800";
        },
        parseDateToHTML5(sheetDateStr) {
          if (!sheetDateStr) return "";
          if (sheetDateStr.includes('-') && sheetDateStr.split('-')[0].length === 4) return sheetDateStr;
          const parts = sheetDateStr.includes('/') ? sheetDateStr.split('/') : sheetDateStr.split('-');
          if (parts.length === 3) {
              let d = parts[0].padStart(2, '0');
              let m = parts[1].padStart(2, '0');
              let y = parts[2].length === 2 ? "20" + parts[2] : parts[2];
              return `${y}-${m}-${d}`;
          }
          return "";
        },
        toggleDetail(nip) {
          const index = this.expandedPegawai.indexOf(nip);
          if (index === -1) {
             this.expandedPegawai.push(nip);
          } else {
             this.expandedPegawai.splice(index, 1);
             // Tutup mata password jika row ditutup
             const passIdx = this.visiblePasswords.indexOf(nip);
             if(passIdx !== -1) this.visiblePasswords.splice(passIdx, 1);
          }
        },
        togglePassword(nip) {
          const index = this.visiblePasswords.indexOf(nip);
          if (index === -1) this.visiblePasswords.push(nip);
          else this.visiblePasswords.splice(index, 1);
        },
        normalizePangkat(pangkat) {
          if (!pangkat) return "";
          const romanMap = {
            "17": "XVII", "16": "XVI", "15": "XV", "14": "XIV", "13": "XIII",
            "12": "XII", "11": "XI", "10": "X", "9": "IX", "8": "VIII",
            "7": "VII", "6": "VI", "5": "V", "4": "IV", "3": "III",
            "2": "II", "1": "I"
          };
          const clean = pangkat.trim();
          for (const [arabic, roman] of Object.entries(romanMap)) {
            const regex = new RegExp(`^PPPK\\s+Golongan\\s+${arabic}$`, 'i');
            if (regex.test(clean)) {
              return `PPPK Golongan ${roman}`;
            }
          }
          return clean;
        },
        openPegawaiModal(mode, user = null) {
          this.modalPegMode = mode;
          this.formAvatarChanged = false;
          this.formAvatarRemoved = false;
          this.formAvatarWidth = 240;
          this.formAvatarHeight = 328;
          this.formTtdPreview = "";
          this.formTtdScalePct = 100;
          this.formTtdOffsetYPx = -8;
          this.formTtdRemoveBg = true;
          this.formTtdChanged = false;
          this.formTtdRemoved = false;
          this.formTtdMetaChanged = false;
          this.formTtdLoading = false;
          if (mode === 'edit' && user) {
            this.formPegawai = { ...user, originalNip: user.nip };
            if (this.formPegawai.pass && String(this.formPegawai.pass).startsWith('SHA256$')) {
              this.formPegawai.pass = '[Telah Dienkripsi]';
            }
            this.formPegawai.pangkat = this.normalizePangkat(user.pangkat);
            this.formPegawai.tmt_kgb = this.parseDateToHTML5(user.tmt_kgb);
            this.formPegawai.tmt_knp = this.parseDateToHTML5(user.tmt_knp);
            this.formAvatarPreview = this.getUserAvatarUri(user.nip);
            this.loadSingleTtdPreviewForEdit(user.nip);
          } else {
            this.formPegawai = this.getEmptyForm();
            this.formAvatarPreview = "";
          }
          this.showModalPegawai = true;
        },
        closePegawaiModal() {
          this.showModalPegawai = false;
        },
        async submitPegawai() {
          if (this.isSubmittingPegawai) return;
          this.formPegawai.pangkat = this.normalizePangkat(this.formPegawai.pangkat);
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          const avatarChanged = this.formAvatarChanged;
          const avatarRemoved = this.formAvatarRemoved;
          const avatarUri = this.formAvatarPreview;
          const ttdChanged = this.formTtdChanged;
          const ttdRemoved = this.formTtdRemoved;
          const ttdMetaChanged = this.formTtdMetaChanged;
          const ttdUri = this.formTtdPreview;
          const ttdScalePct = this.formTtdScalePct;
          const ttdOffsetYPx = this.formTtdOffsetYPx;
          const targetNipClean = String(this.formPegawai.nip || '').replace(/[^0-9]/g, '');
          const hasTtdMutation = Boolean((ttdRemoved || ttdChanged || ttdMetaChanged) && targetNipClean);
          const modeSnapshot = this.modalPegMode;
          const formSnapshot = { ...this.formPegawai };

          this.isSubmittingPegawai = true;
          const backupUsers = JSON.parse(JSON.stringify(this.usersList));
          let profileSaved = false;

          if (!hasTtdMutation) {
            // OPTIMISTIC UI TAHAP 4 (0ms Update & Auto-Rollback untuk mutasi non-TTD)
            this.closePegawaiModal();
            if (modeSnapshot === 'add') {
              this.usersList.push({ ...formSnapshot });
              if(window.showNotify) window.showNotify("Pegawai Ditambahkan ⚡", "Data akun pegawai baru telah dicatat (0ms).", "success");
            } else {
              const idx = this.usersList.findIndex(u => String(u.nip) === String(formSnapshot.nip));
              if (idx !== -1) this.usersList[idx] = { ...this.usersList[idx], ...formSnapshot };
              if(window.showNotify) window.showNotify("Profil Diperbarui ⚡", "Perubahan data pegawai disimpan (0ms).", "success");
            }
          }

          try {
            const res = await window.PegawaiDataService.savePegawai(formSnapshot, modeSnapshot, adminNip, token);
            if (!res || res.status !== 'success') {
              if (!hasTtdMutation) this.usersList = backupUsers;
              if(window.showNotify) window.showNotify("Gagal Menyimpan", (res ? res.message : "Gagal menyimpan data.") + (hasTtdMutation ? "" : " (Data dikembalikan)"), "error");
            } else {
              profileSaved = true;
              if (hasTtdMutation) {
                if (modeSnapshot === 'add') {
                  this.usersList.push({ ...formSnapshot });
                } else {
                  const idx = this.usersList.findIndex(u => String(u.nip) === String(formSnapshot.nip));
                  if (idx !== -1) this.usersList[idx] = { ...this.usersList[idx], ...formSnapshot };
                }
              }

              if ((avatarChanged || avatarRemoved) && targetNipClean && window.TranskepFirebase) {
                if (avatarRemoved && typeof window.TranskepFirebase.deleteUserAvatarFromFirestore === 'function') {
                  await window.TranskepFirebase.deleteUserAvatarFromFirestore(targetNipClean);
                  const nextMap = { ...this.avatarsMap };
                  delete nextMap[targetNipClean];
                  this.avatarsMap = nextMap;
                  if (typeof window.setCachedUserAvatar === 'function') window.setCachedUserAvatar(targetNipClean, '');
                } else if (avatarChanged && avatarUri && typeof window.TranskepFirebase.saveUserAvatarToFirestore === 'function') {
                  await window.TranskepFirebase.saveUserAvatarToFirestore(targetNipClean, avatarUri, { mime_type: 'image/jpeg', size_bytes: avatarUri.length, width: this.formAvatarWidth || 240, height: this.formAvatarHeight || 328 });
                  this.avatarsMap = { ...this.avatarsMap, [targetNipClean]: { nip: targetNipClean, photo_data_uri: avatarUri } };
                  if (typeof window.setCachedUserAvatar === 'function') window.setCachedUserAvatar(targetNipClean, avatarUri);
                }
              }

              if (hasTtdMutation && window.PegawaiDataService) {
                let ttdOk = false;
                if (ttdRemoved && typeof window.PegawaiDataService.deletePegawaiTtd === 'function') {
                  const resDelTtd = await window.PegawaiDataService.deletePegawaiTtd(targetNipClean, adminNip, token);
                  if (resDelTtd && resDelTtd.status === 'success') {
                    const nextTtd = { ...this.ttdStatusMap };
                    delete nextTtd[targetNipClean];
                    this.ttdStatusMap = nextTtd;
                    this.formTtdRemoved = false;
                    ttdOk = true;
                    if (window.showNotify) window.showNotify("Profil & TTD Diperbarui", "Data pegawai diperbarui dan TTD basah dihapus dari Brankas Privat.", "success");
                  } else if (window.showNotify) {
                    window.showNotify('Gagal Hapus TTD', (resDelTtd && resDelTtd.message) || 'Gagal menghapus TTD dari brankas.', 'error');
                  }
                } else if ((ttdChanged || ttdMetaChanged) && typeof window.PegawaiDataService.uploadPegawaiTtd === 'function') {
                  const resUpTtd = await window.PegawaiDataService.uploadPegawaiTtd({
                    nip: targetNipClean,
                    sigDataUri: ttdChanged ? ttdUri : '',
                    scale_pct: ttdScalePct,
                    offset_y_px: ttdOffsetYPx
                  }, adminNip, token);
                  if (resUpTtd && resUpTtd.status === 'success') {
                    this.ttdStatusMap = {
                      ...this.ttdStatusMap,
                      [targetNipClean]: {
                        has_ttd: true,
                        scale_pct: resUpTtd.scale_pct || ttdScalePct,
                        offset_y_px: resUpTtd.offset_y_px !== undefined ? resUpTtd.offset_y_px : ttdOffsetYPx,
                        updated_at: resUpTtd.updated_at || new Date().toISOString()
                      }
                    };
                    this.formTtdChanged = false;
                    this.formTtdMetaChanged = false;
                    ttdOk = true;
                    if (window.showNotify) window.showNotify("Profil & TTD Tersimpan ✓", "Data pegawai & scan TTD basah berhasil diamankan ke Brankas Privat.", "success");
                  } else if (window.showNotify) {
                    window.showNotify('Gagal Simpan TTD', (resUpTtd && resUpTtd.message) || 'Gagal menyimpan TTD ke brankas privat. Silakan klik Simpan ulang.', 'error');
                  }
                }
                if (ttdOk) {
                  this.closePegawaiModal();
                } else if (modeSnapshot === 'add') {
                  this.modalPegMode = 'edit';
                  this.formPegawai.originalNip = formSnapshot.nip;
                }
              }
            }
          } catch (err) {
            if (!profileSaved && !hasTtdMutation) {
              this.usersList = backupUsers;
            }
            if(window.showNotify) window.showNotify("Error Sistem", err.toString() + (!profileSaved && !hasTtdMutation ? " (Data dikembalikan)" : ""), "error");
          } finally {
            this.isSubmittingPegawai = false;
          }
        },
        deletePegawaiRecord(user) {
          const token = localStorage.getItem('transkep_session_token');
          if(window.showCustomConfirm) {
             const esc = window.escHtml || (v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])));
             window.showCustomConfirm("Hapus Data Pegawai", `Hapus permanen akun PNS atas nama ${esc(user.nama)} (NIP: ${esc(user.nip)})? Tindakan ini tidak dapat dibatalkan.`, async () => {
                // OPTIMISTIC DELETE TAHAP 4 (0ms)
                const backupUsers = [...this.usersList];
                this.usersList = this.usersList.filter(u => String(u.nip) !== String(user.nip));
                if(window.showNotify) window.showNotify("Pegawai Dihapus ⚡", "Akun atas nama " + esc(user.nama) + " telah dihapus (0ms).", "info");

                const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip');
                try {
                  const res = await window.PegawaiDataService.deletePegawai(user.nip, adminNip, token);
                  if (!res || res.status !== 'success') {
                    this.usersList = backupUsers;
                    if(window.showNotify) window.showNotify("Gagal Hapus", (res ? res.message : "Gagal menghapus pegawai.") + " (Data dikembalikan)", "error");
                  }
                } catch (err) {
                  this.usersList = backupUsers;
                  if(window.showNotify) window.showNotify("Error Jaringan", err.toString() + " (Data dikembalikan)", "error");
                }
             });
          }
        },
        sendCredentialViaWA(user) {
          let sapaan = "Bapak/Ibu";
          let nipStr = String(user.nip).replace(/[^0-9]/g, '');
          if (nipStr.length === 18) {
              let digitKe15 = nipStr.substring(14, 15);
              if (digitKe15 === '1') sapaan = "Bapak";
              else if (digitKe15 === '2') sapaan = "Ibu";
          }
          let phone = String(user.no_hp || "").replace(/[^0-9]/g, ''); 
          if (phone.startsWith('0')) phone = '62' + phone.substring(1);
          if (!phone || phone.length < 9) { 
              if(window.showNotify) window.showNotify("Gagal Mengirim", "Pegawai tidak memiliki nomor WA.", "error"); 
              return; 
          }
          let displayPass = user.pass;
          if (displayPass && String(displayPass).startsWith('SHA256$')) {
              displayPass = "[Telah dienkripsi oleh Pegawai]";
          }
          const appUrl = "https://sso.pa-indramayu.go.id/";
          const msg = `*INFORMASI AKUN TRANSKEP* 🏢\nHalo ${sapaan} *${user.nama}*,\n\nBerikut kredensial login Anda:\n\n👤 *NIP / Username:* ${user.nip}\n🔑 *Kata Sandi:* ${displayPass}\n\n🔗 *Link Login:*\n${appUrl}`;
          window.open("https://api.whatsapp.com/send?phone=" + phone + "&text=" + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
        },
        exportPegawaiToExcel() {
          if (typeof XLSX === 'undefined') {
             if(window.showNotify) window.showNotify('Library Terblokir', 'Modul export excel gagal dimuat koneksi.', 'error');
             return;
          }
          const yrs = this.cutiYears;
          const dataExport = this.usersList.map(u => {
              const row = {
                  'NIP': u.nip, 'Nama': u.nama, 'Jabatan': u.jabatan, 'Role': u.role, 'No_HP': u.no_hp, 'Password': u.pass
              };
              row['Sisa_Tahunan_' + yrs[0]] = u.s_tahunan_2024;
              row['Sisa_Tahunan_' + yrs[1]] = u.s_tahunan_2025;
              row['Sisa_Tahunan_' + yrs[2]] = u.s_tahunan_2026;
              Object.assign(row, {
                  'Sisa_Sakit': u.s_sakit, 'Sisa_Penting': u.s_penting, 'Sisa_Besar': u.s_besar, 'Sisa_Melahirkan': u.s_melahirkan, 'Sisa_CLTN': u.s_cltn,
                  'Pangkat': u.pangkat, 'Jenis_Jabatan': (u.jenis_jabatan || 'Fungsional Umum'), 'Alamat': u.alamat,
                  'TMT_KGB': u.tmt_kgb, 'TMT_KNP': u.tmt_knp, 'BUP': u.bup
              });
              return row;
          });
          if(dataExport.length === 0) {
              if(window.showNotify) window.showNotify('Perhatian', 'Tidak ada data untuk dibackup.', 'error'); return;
          }
          const ws = XLSX.utils.json_to_sheet(dataExport);
          const wb = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb, ws, "Master_Pegawai");
          XLSX.writeFile(wb, "Backup_Pegawai_TRANSKEP.xlsx");
          if(window.showNotify) window.showNotify('Backup Berhasil', 'Data pegawai telah diunduh ke perangkat Anda.', 'success');
        },
        handleImportPegawai(event) {
          const file = event.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (e) => {
              try {
                  const data = new Uint8Array(e.target.result);
                  const workbook = XLSX.read(data, {type: 'array'});
                  const json = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: "" }); 
                  if (json.length === 0) { if(window.showNotify) window.showNotify('Import Gagal', 'File Excel kosong.', 'error'); return; }
                  if (!json[0].hasOwnProperty('NIP') || !json[0].hasOwnProperty('Nama')) { if(window.showNotify) window.showNotify('Import Ditolak', 'Format Excel tidak sesuai.', 'error'); return; }

                  const token = localStorage.getItem('transkep_session_token');
                  if(window.showCustomConfirm) {
                     window.showCustomConfirm("Konfirmasi Sinkronisasi", `Ditemukan ${json.length} data profil. Sistem akan menimpa NIP yang sudah ada. Lanjutkan?`, async () => {
                          if(window.showLoading) window.showLoading("Memasukkan data ke database...");
                          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip');
                          try {
                            const res = await window.PegawaiDataService.importBulkPegawai(json, adminNip, token);
                            if(window.hideLoading) window.hideLoading(); 
                            this.$refs.fileInput.value = ''; 
                            if(res && res.status === 'success') { 
                              if(window.showNotify) window.showNotify('Import Selesai', res.message, 'success'); 
                              if(window.syncAllServerData) window.syncAllServerData(); 
                            } else { 
                              if(window.showNotify) window.showNotify('Import Gagal', res ? res.message : 'Gagal import pegawai', 'error'); 
                            }
                          } catch (err) {
                            if(window.hideLoading) window.hideLoading(); 
                            this.$refs.fileInput.value = ''; 
                            if(window.showNotify) window.showNotify('Error', err.toString(), 'error'); 
                          }
                     });
                  }
              } catch(error) { this.$refs.fileInput.value = ''; if(window.showNotify) window.showNotify('Import Gagal', 'Dokumen rusak.', 'error'); }
          };
          reader.readAsArrayBuffer(file);
        },
        async fetchResetQueue() {
          const token = localStorage.getItem('transkep_session_token');
          const nip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip');
          if (!nip || !token) return;

          try {
            const queue = await window.PegawaiDataService.getResetQueue(nip, token);
            this.antreanResetList = queue || [];
          } catch (err) {
            console.warn("Gagal memuat antrean reset:", err);
          }
        },
        openQueueModal() {
          this.fetchResetQueue();
          this.showModalAntrean = true;
        },
        closeQueueModal() {
          this.showModalAntrean = false;
        },
        processManualWAReset(q) {
            const appUrl = "https://sso.pa-indramayu.go.id/";
            const msg = `*RESET AKUN TRANSKEP* 🏢\nHalo *${q.nama}*,\n\nIni kredensial baru Anda:\n👤 *NIP:* ${q.nip}\n🔑 *Sandi:* ${q.pass}\n\n🔗 *Link Login:*\n${appUrl}`;
            
            const runProcess = async () => {
                if (window.showLoading) window.showLoading("Memproses...");
                const token = localStorage.getItem('transkep_session_token');
                const nip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip');
                try {
                  const res = await window.PegawaiDataService.markResetDone(q.id, nip, token);
                  if (window.hideLoading) window.hideLoading();
                  if(res && res.status === 'success') {
                      if(window.showNotify) window.showNotify("Selesai", "Berhasil diproses.", "success");
                      this.fetchResetQueue(); 
                      window.open("https://api.whatsapp.com/send?phone=" + q.no_wa + "&text=" + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
                  } else {
                      if(window.showNotify) window.showNotify("Gagal", (res ? res.message : null) || "Gagal memproses antrean.", "error");
                  }
                } catch (err) {
                  if (window.hideLoading) window.hideLoading();
                  if(window.showNotify) window.showNotify("Error", err.toString(), "error");
                }
            };
            
            if (window.showCustomConfirm) window.showCustomConfirm("Proses Antrean?", "Lanjutkan?", runProcess);
            else if(window.showCustomConfirm) window.showCustomConfirm("Kirim Kredensial", "Kirim kredensial via WhatsApp?", () => runProcess()); else runProcess();
        },
        getInitials(nama) {
          const cleanName = String(nama || 'ID').split(',')[0].replace(/\b(Drs|Dr|H|Hj)\b\.?\s*/gi, '').trim();
          const words = cleanName.split(/\s+/).filter(Boolean);
          const ini = (words[0] ? words[0].charAt(0).toUpperCase() : '') + (words[1] ? words[1].charAt(0).toUpperCase() : '');
          return ini || 'ID';
        },
        getUserAvatarUri(nip) {
          const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
          if (!cleanNip || !this.avatarsMap || !this.avatarsMap[cleanNip]) return '';
          const entry = this.avatarsMap[cleanNip];
          const uri = entry && entry.photo_data_uri ? entry.photo_data_uri : '';
          return (typeof window.getSafeAvatarDataUri === 'function') ? window.getSafeAvatarDataUri(uri) : uri;
        },
        compressPegawaiAvatarFile(file) {
          return new Promise((resolve, reject) => {
            if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
              return reject(new Error('Format file bukan gambar JPG/PNG/WEBP.'));
            }
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
            reader.onload = (ev) => {
              const img = new Image();
              img.onerror = () => reject(new Error('Gambar tidak valid atau rusak.'));
              img.onload = () => {
                const targetW = 240;
                const targetH = 328; // Rasio pasfoto vertikal (~0.732, identik 188x257 agar dada & saku tidak terpotong)
                const targetRatio = targetW / targetH;
                const imgW = img.naturalWidth || img.width;
                const imgH = img.naturalHeight || img.height;
                const imgRatio = imgW / Math.max(1, imgH);
                let cropW = imgW;
                let cropH = imgH;
                let sx = 0;
                let sy = 0;
                if (imgRatio > targetRatio) {
                  cropH = imgH;
                  cropW = Math.min(imgW, Math.round(imgH * targetRatio));
                  sx = Math.max(0, Math.round((imgW - cropW) / 2));
                } else {
                  cropW = imgW;
                  cropH = Math.min(imgH, Math.round(imgW / targetRatio));
                  sy = Math.max(0, Math.round((imgH - cropH) * 0.12));
                }
                const canvas = document.createElement('canvas');
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, targetW, targetH);
                ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, targetW, targetH);
                let outUri = canvas.toDataURL('image/jpeg', 0.82);
                if (outUri.length > 90000) {
                  outUri = canvas.toDataURL('image/jpeg', 0.72);
                }
                const byteEstimate = Math.round((outUri.split(',')[1] || '').length * 0.75);
                resolve({ dataUri: outUri, width: targetW, height: targetH, sizeBytes: byteEstimate, sizeKb: Math.max(1, Math.round(byteEstimate / 1024)) });
              };
              img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
          });
        },
        extractNipAndMatchUser(filename) {
          const baseName = String(filename || '').replace(/\.[^.]+$/, '');
          const m18 = baseName.match(/(?:^|\D)(19\d{16}|20\d{16})(?:\D|$)/);
          const candidateDigits = m18 ? m18[1] : ((baseName.match(/\d{6,}/) || [])[0] || '');
          if (!candidateDigits) return { nip: '', matched: null };
          const matched = (this.usersList || []).find(u => {
            const uNip = String(u.nip || '').replace(/[^0-9]/g, '');
            return uNip && (uNip === candidateDigits || (candidateDigits.length >= 8 && uNip.includes(candidateDigits)));
          }) || null;
          return { nip: matched ? String(matched.nip).replace(/[^0-9]/g, '') : candidateDigits, matched };
        },
        async loadAvatarsFromFirestore() {
          if (typeof window.TranskepFirebase === 'undefined') return;
          try {
            if (typeof window.TranskepFirebase.subscribeFirestoreUserAvatars === 'function') {
              if (!this._unsubAvatars) {
                this._unsubAvatars = window.TranskepFirebase.subscribeFirestoreUserAvatars((map) => {
                  if (map && typeof map === 'object') this.avatarsMap = map;
                });
              }
            } else if (typeof window.TranskepFirebase.getFirestoreUserAvatars === 'function') {
              const map = await window.TranskepFirebase.getFirestoreUserAvatars();
              if (map && typeof map === 'object') this.avatarsMap = map;
            }
          } catch (err) {
            console.warn('[Pegawai] Gagal memuat peta foto profil:', err);
          }
        },
        async handleSingleAvatarSelect(ev) {
          const file = ev && ev.target && ev.target.files && ev.target.files[0];
          if (!file) return;
          try {
            const res = await this.compressPegawaiAvatarFile(file);
            this.formAvatarPreview = res.dataUri;
            this.formAvatarWidth = res.width;
            this.formAvatarHeight = res.height;
            this.formAvatarChanged = true;
            this.formAvatarRemoved = false;
          } catch (err) {
            if (window.showNotify) window.showNotify('Foto Tidak Valid', err.message || 'Gagal memproses foto.', 'error');
          } finally {
            if (ev && ev.target) ev.target.value = '';
          }
        },
        removeSingleAvatar() {
          this.formAvatarPreview = '';
          this.formAvatarRemoved = true;
          this.formAvatarChanged = false;
        },
        openBulkFotoModal() {
          this.bulkFotoQueue = [];
          this.isDraggingBulkFoto = false;
          this.showModalBulkFoto = true;
        },
        closeBulkFotoModal() {
          if (this.isUploadingBulkFoto) return;
          this.showModalBulkFoto = false;
        },
        handleBulkFotoDrop(ev) {
          this.isDraggingBulkFoto = false;
          const files = ev && ev.dataTransfer && ev.dataTransfer.files ? ev.dataTransfer.files : [];
          this.handleBulkFotoFiles(files);
        },
        async handleBulkFotoFiles(files) {
          const arr = Array.prototype.slice.call(files || []);
          if (arr.length === 0) return;
          this.isProcessingBulkFoto = true;
          try {
            for (const f of arr) {
              const matchInfo = this.extractNipAndMatchUser(f.name);
              try {
                const compressed = await this.compressPegawaiAvatarFile(f);
                this.bulkFotoQueue.push({
                  fileName: f.name,
                  nip: matchInfo.nip,
                  matched: matchInfo.matched,
                  dataUri: compressed.dataUri,
                  sizeBytes: compressed.sizeBytes,
                  sizeKb: compressed.sizeKb,
                  width: compressed.width,
                  height: compressed.height,
                  uploaded: false,
                  error: matchInfo.matched ? '' : (matchInfo.nip ? `NIP ${matchInfo.nip} tidak ditemukan` : 'Nama file tidak mengandung NIP')
                });
              } catch (errComp) {
                this.bulkFotoQueue.push({
                  fileName: f.name,
                  nip: matchInfo.nip,
                  matched: null,
                  dataUri: '',
                  sizeBytes: 0,
                  sizeKb: 0,
                  uploaded: false,
                  error: errComp.message || 'File rusak / bukan gambar'
                });
              }
            }
          } finally {
            this.isProcessingBulkFoto = false;
            if (this.$refs && this.$refs.bulkFotoInput) this.$refs.bulkFotoInput.value = '';
          }
        },
        removeBulkFotoItem(idx) {
          this.bulkFotoQueue.splice(idx, 1);
        },
        async submitBulkFotoUpload() {
          if (this.isUploadingBulkFoto) return;
          if (typeof window.TranskepFirebase === 'undefined' || typeof window.TranskepFirebase.saveUserAvatarToFirestore !== 'function') {
            if (window.showNotify) window.showNotify('Error', 'Konektor Cloud Firestore belum siap.', 'error');
            return;
          }
          const targets = this.bulkFotoQueue.filter(item => item.matched && item.dataUri && !item.uploaded);
          if (targets.length === 0) return;
          this.isUploadingBulkFoto = true;
          this.bulkUploadProgress = { done: 0, total: targets.length };
          let okCount = 0;
          try {
            for (const item of targets) {
              const cleanNip = String(item.matched.nip).replace(/[^0-9]/g, '');
              await window.TranskepFirebase.saveUserAvatarToFirestore(cleanNip, item.dataUri, {
                mime_type: 'image/jpeg',
                size_bytes: item.sizeBytes || item.dataUri.length,
                width: item.width || 240,
                height: item.height || 328
              });
              item.uploaded = true;
              this.avatarsMap = { ...this.avatarsMap, [cleanNip]: { nip: cleanNip, photo_data_uri: item.dataUri } };
              if (typeof window.setCachedUserAvatar === 'function') {
                window.setCachedUserAvatar(cleanNip, item.dataUri);
              }
              okCount++;
              this.bulkUploadProgress.done = okCount;
            }
            if (window.showNotify) window.showNotify('Upload Foto Selesai', `${okCount} foto profil pegawai berhasil disimpan ke Cloud Firestore.`, 'success');
          } catch (err) {
            if (window.showNotify) window.showNotify('Sebagian Gagal', `Tersimpan ${okCount}/${targets.length} foto. Error: ${err && err.message ? err.message : err}`, 'error');
          } finally {
            this.isUploadingBulkFoto = false;
          }
        },
        isAdminOrOperator() {
          const stateRole = (this.currentUser && this.currentUser.role) || '';
          const storedRole = (typeof localStorage !== 'undefined' && localStorage.getItem('transkep_user_role')) || '';
          const role = String(stateRole || storedRole).trim().toLowerCase();
          return role === 'admin' || role === 'operator';
        },
        cleanNipKey(nip) {
          return String(nip || '').replace(/[^0-9]/g, '');
        },
        hasUserTtd(nip) {
          const clean = this.cleanNipKey(nip);
          return Boolean(clean && this.ttdStatusMap && this.ttdStatusMap[clean] && this.ttdStatusMap[clean].has_ttd);
        },
        markTtdMetaChanged() {
          if (this.formTtdPreview) {
            this.formTtdMetaChanged = true;
          }
        },
        resetSingleTtdPosition() {
          this.formTtdScalePct = 100;
          this.formTtdOffsetYPx = -8;
          this.markTtdMetaChanged();
        },
        getTtdPreviewImgStyle() {
          const scale = Math.max(50, Math.min(200, Number(this.formTtdScalePct) || 100));
          const offsetY = Math.max(-30, Math.min(30, Number(this.formTtdOffsetYPx) !== undefined && !isNaN(Number(this.formTtdOffsetYPx)) ? Number(this.formTtdOffsetYPx) : -8));
          const imgH = Math.round(76 * scale / 100);
          const maxW = Math.round(185 * Math.max(1, scale / 100));
          return {
            position: 'absolute',
            left: '0px',
            bottom: `${offsetY}px`,
            height: `${imgH}px`,
            width: 'auto',
            maxWidth: `${maxW}px`,
            objectFit: 'contain',
            objectPosition: 'left bottom',
            pointerEvents: 'none',
            zIndex: 2
          };
        },
        async loadTtdStatusFromServer(retryCount = 0) {
          if (!this.isAdminOrOperator()) return;
          if (this.isTtdListLoading) return;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.getTtdAdminList !== 'function') return;
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          if (!adminNip || !token) return;
          this.isTtdListLoading = true;
          let shouldRetry = false;
          try {
            const res = await window.PegawaiDataService.getTtdAdminList(adminNip, token);
            if (res && res.status === 'success' && res.items && typeof res.items === 'object') {
              this.ttdStatusMap = res.items;
              if (res.ttd_mode === 'wet' || res.ttd_mode === 'qr') {
                this.globalCutiTtdMode = res.ttd_mode;
              }
              if (res.stempel && typeof res.stempel === 'object') {
                this.hasStempelDinas = Boolean(res.stempel.has_stempel);
                this.stempelMeta = {
                  scale_pct: Number(res.stempel.scale_pct) || 100,
                  offset_x_px: res.stempel.offset_x_px !== undefined && !isNaN(Number(res.stempel.offset_x_px)) ? Number(res.stempel.offset_x_px) : -58,
                  offset_y_px: res.stempel.offset_y_px !== undefined && !isNaN(Number(res.stempel.offset_y_px)) ? Number(res.stempel.offset_y_px) : -18,
                  opacity_pct: Number(res.stempel.opacity_pct) || 85,
                  updated_at: res.stempel.updated_at || ''
                };
              }
            } else if (retryCount < 1) {
              shouldRetry = true;
            }
          } catch (err) {
            console.warn('[Pegawai] Gagal memuat daftar status TTD brankas:', err);
            if (retryCount < 1) shouldRetry = true;
          } finally {
            this.isTtdListLoading = false;
            if (shouldRetry && retryCount < 1) {
              setTimeout(() => {
                this.loadTtdStatusFromServer(retryCount + 1);
              }, 2500);
            }
          }
        },
        async applyGlobalCutiTtdMode_(nextMode) {
          if (this.isUpdatingTtdMode || !this.isAdminOrOperator()) return;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.setCutiTtdMode !== 'function') {
            if (window.showNotify) window.showNotify('Error', 'Layanan sakelar mode TTD belum siap.', 'error');
            return;
          }
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          if (!adminNip || !token) return;
          this.isUpdatingTtdMode = true;
          try {
            const res = await window.PegawaiDataService.setCutiTtdMode(nextMode, adminNip, token);
            if (res && res.status === 'success') {
              this.globalCutiTtdMode = (res.ttd_mode === 'qr' || res.ttd_mode === 'wet') ? res.ttd_mode : nextMode;
              if (window.showNotify) {
                window.showNotify(
                  this.globalCutiTtdMode === 'wet' ? 'Mode TTD Scan Aktif ✓' : 'Mode QR Barcode Aktif ✓',
                  res.message || 'Mode TTD Form Cuti baru berhasil diperbarui.',
                  'success'
                );
              }
            } else if (window.showNotify) {
              window.showNotify('Gagal Mengubah Mode', (res && res.message) || 'Tidak dapat menyimpan mode TTD.', 'error');
            }
          } catch (err) {
            if (window.showNotify) window.showNotify('Error Jaringan', err && err.message ? err.message : String(err), 'error');
          } finally {
            this.isUpdatingTtdMode = false;
          }
        },
        toggleGlobalCutiTtdMode() {
          if (this.isUpdatingTtdMode || !this.isAdminOrOperator()) return;
          const nextMode = this.globalCutiTtdMode === 'wet' ? 'qr' : 'wet';
          const title = nextMode === 'wet'
            ? 'Aktifkan Mode TTD Basah Scan?'
            : 'Alihkan ke Mode QR Barcode?';
          const desc = nextMode === 'wet'
            ? 'Seluruh pengajuan cuti baru akan menampilkan TTD Basah Scan dari Brankas (TTE Digital tetap aktif & cuti lama tetap QR).'
            : 'Seluruh pengajuan cuti baru akan kembali menampilkan QR Barcode berlogo. Seluruh file scan di Brankas TTD tetap tersimpan aman (tidak dihapus) & TTE Digital tetap aktif.';
          if (typeof window.showCustomConfirm === 'function') {
            window.showCustomConfirm(title, desc, () => {
              this.applyGlobalCutiTtdMode_(nextMode);
            });
          } else {
            this.applyGlobalCutiTtdMode_(nextMode);
          }
        },
        async loadSingleTtdPreviewForEdit(nip) {
          const clean = this.cleanNipKey(nip);
          if (!clean || !this.isAdminOrOperator()) return;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.getTtdPreviewAdmin !== 'function') return;
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          if (!adminNip || !token) return;
          this.formTtdLoading = true;
          try {
            const res = await window.PegawaiDataService.getTtdPreviewAdmin(clean, adminNip, token);
            if (this.cleanNipKey(this.formPegawai.nip) !== clean) return;
            if (res && res.status === 'success') {
              if (res.has_ttd && res.dataUri) {
                if (!this.formTtdChanged) {
                  this.formTtdPreview = res.dataUri;
                  this.formTtdScalePct = Number(res.scale_pct) || 100;
                  this.formTtdOffsetYPx = (res.offset_y_px !== undefined && !isNaN(Number(res.offset_y_px))) ? Number(res.offset_y_px) : -8;
                }
                this.ttdStatusMap = {
                  ...this.ttdStatusMap,
                  [clean]: {
                    has_ttd: true,
                    scale_pct: Number(res.scale_pct) || 100,
                    offset_y_px: (res.offset_y_px !== undefined && !isNaN(Number(res.offset_y_px))) ? Number(res.offset_y_px) : -8,
                    updated_at: res.updated_at || ''
                  }
                };
              } else if (this.ttdStatusMap && this.ttdStatusMap[clean]) {
                const nextTtd = { ...this.ttdStatusMap };
                delete nextTtd[clean];
                this.ttdStatusMap = nextTtd;
              }
            }
          } catch (err) {
            console.warn('[Pegawai] Gagal memuat pratinjau TTD brankas:', err);
          } finally {
            this.formTtdLoading = false;
          }
        },
        processWetSignatureFile(file, removeWhiteBg = true) {
          return new Promise((resolve, reject) => {
            if (!file || (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(file.name || ''))) {
              return reject(new Error('Format file TTD bukan gambar PNG/JPG/WEBP.'));
            }
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Gagal membaca file gambar TTD.'));
            reader.onload = (ev) => {
              const img = new Image();
              img.onerror = () => reject(new Error('Gambar TTD tidak valid atau rusak.'));
              img.onload = () => {
                const maxW = 720;
                const maxH = 320;
                const natW = Math.max(1, img.naturalWidth || img.width);
                const natH = Math.max(1, img.naturalHeight || img.height);
                const scale = Math.min(1, maxW / natW, maxH / natH);
                const w = Math.max(1, Math.round(natW * scale));
                const h = Math.max(1, Math.round(natH * scale));

                const srcCanvas = document.createElement('canvas');
                srcCanvas.width = w;
                srcCanvas.height = h;
                const sCtx = srcCanvas.getContext('2d');
                sCtx.clearRect(0, 0, w, h);
                sCtx.drawImage(img, 0, 0, w, h);

                const imgData = sCtx.getImageData(0, 0, w, h);
                const data = imgData.data;

                if (removeWhiteBg) {
                  for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const a = data[i + 3];
                    if (a === 0) continue;
                    const maxC = Math.max(r, g, b);
                    const minC = Math.min(r, g, b);
                    const lum = (r + g + b) / 3;
                    const sat = maxC - minC;
                    if (sat < 42 && lum >= 225) {
                      data[i + 3] = 0;
                    } else if (sat < 42 && lum > 185) {
                      data[i + 3] = Math.round(a * ((225 - lum) / 40));
                    }
                  }
                  sCtx.putImageData(imgData, 0, 0);
                }

                // Auto-crop bounding box piksel tinta non-transparan + padding 6px
                let minX = w, minY = h, maxX = -1, maxY = -1;
                for (let y = 0; y < h; y++) {
                  for (let x = 0; x < w; x++) {
                    const alpha = data[((y * w + x) * 4) + 3];
                    if (alpha > 8) {
                      if (x < minX) minX = x;
                      if (x > maxX) maxX = x;
                      if (y < minY) minY = y;
                      if (y > maxY) maxY = y;
                    }
                  }
                }

                let cropX = 0, cropY = 0, cropW = w, cropH = h;
                if (maxX >= minX && maxY >= minY) {
                  const pad = 6;
                  cropX = Math.max(0, minX - pad);
                  cropY = Math.max(0, minY - pad);
                  cropW = Math.min(w - cropX, (maxX - minX + 1) + pad * 2);
                  cropH = Math.min(h - cropY, (maxY - minY + 1) + pad * 2);
                }

                const outCanvas = document.createElement('canvas');
                outCanvas.width = Math.max(1, cropW);
                outCanvas.height = Math.max(1, cropH);
                const oCtx = outCanvas.getContext('2d');
                oCtx.clearRect(0, 0, outCanvas.width, outCanvas.height);
                oCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

                const outUri = outCanvas.toDataURL('image/png');
                const byteEstimate = Math.round((outUri.split(',')[1] || '').length * 0.75);
                resolve({
                  dataUri: outUri,
                  width: outCanvas.width,
                  height: outCanvas.height,
                  sizeBytes: byteEstimate,
                  sizeKb: Math.max(1, Math.round(byteEstimate / 1024))
                });
              };
              img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
          });
        },
        async handleSingleTtdSelect(ev) {
          const file = ev && ev.target && ev.target.files && ev.target.files[0];
          if (!file) return;
          try {
            const res = await this.processWetSignatureFile(file, this.formTtdRemoveBg);
            this.formTtdPreview = res.dataUri;
            this.formTtdChanged = true;
            this.formTtdRemoved = false;
            this.formTtdMetaChanged = true;
          } catch (err) {
            if (window.showNotify) window.showNotify('File TTD Tidak Valid', err.message || 'Gagal memproses gambar TTD.', 'error');
          } finally {
            if (ev && ev.target) ev.target.value = '';
          }
        },
        removeSingleTtd() {
          this.formTtdPreview = '';
          this.formTtdRemoved = true;
          this.formTtdChanged = false;
          this.formTtdMetaChanged = false;
        },
        openBulkTtdModal() {
          this.bulkTtdQueue = [];
          this.isDraggingBulkTtd = false;
          this.showModalBulkTtd = true;
        },
        closeBulkTtdModal() {
          if (this.isUploadingBulkTtd) return;
          this.showModalBulkTtd = false;
        },
        handleBulkTtdDrop(ev) {
          this.isDraggingBulkTtd = false;
          const files = ev && ev.dataTransfer && ev.dataTransfer.files ? ev.dataTransfer.files : [];
          this.handleBulkTtdFiles(files);
        },
        async handleBulkTtdFiles(files) {
          const arr = Array.prototype.slice.call(files || []);
          if (arr.length === 0) return;
          this.isProcessingBulkTtd = true;
          try {
            for (const f of arr) {
              const matchInfo = this.extractNipAndMatchUser(f.name);
              try {
                const processed = await this.processWetSignatureFile(f, this.bulkTtdRemoveBg);
                this.bulkTtdQueue.push({
                  fileName: f.name,
                  nip: matchInfo.nip,
                  matched: matchInfo.matched,
                  dataUri: processed.dataUri,
                  sizeBytes: processed.sizeBytes,
                  sizeKb: processed.sizeKb,
                  width: processed.width,
                  height: processed.height,
                  uploaded: false,
                  error: matchInfo.matched ? '' : (matchInfo.nip ? `NIP ${matchInfo.nip} tidak ditemukan` : 'Nama file tidak mengandung NIP')
                });
              } catch (errProc) {
                this.bulkTtdQueue.push({
                  fileName: f.name,
                  nip: matchInfo.nip,
                  matched: null,
                  dataUri: '',
                  sizeBytes: 0,
                  sizeKb: 0,
                  uploaded: false,
                  error: errProc.message || 'File TTD rusak / tidak valid'
                });
              }
            }
          } finally {
            this.isProcessingBulkTtd = false;
            if (this.$refs && this.$refs.bulkTtdInput) this.$refs.bulkTtdInput.value = '';
          }
        },
        removeBulkTtdItem(idx) {
          this.bulkTtdQueue.splice(idx, 1);
        },
        async submitBulkTtdUpload() {
          if (this.isUploadingBulkTtd) return;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.uploadPegawaiTtd !== 'function') {
            if (window.showNotify) window.showNotify('Error', 'Layanan upload TTD belum siap.', 'error');
            return;
          }
          const targets = this.bulkTtdQueue.filter(item => item.matched && item.dataUri && !item.uploaded);
          if (targets.length === 0) return;
          const token = localStorage.getItem('transkep_session_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip');
          this.isUploadingBulkTtd = true;
          this.bulkTtdProgress = { done: 0, total: targets.length };
          let okCount = 0;
          try {
            for (const item of targets) {
              const cleanNip = this.cleanNipKey(item.matched.nip);
              const existingMeta = (this.ttdStatusMap && this.ttdStatusMap[cleanNip]) || {};
              const resUp = await window.PegawaiDataService.uploadPegawaiTtd({
                nip: cleanNip,
                sigDataUri: item.dataUri,
                scale_pct: existingMeta.scale_pct || 100,
                offset_y_px: (existingMeta.offset_y_px !== undefined && !isNaN(Number(existingMeta.offset_y_px))) ? Number(existingMeta.offset_y_px) : -8
              }, adminNip, token);
              if (resUp && resUp.status === 'success') {
                item.uploaded = true;
                this.ttdStatusMap = {
                  ...this.ttdStatusMap,
                  [cleanNip]: {
                    has_ttd: true,
                    scale_pct: resUp.scale_pct || 100,
                    offset_y_px: resUp.offset_y_px !== undefined ? resUp.offset_y_px : -8,
                    updated_at: resUp.updated_at || new Date().toISOString()
                  }
                };
                okCount++;
                this.bulkTtdProgress.done = okCount;
              } else {
                item.error = (resUp && resUp.message) || 'Gagal menyimpan TTD';
                item.matched = null;
              }
            }
            if (window.showNotify) window.showNotify('Upload TTD Selesai', `${okCount} scan TTD basah berhasil disimpan ke Brankas Privat Drive.`, 'success');
          } catch (err) {
            if (window.showNotify) window.showNotify('Sebagian Gagal', `Tersimpan ${okCount}/${targets.length} TTD. Error: ${err && err.message ? err.message : err}`, 'error');
          } finally {
            this.isUploadingBulkTtd = false;
          }
        },
        getSamplePejabatForStempelPreview() {
          const list = Array.isArray(this.usersList) ? this.usersList : [];
          const found = list.find(u => String(u.jabatan || '').toLowerCase().trim() === 'ketua')
            || list.find(u => String(u.role || '').toLowerCase().includes('pejabat'))
            || null;
          if (found) {
            return {
              jabatan: found.jabatan || 'Ketua',
              nama: found.nama || 'Pejabat Berwenang',
              nip: found.nip || '197309081998031001'
            };
          }
          return {
            jabatan: 'Ketua',
            nama: 'H. Zulkifli, S.Ag., S.H., M.H.',
            nip: '197309081998031001'
          };
        },
        resetStempelPosition() {
          this.formStempelScalePct = 100;
          this.formStempelOffsetXPx = -58;
          this.formStempelOffsetYPx = -18;
          this.formStempelOpacityPct = 85;
        },
        getStempelPreviewImgStyle() {
          const scale = Math.max(60, Math.min(160, Number(this.formStempelScalePct) || 100));
          const offsetX = (this.formStempelOffsetXPx !== undefined && !isNaN(Number(this.formStempelOffsetXPx)))
            ? Math.max(-110, Math.min(20, Number(this.formStempelOffsetXPx)))
            : -58;
          const offsetY = (this.formStempelOffsetYPx !== undefined && !isNaN(Number(this.formStempelOffsetYPx)))
            ? Math.max(-40, Math.min(30, Number(this.formStempelOffsetYPx)))
            : -18;
          const opacityPct = Math.max(50, Math.min(100, Number(this.formStempelOpacityPct) || 85));
          const imgH = Math.round(108 * scale / 100);
          return {
            position: 'absolute',
            left: `${offsetX}px`,
            bottom: `${offsetY}px`,
            height: `${imgH}px`,
            width: 'auto',
            maxWidth: 'none',
            maxHeight: 'none',
            objectFit: 'contain',
            opacity: (opacityPct / 100).toFixed(2),
            mixBlendMode: 'multiply',
            pointerEvents: 'none',
            zIndex: 3
          };
        },
        async openStempelModal() {
          if (!this.isAdminOrOperator()) return;
          this.showModalStempel = true;
          this.formStempelChanged = false;
          this.isDraggingStempel = false;
          this.formStempelScalePct = Number(this.stempelMeta && this.stempelMeta.scale_pct) || 100;
          this.formStempelOffsetXPx = (this.stempelMeta && this.stempelMeta.offset_x_px !== undefined && !isNaN(Number(this.stempelMeta.offset_x_px)))
            ? Number(this.stempelMeta.offset_x_px) : -58;
          this.formStempelOffsetYPx = (this.stempelMeta && this.stempelMeta.offset_y_px !== undefined && !isNaN(Number(this.stempelMeta.offset_y_px)))
            ? Number(this.stempelMeta.offset_y_px) : -18;
          this.formStempelOpacityPct = Number(this.stempelMeta && this.stempelMeta.opacity_pct) || 85;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.getStempelPreviewAdmin !== 'function') return;
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          if (!adminNip || !token) return;
          this.isLoadingStempel = true;
          try {
            const res = await window.PegawaiDataService.getStempelPreviewAdmin(adminNip, token);
            if (res && res.status === 'success') {
              this.hasStempelDinas = Boolean(res.has_stempel && res.dataUri);
              if (!this.formStempelChanged) {
                this.formStempelPreview = res.dataUri || '';
                this.formStempelScalePct = Number(res.scale_pct) || 100;
                this.formStempelOffsetXPx = (res.offset_x_px !== undefined && !isNaN(Number(res.offset_x_px))) ? Number(res.offset_x_px) : -58;
                this.formStempelOffsetYPx = (res.offset_y_px !== undefined && !isNaN(Number(res.offset_y_px))) ? Number(res.offset_y_px) : -18;
                this.formStempelOpacityPct = Number(res.opacity_pct) || 85;
              }
            }
          } catch (err) {
            console.warn('[Pegawai] Gagal memuat pratinjau stempel dinas:', err);
          } finally {
            this.isLoadingStempel = false;
          }
        },
        closeStempelModal() {
          if (this.isSavingStempel || this.isDeletingStempel) return;
          this.showModalStempel = false;
        },
        processStempelDinasFile(file, removeWhiteBg = false) {
          return new Promise((resolve, reject) => {
            if (!file || (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(file.name || ''))) {
              return reject(new Error('Format stempel wajib berupa gambar PNG, JPG, atau WEBP.'));
            }
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Gagal membaca file gambar stempel.'));
            reader.onload = (ev) => {
              const img = new Image();
              img.onerror = () => reject(new Error('Gambar stempel tidak valid atau rusak.'));
              img.onload = () => {
                const maxSide = 500;
                const natW = Math.max(1, img.naturalWidth || img.width);
                const natH = Math.max(1, img.naturalHeight || img.height);
                const scale = Math.min(1, maxSide / natW, maxSide / natH);
                const w = Math.max(1, Math.round(natW * scale));
                const h = Math.max(1, Math.round(natH * scale));

                const srcCanvas = document.createElement('canvas');
                srcCanvas.width = w;
                srcCanvas.height = h;
                const sCtx = srcCanvas.getContext('2d');
                sCtx.clearRect(0, 0, w, h);
                sCtx.drawImage(img, 0, 0, w, h);

                const imgData = sCtx.getImageData(0, 0, w, h);
                const data = imgData.data;

                if (removeWhiteBg) {
                  for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const a = data[i + 3];
                    if (a === 0) continue;
                    const maxC = Math.max(r, g, b);
                    const minC = Math.min(r, g, b);
                    const lum = (r + g + b) / 3;
                    const sat = maxC - minC;
                    if (sat < 35 && lum >= 225) {
                      data[i + 3] = 0;
                    } else if (sat < 35 && lum > 190) {
                      data[i + 3] = Math.round(a * ((225 - lum) / 35));
                    }
                  }
                  sCtx.putImageData(imgData, 0, 0);
                }

                let minX = w, minY = h, maxX = -1, maxY = -1;
                for (let y = 0; y < h; y++) {
                  for (let x = 0; x < w; x++) {
                    const alpha = data[((y * w + x) * 4) + 3];
                    if (alpha > 8) {
                      if (x < minX) minX = x;
                      if (x > maxX) maxX = x;
                      if (y < minY) minY = y;
                      if (y > maxY) maxY = y;
                    }
                  }
                }

                let cropX = 0, cropY = 0, cropW = w, cropH = h;
                if (maxX >= minX && maxY >= minY) {
                  const pad = 4;
                  cropX = Math.max(0, minX - pad);
                  cropY = Math.max(0, minY - pad);
                  cropW = Math.min(w - cropX, (maxX - minX + 1) + pad * 2);
                  cropH = Math.min(h - cropY, (maxY - minY + 1) + pad * 2);
                }

                const outCanvas = document.createElement('canvas');
                outCanvas.width = Math.max(1, cropW);
                outCanvas.height = Math.max(1, cropH);
                const oCtx = outCanvas.getContext('2d');
                oCtx.clearRect(0, 0, outCanvas.width, outCanvas.height);
                oCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

                const outUri = outCanvas.toDataURL('image/png');
                const byteEstimate = Math.round((outUri.split(',')[1] || '').length * 0.75);
                resolve({
                  dataUri: outUri,
                  width: outCanvas.width,
                  height: outCanvas.height,
                  sizeBytes: byteEstimate
                });
              };
              img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
          });
        },
        handleStempelDrop(ev) {
          this.isDraggingStempel = false;
          const file = ev && ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
          if (file) this.applyStempelFile(file);
        },
        handleStempelFileSelect(ev) {
          const file = ev && ev.target && ev.target.files && ev.target.files[0];
          if (file) this.applyStempelFile(file);
          if (ev && ev.target) ev.target.value = '';
        },
        async applyStempelFile(file) {
          try {
            const res = await this.processStempelDinasFile(file, this.formStempelRemoveBg);
            this.formStempelPreview = res.dataUri;
            this.formStempelChanged = true;
          } catch (err) {
            if (window.showNotify) window.showNotify('File Stempel Tidak Valid', err.message || 'Gagal memproses gambar stempel.', 'error');
          }
        },
        async saveStempelDinas() {
          if (this.isSavingStempel || this.isDeletingStempel || !this.isAdminOrOperator()) return;
          if (!window.PegawaiDataService || typeof window.PegawaiDataService.uploadStempelDinas !== 'function') {
            if (window.showNotify) window.showNotify('Error', 'Layanan upload stempel belum siap.', 'error');
            return;
          }
          const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
          const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
          if (!adminNip || !token) return;
          this.isSavingStempel = true;
          try {
            const payload = {
              scale_pct: this.formStempelScalePct,
              offset_x_px: this.formStempelOffsetXPx,
              offset_y_px: this.formStempelOffsetYPx,
              opacity_pct: this.formStempelOpacityPct
            };
            if (this.formStempelChanged && this.formStempelPreview) {
              payload.stempelDataUri = this.formStempelPreview;
            }
            const res = await window.PegawaiDataService.uploadStempelDinas(payload, adminNip, token);
            if (res && res.status === 'success') {
              this.hasStempelDinas = true;
              this.formStempelChanged = false;
              this.stempelMeta = {
                scale_pct: Number(res.scale_pct) || this.formStempelScalePct,
                offset_x_px: res.offset_x_px !== undefined ? Number(res.offset_x_px) : this.formStempelOffsetXPx,
                offset_y_px: res.offset_y_px !== undefined ? Number(res.offset_y_px) : this.formStempelOffsetYPx,
                opacity_pct: Number(res.opacity_pct) || this.formStempelOpacityPct,
                updated_at: res.updated_at || new Date().toISOString()
              };
              if (window.showNotify) window.showNotify('Stempel Disimpan ✓', 'Stempel dinas dan kalibrasi posisi berhasil diamankan ke Brankas Privat Drive.', 'success');
              this.showModalStempel = false;
            } else if (window.showNotify) {
              window.showNotify('Gagal Menyimpan Stempel', (res && res.message) || 'Tidak dapat menyimpan stempel.', 'error');
            }
          } catch (err) {
            if (window.showNotify) window.showNotify('Error Jaringan', err && err.message ? err.message : String(err), 'error');
          } finally {
            this.isSavingStempel = false;
          }
        },
        confirmDeleteStempelDinas() {
          if (this.isSavingStempel || this.isDeletingStempel || !this.hasStempelDinas) return;
          const runDelete = async () => {
            if (!window.PegawaiDataService || typeof window.PegawaiDataService.deleteStempelDinas !== 'function') return;
            const token = localStorage.getItem('transkep_session_token') || localStorage.getItem('transkep_token');
            const adminNip = (this.currentUser && this.currentUser.nip) || localStorage.getItem('transkep_active_nip') || localStorage.getItem('transkep_user_nip');
            if (!adminNip || !token) return;
            this.isDeletingStempel = true;
            try {
              const res = await window.PegawaiDataService.deleteStempelDinas(adminNip, token);
              if (res && res.status === 'success') {
                this.hasStempelDinas = false;
                this.formStempelPreview = '';
                this.formStempelChanged = false;
                if (window.showNotify) window.showNotify('Stempel Dihapus', 'Stempel dinas telah dihapus dari Brankas Privat Drive.', 'success');
              } else if (window.showNotify) {
                window.showNotify('Gagal Menghapus', (res && res.message) || 'Tidak dapat menghapus stempel.', 'error');
              }
            } catch (err) {
              if (window.showNotify) window.showNotify('Error Jaringan', err && err.message ? err.message : String(err), 'error');
            } finally {
              this.isDeletingStempel = false;
            }
          };
          if (typeof window.showCustomConfirm === 'function') {
            window.showCustomConfirm(
              'Hapus Stempel Dinas?',
              'Stempel dinas akan dihapus dari Brankas Privat dan tidak lagi menempel pada dokumen cetak Cuti.',
              runDelete
            );
          } else {
            runDelete();
          }
        }
      },
      mounted() {
        const activeMenu = (window.vueState && window.vueState.currentMenu) || localStorage.getItem('transkep_last_menu');
        if (activeMenu === 'manajemen') {
          setTimeout(() => {
            this.fetchResetQueue();
            this.loadAvatarsFromFirestore();
            this.loadTtdStatusFromServer();
          }, 1500);
        }
      }
    }).mount('#vue-manajemen-pegawai');
  });

