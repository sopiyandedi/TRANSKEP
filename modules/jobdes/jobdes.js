// ==========================================
// FILE: jobdes.js (TRANSKEP Modular)
// ENGINE: TRANSKEP Core v1.0.0
// ==========================================

// --- Source: jobdes/js_jobdes.html ---
function escapeHtml(str) {
      if (!str) return '';
      return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
  }

  function pormatTugasRapi(text) {
      if (!text) return '-';
      var lines = text.split('\n');
      var htmlResult = '';

      lines.forEach(function(line) {
          var trimmed = line.trim();
          if (!trimmed) return;
          var match = trimmed.match(/^(\d+\.|[a-zA-Z]\.|[-*])\s*(.*)/);

          if (match) {
              var bullet = escapeHtml(match[1]); 
              var content = escapeHtml(match[2]); 
              var isSubList = /^[a-zA-Z]\./.test(match[1]); 
              var paddingKiri = isSubList ? 'padding-left: 20px;' : ''; 
              htmlResult += '<div style="display: flex; margin-bottom: 6px; line-height: 1.5; text-align: justify; ' + paddingKiri + '">' +
                              '<div style="flex-shrink: 0; min-width: 24px; font-weight: 500;">' + bullet + '</div>' +
                              '<div style="flex-grow: 1;">' + content + '</div>' +
                            '</div>';
          } else {
              htmlResult += '<div style="text-align: justify; margin-bottom: 6px; line-height: 1.5;">' + escapeHtml(trimmed) + '</div>';
          }
      });
      return htmlResult;
  }

  window.formatListJobdes = pormatTugasRapi;

  window.jobdesConfigSk = {
     dasar: "Lampiran II Surat Keputusan Ketua Pengadilan Agama Indramayu",
     nomor: "013/Kpa.W10-A2/Sk.Kp7.1/I/2025",
     tanggal: "2 Januari 2025"
  };

  document.addEventListener("DOMContentLoaded", () => {
    window.vmJobdes = Vue.createApp({
      data() {
        return {
          searchQuery: '',
          showDropdown: false,
          highlightedIndex: 0,
          
          searchAtasanQuery: '',
          showDropdownAtasan: false,
          highlightedIndexAtasan: 0,
          
          selectedNip: '',
          configSk: { ...window.jobdesConfigSk },
          modals: {
            dasarSk: false,
            editJobdes: false,
            usulan: false,
            notifAdmin: false,
            importDocx: false
          },
          importDocx: {
            isDragging: false,
            isParsing: false,
            isSaving: false,
            mode: 'replace',
            filesQueue: []
          },
          formEdit: { nip: '', nama: '', atasan: '', ikhtisar: '', pokok: '', tambahan: '', tanggung: '', hasil: '' },
          formUsulan: { namaPegawai: '', isi: '' },
          notifUsulan: [],
          isFullscreen: false,
          isLoadingWa: false,
          isLoadingForm: false,
          firestoreJobdes: [],
          isFirebaseConnected: false,
          _jobdesListenerEpoch: -1
        };
      },
      computed: {
        globalState() {
          return window.vueState || {};
        },
        matchedCount() {
          return (this.importDocx.filesQueue || []).filter(f => f.matched && f.nip).length;
        },
        unmatchedCount() {
          return (this.importDocx.filesQueue || []).filter(f => !f.matched || !f.nip).length;
        },
        hasAdminAccess() {
          const role = (this.globalState.user?.role || "").toLowerCase().trim();
          return role.includes('admin') || role.includes('operator') || role.includes('super');
        },
        hasAtasanAccess() {
          const role = (this.globalState.user?.role || "").toLowerCase();
          return role.includes('atasan') || role.includes('pejabat') || role.includes('ketua') || this.hasAdminAccess;
        },
        filteredUsers() {
          if (!this.searchQuery) return [];
          const q = this.searchQuery.toLowerCase();
          return (this.globalState.usersList || []).filter(u =>
              (u.nama && u.nama.toLowerCase().includes(q)) ||
              (u.jabatan && u.jabatan.toLowerCase().includes(q)) ||
              (u.nip && u.nip.includes(q))
          );
        },
        listAtasan() {
           return (this.globalState.usersList || []).filter(usr => {
              const uRole = (usr.role || "").toLowerCase();
              return uRole.includes('atasan') || uRole.includes('pejabat') || uRole.includes('admin') || uRole.includes('super');
           });
        },
        filteredAtasan() {
          if (!this.searchAtasanQuery) return this.listAtasan;
          const q = this.searchAtasanQuery.toLowerCase();
          return this.listAtasan.filter(u =>
              (u.nama && u.nama.toLowerCase().includes(q)) ||
              (u.jabatan && u.jabatan.toLowerCase().includes(q)) ||
              (u.nip && u.nip.includes(q))
          );
        },
        selectedUser() {
          return (this.globalState.usersList || []).find(u => u.nip === this.selectedNip) || null;
        },
        selectedJobdes() {
          const fJd = (this.firestoreJobdes || []).find(j => String(j.nip) === String(this.selectedNip));
          if (fJd) return fJd;

          const jd = (this.globalState.jobdesList || []).find(j => String(j.nip) === String(this.selectedNip));
          return jd || { 
            ikhtisar_jabatan: 'Deskripsi ikhtisar tugas belum diatur.', 
            tugas_pokok: '- Belum diisi.', 
            tugas_tambahan: '-', wewenang: '-', tanggung_jawab: '-', hasil_kerja: '-', bawahan_langsung: '-', atasan_nip: '' 
          };
        },
        atasanUser() {
          return (this.globalState.usersList || []).find(u => u.nip === this.selectedJobdes.atasan_nip) || { nama: '-' };
        },
        
        fmtIkhtisar() { return pormatTugasRapi(this.selectedJobdes.ikhtisar_jabatan); },
        fmtPokok() { return pormatTugasRapi(this.selectedJobdes.tugas_pokok); },
        fmtTambahan() { return pormatTugasRapi(this.selectedJobdes.tugas_tambahan); },
        fmtWewenang() { return pormatTugasRapi(this.selectedJobdes.wewenang); },
        fmtTanggung() { return pormatTugasRapi(this.selectedJobdes.tanggung_jawab); },
        fmtHasil() { return pormatTugasRapi(this.selectedJobdes.hasil_kerja); },
        fmtBawahan() { return pormatTugasRapi(this.selectedJobdes.bawahan_langsung); }
      },
      watch: {
         searchQuery(val) {
             if(val === '') this.showDropdown = false;
             this.highlightedIndex = 0; 
         },
         searchAtasanQuery(val) {
             this.highlightedIndexAtasan = 0; 
         }
      },
      methods: {
        highlightNext(type) {
            if (type === 'main') {
                if (this.highlightedIndex < this.filteredUsers.length - 1) this.highlightedIndex++;
            } else if (type === 'atasan') {
                if (this.highlightedIndexAtasan < this.filteredAtasan.length - 1) this.highlightedIndexAtasan++;
            }
        },
        highlightPrev(type) {
            if (type === 'main') {
                if (this.highlightedIndex > 0) this.highlightedIndex--;
            } else if (type === 'atasan') {
                if (this.highlightedIndexAtasan > 0) this.highlightedIndexAtasan--;
            }
        },
        selectHighlighted(type) {
            if (type === 'main' && this.showDropdown && this.filteredUsers.length > 0) {
                this.selectPegawai(this.filteredUsers[this.highlightedIndex]);
            } else if (type === 'atasan' && this.showDropdownAtasan && this.filteredAtasan.length > 0) {
                this.selectAtasan(this.filteredAtasan[this.highlightedIndexAtasan]);
            }
        },
        initView() {
           if(this.hasAdminAccess) {
              this.fetchNotifikasiAdmin();
           } else {
              if(this.globalState.user?.nip) this.selectedNip = this.globalState.user.nip;
           }
        },
        clearSearch() {
           this.searchQuery = '';
           this.showDropdown = false;
        },
        // FIX: Tambahan metode untuk hapus pencarian atasan secara instan
        clearAtasanSearch() {
           this.searchAtasanQuery = '';
           this.formEdit.atasan = ''; 
           this.showDropdownAtasan = true; 
        },
        selectPegawai(u) {
           this.searchQuery = u.nama;
           this.selectedNip = u.nip;
           this.showDropdown = false;
        },
        selectAtasan(sup) {
           this.formEdit.atasan = sup.nip;
           this.searchAtasanQuery = sup.nama + " (" + sup.jabatan + ")";
           this.showDropdownAtasan = false;
        },
        saveDasarSk() {
           window.jobdesConfigSk = { ...this.configSk };
           this.modals.dasarSk = false;
           (typeof showNotify === "function" ? showNotify("success" === "error" ? "Peringatan" : "Sukses", "Kop Dasar SK diperbarui.", "success") : alert("Kop Dasar SK diperbarui."));
        },
        openModalEdit() {
           if(!this.selectedNip) return;
           
           this.formEdit = {
               nip: this.selectedNip,
               nama: this.selectedUser.nama,
               atasan: this.selectedJobdes.atasan_nip,
               ikhtisar: this.selectedJobdes.ikhtisar_jabatan,
               pokok: this.selectedJobdes.tugas_pokok,
               tambahan: this.selectedJobdes.tugas_tambahan,
               wewenang: this.selectedJobdes.wewenang || "-", 
               tanggung: this.selectedJobdes.tanggung_jawab,
               hasil: this.selectedJobdes.hasil_kerja,
               bawahan: this.selectedJobdes.bawahan_langsung || '-'
           };
           
           const atasanObj = this.listAtasan.find(a => a.nip === this.selectedJobdes.atasan_nip);
           this.searchAtasanQuery = atasanObj ? atasanObj.nama + " (" + atasanObj.jabatan + ")" : '';
           
           this.modals.editJobdes = true;
        },
        async submitEditJobdes() {
           if (this.isLoadingForm) return;
           if(!this.formEdit.atasan) {
               (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Pilih Verifikator Atasan dari dropdown yang tersedia.", "error") : alert("Pilih Verifikator Atasan dari dropdown yang tersedia."));
               return;
           }
           
           this.isLoadingForm = true;
           const payload = {
              nip: this.formEdit.nip,
              atasan_nip: this.formEdit.atasan,
              dasar_lampiran: "-",
              ikhtisar_jabatan: this.formEdit.ikhtisar,
              tugas_pokok: this.formEdit.pokok,
              tugas_tambahan: this.formEdit.tambahan,
              wewenang: this.formEdit.wewenang || "-", 
              tanggung_jawab: this.formEdit.tanggung,
              hasil_kerja: this.formEdit.hasil,
              bawahan_langsung: this.formEdit.bawahan || '-'
           };

           const token = localStorage.getItem('transkep_session_token');
           try {
               const res = await window.JobdesDataService.saveJobdes(payload, this.globalState.user.nip, token);
               this.isLoadingForm = false;
               this.modals.editJobdes = false;
               if (res && res.status === 'success') {
                   (typeof showNotify === "function" ? showNotify("success" === "error" ? "Peringatan" : "Sukses", res.message, "success") : alert(res.message));
                   
                   let existingIdx = this.globalState.jobdesList.findIndex(j => j.nip === payload.nip);
                   if (existingIdx > -1) {
                       this.globalState.jobdesList[existingIdx] = payload;
                   } else {
                       this.globalState.jobdesList.push(payload);
                   }
               } else {
                   (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Gagal: " + (res ? res.message : "Gagal menyimpan data"), "error") : alert("Gagal: " + (res ? res.message : "Gagal menyimpan data")));
               }
           } catch (err) {
               this.isLoadingForm = false;
               this.modals.editJobdes = false;
               (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Error Jaringan", "error") : alert("Error Jaringan"));
           }
        },
        openModalUsulan() {
           if(!this.selectedNip) {
              (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Pilih pegawai dulu.", "error") : alert("Pilih pegawai dulu.")); 
              return; 
           }
           this.formUsulan = { namaPegawai: this.selectedUser.nama, isi: '' };
           this.modals.usulan = true;
        },
        async submitUsulan() {
           if (this.isLoadingForm) return;
           this.isLoadingForm = true;
           const payload = {
              nip_pegawai: this.selectedNip,
              nama_pegawai: this.formUsulan.namaPegawai,
              nama_pengusul: this.globalState.user.nama || 'Unknown',
              isi_usulan: this.formUsulan.isi
           };
           const token = localStorage.getItem('transkep_session_token');
           try {
               const res = await window.JobdesDataService.saveUsulan(payload, this.globalState.user.nip, token);
               this.isLoadingForm = false;
               this.modals.usulan = false;
               if(res && res.status === 'success') {
                   (typeof showNotify === "function" ? showNotify("success" === "error" ? "Peringatan" : "Sukses", res.message, "success") : alert(res.message));
               } else {
                   (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Gagal kirim usulan.", "error") : alert("Gagal kirim usulan."));
               }
           } catch (err) {
               this.isLoadingForm = false;
               this.modals.usulan = false;
               (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Error koneksi.", "error") : alert("Error koneksi."));
           }
        },
        async fetchNotifikasiAdmin() {
           const token = localStorage.getItem('transkep_session_token');
           try {
               const usulanArr = await window.JobdesDataService.getUsulanMenunggu(this.globalState.user.nip, token);
               this.notifUsulan = usulanArr || [];
           } catch (err) {
               console.error("Gagal memuat notifikasi usulan:", err);
           }
        },
        async prosesSelesaiUsulan(id) {
           const token = localStorage.getItem('transkep_session_token');
           this.notifUsulan = this.notifUsulan.filter(u => u.id !== id);
           try {
               const res = await window.JobdesDataService.tandaiUsulanSelesai(id, this.globalState.user.nip, token);
               if(res && res.status === 'success') {
                   (typeof showNotify === "function" ? showNotify("success" === "error" ? "Peringatan" : "Sukses", "Usulan ditandai selesai.", "success") : alert("Usulan ditandai selesai."));
                   this.fetchNotifikasiAdmin();
               }
           } catch (err) {
               console.error("Gagal memproses selesai usulan:", err);
           }
        },
        async sendJobdesWa() {
           if(!this.selectedNip || !this.selectedUser) {
               (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Silakan pilih pegawai terlebih dahulu.", "error") : alert("Silakan pilih pegawai terlebih dahulu.")); 
               return; 
           }
           
           this.isLoadingWa = true;

           let noWaRaw = this.selectedUser.no_wa || this.selectedUser.no_hp || "";
           let noWaClean = String(noWaRaw).replace(/\D/g, ''); 
           if (noWaClean.startsWith('0')) noWaClean = '62' + noWaClean.substring(1); 

           const template = document.getElementById('templateCetakJobdes');
           const tempNode = template.cloneNode(true);
           
           tempNode.querySelector('#prtJudulSk').innerText = this.configSk.dasar;
           tempNode.querySelector('#prtNoSk').innerText = this.configSk.nomor;
           tempNode.querySelector('#prtTglSk').innerText = this.configSk.tanggal;
           tempNode.querySelector('#prtJabatan').innerText = document.getElementById('jdPrevNamaJabatan').innerText;
           tempNode.querySelector('#prtAtasan').innerText = document.getElementById('jdPrevAtasan').innerText;
           tempNode.querySelector('#prtNama').innerText = document.getElementById('jdPrevNama').innerText;
           tempNode.querySelector('#prtNip').innerText = document.getElementById('jdPrevNip').innerText;
           tempNode.querySelector('#prtPangkat').innerText = document.getElementById('jdPrevPangkat').innerText;
           
           tempNode.querySelector('#prtIkhtisar').innerHTML = document.getElementById('jdPrevIkhtisar').innerHTML;
           tempNode.querySelector('#prtPokok').innerHTML = document.getElementById('jdPrevPokok').innerHTML;
           tempNode.querySelector('#prtTambahan').innerHTML = document.getElementById('jdPrevTambahan').innerHTML;
            const elWew = tempNode.querySelector('#prtWewenang');
            const elPrevWew = document.getElementById('jdPrevWewenang');
            if (elWew && elPrevWew) elWew.innerHTML = elPrevWew.innerHTML;
           tempNode.querySelector('#prtTanggung').innerHTML = document.getElementById('jdPrevTanggung').innerHTML;
           tempNode.querySelector('#prtHasil').innerHTML = document.getElementById('jdPrevHasil').innerHTML;
            const elBwh = tempNode.querySelector('#prtBawahan');
            const elPrevBwh = document.getElementById('jdPrevBawahan');
            if (elBwh && elPrevBwh) elBwh.innerHTML = elPrevBwh.innerHTML;

           const printHTML = '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">' + document.getElementById('styleCetakJobdes').outerHTML + '</head><body>' + tempNode.querySelector('#contentCetakJobdes').outerHTML + '</body></html>';
           const fileName = "Uraian_Tugas_" + this.selectedUser.nama.replace(/[^a-zA-Z0-9]/g, "_");
           const token = localStorage.getItem('transkep_session_token');

           try {
               const res = await window.JobdesDataService.createPdfJobdes(printHTML, fileName, this.globalState.user.nip, token);
               this.isLoadingWa = false;
               if(res && res.status === 'success') {
                   let pesanWa = `Yth. Bapak/Ibu *${this.selectedUser.nama}*,\n\nBerikut kami sampaikan dokumen *Uraian Tugas / Job Description* resmi Anda.\n\nUnduh dokumen PDF: ${res.url}\n\nTerima Kasih.\n_Sistem Kepegawaian TRANSKEP_`;
                   let waLink = "https://api.whatsapp.com/send?text=" + encodeURIComponent(pesanWa);
                   if (noWaClean) waLink = "https://api.whatsapp.com/send?phone=" + noWaClean + "&text=" + encodeURIComponent(pesanWa);
                   window.open(waLink, "_blank", "noopener,noreferrer");
               } else {
                   (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Gagal: " + (res ? res.message : "Gagal membuat dokumen PDF"), "error") : alert("Gagal: " + (res ? res.message : "Gagal membuat dokumen PDF")));
               }
           } catch (err) {
               this.isLoadingWa = false;
               (typeof showNotify === "function" ? showNotify("error" === "error" ? "Peringatan" : "Sukses", "Error Koneksi Jaringan", "error") : alert("Error Koneksi Jaringan"));
           }
        },

        loadUsulanMenungguIfAdmin() {
          if (!this.hasAdminAccess || this._usulanFetchedOnce) return;
          const token = localStorage.getItem('transkep_session_token');
          if (this.globalState.user && this.globalState.user.nip && window.JobdesDataService && typeof window.JobdesDataService.getUsulanMenunggu === 'function') {
            this._usulanFetchedOnce = true;
            window.JobdesDataService.getUsulanMenunggu(this.globalState.user.nip, token)
              .then(res => { if (res && res.length) this.notifUsulan = res; })
              .catch(() => { this._usulanFetchedOnce = false; });
          }
        },
        // ==========================================
        // CLOUD FIRESTORE REALTIME SYNC & MIGRATION
        // ==========================================
        initFirebaseJobdesListener() {
          if (typeof TranskepFirebase !== 'undefined' && TranskepFirebase.isReady()) {
            const curEpoch = (typeof TranskepFirebase._authEpoch === 'number') ? TranskepFirebase._authEpoch : 0;
            if (this._jobdesListenerEpoch === curEpoch) return;
            this._jobdesListenerEpoch = curEpoch;
            this.isFirebaseConnected = true;
            console.log("🔥 [TRANSKEP Jobdes] Menghubungkan listener realtime Firestore Jobdes...");
            TranskepFirebase.subscribeFirestoreJobdes((list) => {
              this.firestoreJobdes = list || [];
              console.log(`🔥 [TRANSKEP Jobdes] Realtime Sync: ${this.firestoreJobdes.length} dokumen Jobdes di Firestore.`);
              
              // Sinkronkan ke globalState.jobdesList
              if (window.vueState && Array.isArray(window.vueState.jobdesList)) {
                this.firestoreJobdes.forEach(fJd => {
                  const idx = window.vueState.jobdesList.findIndex(j => String(j.nip) === String(fJd.nip));
                  if (idx > -1) {
                    window.vueState.jobdesList[idx] = { ...window.vueState.jobdesList[idx], ...fJd, is_firebase: true };
                  } else {
                    window.vueState.jobdesList.push({ ...fJd, is_firebase: true });
                  }
                });
              }
            });

            // Listener usulan reposisi realtime
            TranskepFirebase.subscribeFirestoreUsulanJobdes((usulanList) => {
              const pending = (usulanList || []).filter(u => u.status === 'Menunggu');
              if (pending.length > 0) {
                this.notifUsulan = pending;
              }
            });
          }
        },

        async migrateAllJobdesToFirestore() {
          if (!this.hasAdminAccess) return;
          const list = this.globalState.jobdesList || [];
          if (!list || list.length === 0) {
            if (window.showNotify) window.showNotify("Data Kosong", "Belum ada data Jobdes di Spreadsheet untuk dimigrasikan.", "warning");
            return;
          }

          const confirmFn = window.showCustomConfirm || ((title, msg, cb) => { if(confirm(title + "\n" + msg)) cb(); });
          confirmFn(
            "Migrasi Jobdes ke Cloud Firestore",
            `Apakah Anda ingin memigrasikan seluruh ${list.length} data Uraian Tugas Pegawai ke Cloud Firestore (transkep-314c0)?`,
            async () => {
              if (window.showLoading) window.showLoading(`Memigrasikan data ke Firestore...`);
              try {
                if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
                  throw new Error("Koneksi Firebase Firestore belum siap. Pastikan konfigurasi aktif.");
                }
                let count = 0;
                for (const item of list) {
                  if (!item.nip) continue;
                  await TranskepFirebase.saveJobdesToFirestore({
                    nip: item.nip,
                    atasan_nip: item.atasan_nip || '',
                    dasar_lampiran: item.dasar_lampiran || '-',
                    ikhtisar_jabatan: item.ikhtisar_jabatan || '',
                    tugas_pokok: item.tugas_pokok || '',
                    tugas_tambahan: item.tugas_tambahan || '',
                    tanggung_jawab: item.tanggung_jawab || '',
                    hasil_kerja: item.hasil_kerja || '',
                    updated_by: (this.globalState.user ? this.globalState.user.nama : "Admin")
                  });
                  count++;
                  if (window.showLoading && count % 5 === 0) {
                    window.showLoading(`Memigrasikan ${count} / ${list.length} data ke Firestore...`);
                  }
                }
                if (window.hideLoading) window.hideLoading();
                if (window.showNotify) {
                  window.showNotify("Sukses Migrasi! 🔥", `${count} dokumen Uraian Tugas resmi tersimpan di Cloud Firestore (koleksi jobdes_documents).`, "success");
                }
              } catch (err) {
                if (window.hideLoading) window.hideLoading();
                if (window.showNotify) window.showNotify("Gagal Migrasi", err.message || err.toString(), "error");
              }
            }
          );
        },

        // ==========================================
        // SMART BULK IMPORT WORD (.DOCX) METHODS
        // ==========================================
        openModalImportDocx() {
          this.importDocx.isDragging = false;
          this.importDocx.isParsing = false;
          this.importDocx.isSaving = false;
          this.importDocx.filesQueue = [];
          this.importDocx.mode = 'replace';
          this.modals.importDocx = true;
        },
        closeModalImportDocx() {
          this.modals.importDocx = false;
        },
        handleFileInputChange(e) {
          const files = e.target.files;
          if (files && files.length > 0) {
            this.processDocxFiles(Array.from(files));
          }
          if (this.$refs.docxFileInput) {
            this.$refs.docxFileInput.value = '';
          }
        },
        handleFileDrop(e) {
          this.importDocx.isDragging = false;
          const files = e.dataTransfer.files;
          if (files && files.length > 0) {
            this.processDocxFiles(Array.from(files));
          }
        },
        extractNipFromDoc(text, filename) {
          // 1. Prioritas 1: Cek dari nama file terlebih dahulu
          const mFile = (filename || '').match(/\b(19\d{16}|20\d{16})\b/);
          if (mFile) return mFile[1];

          // 2. Prioritas 2: Cek dari teks isi dokumen (pola NIP 18 digit)
          const mText = (text || '').match(/(?:NIP\s*[:.\s]*)?\b(19\d{16}|20\d{16})\b/i);
          if (mText) return mText[1];

          return null;
        },
                parseDocxSections(rawText, matchedNip = '', matchedNama = '') {
          if (!rawText) return { ikhtisar: [], pokok: [], tambahan: [], wewenang: [], tanggung: [], hasil: [], bawahan: [] };
          const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);

          const sections = {
            ikhtisar: [],
            pokok: [],
            tambahan: [],
            wewenang: [],
            tanggung: [],
            hasil: [],
            bawahan: []
          };

          let currentSection = 'header';
          const hasExplicitIkhtisar = /(?:(?:I|A|1)[\.\)]\s*)?(?:ikhtisar\s+jabatan|ikhtisar)\b/i.test(rawText);
          const isStopFooter = /^(?:mengetahui|ketua\s+|sekretaris\s+|panitera\s+|pejabat\s+penilai|ditetapkan\s+di|indramayu,\s*\d+)/i;

          // Helper: Deteksi menyeluruh apakah baris ini adalah metadata/biodata/kop/judul yang harus disaring
          const isNoiseOrBiodata = (str) => {
            if (!str) return true;
            // Bersihkan bullet atau penomoran di depan terlebih dahulu
            const text = str.replace(/^(\d+[\.\)]|[a-zA-Z][\.\)]|[-–—•*▪▫◦●])\s*/, '').trim().toLowerCase();
            if (text.length < 3) return true;

            // 1. NIP Pegawai (Pola NIP kata kunci, deretan angka 8+ digit, atau kecocokan NIP terdeteksi)
            if (/\bnip\b/i.test(text) || /n\.?i\.?p/i.test(text) || /\d{8,}/.test(text)) return true;
            if (matchedNip && text.includes(matchedNip)) return true;

            // 2. Nama Pegawai (Kata kunci nama, nama matched pegawai, atau gelar akademik pendek)
            if (/\bnama\b/i.test(text)) return true;
            if (matchedNama && text.includes(matchedNama.toLowerCase().split(',')[0].trim())) return true;
            if (text.length < 60 && /(?:,\s*(?:s\.h|s\.ag|m\.h|s\.kom|s\.e|a\.md|s\.sos|m\.m|m\.si|s\.h\.i|lc|s\.pd|m\.a)\b|^(?:drs|dr|h\.|hj\.|ir)\b)/i.test(text)) return true;

            // 3. Judul / Dokumen / Tupoksi
            if (/^(?:uraian\s+tugas(?:\s+jabatan)?|job\s+description|daftar\s+rincian\s+tugas(?:\s+jabatan)?|rincian\s+tugas(?:\s+jabatan)?|tupoksi)/i.test(text)) return true;
            if (/^uraian\s+tugas\s*$/i.test(text)) return true;

            // 4. Pangkat / Golongan / Ruang
            if (/^(?:pangkat(?:\s*\/\s*golongan|\s*\/\s*gol)?|golongan|gol(?:\.|\/)|ruang)\b/i.test(text)) return true;

            // 5. Jabatan / Nama Jabatan
            if (/^(?:nama\s+jabatan|jabatan)\b/i.test(text)) return true;

            // 6. Unit Kerja / Satker / Instansi
            if (/^(?:unit\s+kerja|satuan\s+kerja|instansi|satker|pegawai\s+pengadilan|pengadilan\s+agama|mahkamah\s+agung)/i.test(text)) return true;

            // 7. Atasan Langsung
            if (/^atasan(?:\s+langsung)?\b/i.test(text)) return true;

            // 8. SK / Lampiran / Nomor / Tanggal
            if (/^(?:lampiran|surat\s+keputusan|keputusan|nomor|no|tanggal|tgl)\b/i.test(text)) return true;

            return false;
          };

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];

            // Cek jika sudah masuk area footer / tanda tangan
            if (currentSection !== 'header' && isStopFooter.test(line)) {
              break;
            }

            // Bersihkan bullet di awal baris
            const cleanLine = line.replace(/^(\d+[\.\)]|[a-zA-Z][\.\)]|[-–—•*▪▫◦●])\s*/, '').trim();

            // 1. Cek Heading I: IKHTISAR JABATAN
            const mIkhtisar = line.match(/^(?:(?:I|A|1)[\.\)]\s*)?(?:ikhtisar\s+jabatan|ikhtisar)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mIkhtisar) {
              currentSection = 'ikhtisar';
              const remainder = (mIkhtisar[1] || '').trim();
              if (remainder.length >= 5 && !isNoiseOrBiodata(remainder)) {
                sections.ikhtisar.push(remainder);
              }
              continue;
            }

            // 2. Cek Heading II: URAIAN TUGAS POKOK
            const mPokok = line.match(/^(?:(?:II|B|2)[\.\)]\s*)?(?:uraian\s+tugas\s+pokok|tugas\s+pokok)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mPokok) {
              currentSection = 'pokok';
              const remainder = (mPokok[1] || '').trim();
              if (remainder.length >= 3 && !isNoiseOrBiodata(remainder)) {
                sections.pokok.push(remainder);
              }
              continue;
            }

            // 3. Cek Heading III: TUGAS TAMBAHAN
            const mTambahan = line.match(/^(?:(?:III|C|3)[\.\)]\s*)?(?:uraian\s+tugas\s+tambahan|tugas\s+tambahan)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mTambahan) {
              currentSection = 'tambahan';
              const remainder = (mTambahan[1] || '').trim();
              if (remainder.length >= 3 && !isNoiseOrBiodata(remainder)) {
                sections.tambahan.push(remainder);
              }
              continue;
            }

            // 4. Cek Heading IV: WEWENANG
            const mWewenang = line.match(/^(?:(?:IV|D|4)[\.\)]\s*)?(?:wewenang|kewenangan)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mWewenang) {
              currentSection = 'wewenang';
              const remainder = (mWewenang[1] || '').trim();
              if (remainder.length >= 3 && !isNoiseOrBiodata(remainder)) {
                sections.wewenang.push(remainder);
              }
              continue;
            }

            // 5. Cek Heading V / IV: TANGGUNG JAWAB
            const mTanggung = line.match(/^(?:(?:V|E|5|IV|D|4)[\.\)]\s*)?(?:tanggung\s*jawab)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mTanggung) {
              currentSection = 'tanggung';
              const remainder = (mTanggung[1] || '').trim();
              if (remainder.length >= 3 && !isNoiseOrBiodata(remainder)) {
                sections.tanggung.push(remainder);
              }
              continue;
            }

            // 6. Cek Heading VI / V: HASIL KERJA
            const mHasil = line.match(/^(?:(?:VI|F|6|V|E|5)[\.\)]\s*)?(?:hasil\s+kerja)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mHasil) {
              currentSection = 'hasil';
              const remainder = (mHasil[1] || '').trim();
              if (remainder.length >= 3 && !isNoiseOrBiodata(remainder)) {
                sections.hasil.push(remainder);
              }
              continue;
            }

            // 7. Cek Heading VII / VI: BAWAHAN LANGSUNG
            const mBawahan = line.match(/^(?:(?:VII|G|7|VI|F|6)[\.\)]\s*)?(?:nama\s+jabatan\s+bawahan\s+langsung|jabatan\s+bawahan\s+langsung|bawahan\s+langsung)(?:\s*[:.\s-]\s*(.*))?$/i);
            if (mBawahan) {
              currentSection = 'bawahan';
              const remainder = (mBawahan[1] || '').trim();
              if (remainder.length >= 2 && !isNoiseOrBiodata(remainder)) {
                sections.bawahan.push(remainder);
              }
              continue;
            }

            // Cek apakah baris ini adalah biodata/noise. Jika ya, abaikan mutlak!
            if (isNoiseOrBiodata(line) || isNoiseOrBiodata(cleanLine)) {
              continue;
            }

            // Jika masih di header, hanya ambil jika tidak ada heading Ikhtisar resmi dan teks adalah kalimat substantif
            if (currentSection === 'header') {
              if (!hasExplicitIkhtisar && cleanLine.length >= 15) {
                sections.ikhtisar.push(cleanLine);
              }
              continue;
            }

            // Di dalam section aktif
            if (cleanLine.length > 0 && sections[currentSection]) {
              sections[currentSection].push(cleanLine);
            }
          }

          // DUAL-PASS FINAL SANITIZER KHUSUS IKHTISAR
          sections.ikhtisar = (sections.ikhtisar || []).filter(line => {
            if (!line || line.length < 5) return false;
            if (/\bnip\b/i.test(line) || /n\.?i\.?p/i.test(line) || /\d{6,}/.test(line)) return false;
            if (/\bnama\b/i.test(line)) return false;
            if (matchedNip && line.includes(matchedNip)) return false;
            if (matchedNama && line.toLowerCase().includes(matchedNama.toLowerCase().split(',')[0].trim())) return false;
            if (line.length < 60 && /(?:,\s*(?:s\.h|s\.ag|m\.h|s\.kom|s\.e|a\.md|s\.sos|m\.m|m\.si|s\.h\.i|lc|s\.pd|m\.a)\b|^(?:drs|dr|h\.|hj\.|ir)\b)/i.test(line)) return false;
            if (isNoiseOrBiodata(line)) return false;
            return true;
          });

          return sections;
        },
        cleanDocxTextPoints(rawText) {
          if (!rawText) return [];
          const lines = rawText.split(/\r?\n/);
          const points = [];

          const noisePatterns = [
            /^uraian\s+tugas/i,
            /^job\s+description/i,
            /^daftar\s+rincian\s+tugas/i,
            /^lampiran/i,
            /^surat\s+keputusan/i,
            /^nama\s*[:]/i,
            /^nip\s*[:]/i,
            /^jabatan\s*[:]/i,
            /^pangkat\s*[:]/i,
            /^golongan\s*[:]/i,
            /^unit\s+kerja\s*[:]/i,
            /^atasan\s+langsung\s*[:]/i,
            /^ikhtisar\s+jabatan\s*[:]/i,
            /^uraian\s+tugas\s+pokok\s*[:]/i,
            /^tugas\s+pokok\s*[:]/i,
            /^tugas\s+tambahan\s*[:]/i,
            /^tanggung\s+jawab\s*[:]/i,
            /^hasil\s+kerja\s*[:]/i,
            /^indramayu,\s*\d+/i,
            /^mengetahui/i,
            /^ketua\s+pengadilan/i,
            /^pejabat\s+penilai/i,
            /^yang\s+membuat\s+pernyataan/i
          ];

          for (let i = 0; i < lines.length; i++) {
            let line = lines[i].trim();
            if (!line || line.length < 5) continue;

            const isNoise = noisePatterns.some(pattern => pattern.test(line));
            if (isNoise) continue;

            // Bersihkan bullet atau penomoran Word lama
            const cleaned = line.replace(/^(\d+[\.\)]|[a-zA-Z][\.\)]|[-–—•*▪▫◦●])\s*/, '').trim();
            if (cleaned.length >= 5) {
              points.push(cleaned);
            }
          }

          return points;
        },
        async processDocxFiles(files) {
          const docxFiles = files.filter(f => f.name.toLowerCase().endsWith('.docx'));
          if (docxFiles.length === 0) {
            if (typeof showNotify === 'function') {
              showNotify('Peringatan', 'Silakan pilih file dokumen berformat Word (.docx).', 'error');
            }
            return;
          }

          if (typeof mammoth === 'undefined') {
            if (typeof showNotify === 'function') {
              showNotify('Peringatan', 'Library Mammoth.js belum siap dimuat.', 'error');
            }
            return;
          }

          this.importDocx.isParsing = true;
          const usersList = this.globalState.usersList || [];

          for (const file of docxFiles) {
            try {
              const arrayBuffer = await file.arrayBuffer();
              const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
              const fullText = result.value || '';

              const detectedNip = this.extractNipFromDoc(fullText, file.name);

              let matchedUser = null;
              if (detectedNip) {
                matchedUser = usersList.find(u => String(u.nip) === String(detectedNip));
              }

              const matchedNama = matchedUser ? matchedUser.nama : '';
              const sections = this.parseDocxSections(fullText, detectedNip, matchedNama);

              // Ekstrak Nomor & Tanggal SK jika ada di teks
              let dasarSk = '-';
              const mNomor = fullText.match(/nomor\s*:\s*([^\r\n]+)/i);
              const mTanggal = fullText.match(/tanggal\s*:\s*([^\r\n]+)/i);
              if (mNomor && mTanggal) {
                dasarSk = "Nomor: " + mNomor[1].trim() + "\nTanggal: " + mTanggal[1].trim();
              }

              let existingPokok = '';
              let existingAtasan = '';
              let existingIkhtisar = '';
              const targetNip = matchedUser ? matchedUser.nip : (detectedNip || '');
              if (targetNip) {
                const existingJd = (this.firestoreJobdes || []).find(j => String(j.nip) === String(targetNip)) ||
                                   (this.globalState.jobdesList || []).find(j => String(j.nip) === String(targetNip));
                if (existingJd) {
                  existingPokok = existingJd.tugas_pokok || '';
                  existingAtasan = existingJd.atasan_nip || '';
                  existingIkhtisar = existingJd.ikhtisar_jabatan || '';
                }
              }

              // Tentukan tab awal yang ada isinya (prioritas pokok)
              let initialTab = 'pokok';
              if (sections.pokok.length === 0 && sections.ikhtisar.length > 0) initialTab = 'ikhtisar';

              this.importDocx.filesQueue.push({
                id: 'doc_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
                filename: file.name,
                nip: matchedUser ? matchedUser.nip : (detectedNip || ''),
                nama: matchedUser ? matchedUser.nama : '',
                jabatan: matchedUser ? matchedUser.jabatan : '',
                matched: !!matchedUser,
                atasanNip: existingAtasan || '',
                sections: sections,
                activeTab: initialTab,
                dasarSk: dasarSk,
                existingPokok: existingPokok,
                existingIkhtisar: existingIkhtisar
              });
            } catch (err) {
              console.error('Gagal mengekstrak docx:', file.name, err);
            }
          }

          this.importDocx.isParsing = false;
        },
        onManualSelectUser(item) {
          const selected = (this.globalState.usersList || []).find(u => String(u.nip) === String(item.nip));
          if (selected) {
            item.nama = selected.nama;
            item.jabatan = selected.jabatan;
            item.matched = true;

            const existingJd = (this.firestoreJobdes || []).find(j => String(j.nip) === String(selected.nip)) ||
                               (this.globalState.jobdesList || []).find(j => String(j.nip) === String(selected.nip));
            if (existingJd) {
              item.existingPokok = existingJd.tugas_pokok || '';
              if (!item.atasanNip && existingJd.atasan_nip) {
                item.atasanNip = existingJd.atasan_nip;
              }
            }
          } else {
            item.nama = '';
            item.jabatan = '';
            item.matched = false;
          }
        },
                addPointToSection(item, sectionKey) {
          if (!item.sections) item.sections = { ikhtisar: [], pokok: [], tambahan: [], wewenang: [], tanggung: [], hasil: [], bawahan: [] };
          if (!item.sections[sectionKey]) item.sections[sectionKey] = [];
          item.sections[sectionKey].push('Tuliskan butir tugas baru di sini...');
        },
        removePointFromSection(item, sectionKey, pIdx) {
          if (item.sections && item.sections[sectionKey]) {
            item.sections[sectionKey].splice(pIdx, 1);
          }
        },
        addPointToItem(item) {
          item.points.push('Melaksanakan tugas kedinasan lainnya yang diberikan atasan...');
        },
        removePointFromItem(item, pIdx) {
          item.points.splice(pIdx, 1);
        },
        removeFileFromQueue(idx) {
          this.importDocx.filesQueue.splice(idx, 1);
        },
        async submitBulkImportJobdes() {
          if (this.importDocx.isSaving) return;
          const validItems = this.importDocx.filesQueue.filter(f => {
            if (!f.matched || !f.nip) return false;
            const sec = f.sections || {};
            const total = (sec.ikhtisar || []).length + (sec.pokok || []).length + (sec.tambahan || []).length + (sec.wewenang || []).length + (sec.tanggung || []).length + (sec.hasil || []).length + (sec.bawahan || []).length;
            return total > 0;
          });

          if (validItems.length === 0) {
            if (typeof showNotify === 'function') {
              showNotify('Peringatan', 'Tidak ada data pegawai dan butir tugas valid untuk disimpan.', 'error');
            }
            return;
          }

          this.importDocx.isSaving = true;
          const adminNip = this.globalState.user ? this.globalState.user.nip : 'Admin';

          try {
            const formatSectionPoints = (arr, isNumbered = true) => {
              const list = (arr || []).map(p => p.trim()).filter(p => p.length > 0);
              if (list.length === 0) return '-';
              if (isNumbered) {
                return list.map((p, i) => `${i + 1}. ${p}`).join('\n');
              }
              return list.join('\n');
            };

            const payloads = validItems.map(item => {
              const sec = item.sections || {};

              let finalPokok = '';
              if (this.importDocx.mode === 'append' && item.existingPokok && item.existingPokok.trim() !== '' && item.existingPokok !== '- Belum diisi.') {
                const existingLines = item.existingPokok.split('\n').filter(l => l.trim().length > 0);
                const existingClean = existingLines.map(l => l.replace(/^(\d+[\.\)]|[a-zA-Z][\.\)]|[-–—•*▪▫◦●])\s*/, '').trim()).filter(l => l.length > 0);
                const combined = [...existingClean, ...(sec.pokok || [])];
                finalPokok = combined.map((p, i) => `${i + 1}. ${p.trim()}`).join('\n');
              } else {
                finalPokok = formatSectionPoints(sec.pokok, true);
              }

              const finalTambahan = formatSectionPoints(sec.tambahan, true);
              const finalWewenang = formatSectionPoints(sec.wewenang, true);
              const finalTanggung = formatSectionPoints(sec.tanggung, true);
              const finalHasil = formatSectionPoints(sec.hasil, true);
              const finalBawahan = formatSectionPoints(sec.bawahan, false);
              const finalIkhtisar = (sec.ikhtisar || []).join(' ').trim() || (item.existingIkhtisar || '-');

              return {
                nip: item.nip,
                atasan_nip: item.atasanNip || '',
                dasar_lampiran: item.dasarSk || '-',
                ikhtisar_jabatan: finalIkhtisar,
                tugas_pokok: finalPokok,
                tugas_tambahan: finalTambahan,
                wewenang: finalWewenang,
                tanggung_jawab: finalTanggung,
                hasil_kerja: finalHasil,
                bawahan_langsung: finalBawahan,
                updated_by: adminNip,
                is_firebase: true
              };
            });

            const res = await window.JobdesDataService.bulkSaveJobdesBatch(payloads, adminNip);

            // Update memori lokal Vue agar tampilan langsung tersegarkan
            payloads.forEach(p => {
              let existingIdx = this.globalState.jobdesList.findIndex(j => String(j.nip) === String(p.nip));
              if (existingIdx > -1) {
                this.globalState.jobdesList[existingIdx] = { ...this.globalState.jobdesList[existingIdx], ...p };
              } else {
                this.globalState.jobdesList.push(p);
              }

              if (this.firestoreJobdes) {
                let fIdx = this.firestoreJobdes.findIndex(j => String(j.nip) === String(p.nip));
                if (fIdx > -1) {
                  this.firestoreJobdes[fIdx] = { ...this.firestoreJobdes[fIdx], ...p };
                } else {
                  this.firestoreJobdes.push(p);
                }
              }
            });

            // Optimistic Local State Update
            payloads.forEach(p => {
              const existingIdx = (this.globalState.jobdesList || []).findIndex(j => String(j.nip) === String(p.nip));
              if (existingIdx > -1) {
                this.globalState.jobdesList[existingIdx] = {
                  ...this.globalState.jobdesList[existingIdx],
                  ...p
                };
              } else {
                if (this.globalState.jobdesList) {
                  this.globalState.jobdesList.push({ ...p });
                }
              }

              const fsIdx = (this.firestoreJobdes || []).findIndex(j => String(j.nip) === String(p.nip));
              if (fsIdx > -1) {
                this.firestoreJobdes[fsIdx] = {
                  ...this.firestoreJobdes[fsIdx],
                  ...p
                };
              } else {
                this.firestoreJobdes.push({ ...p });
              }
            });

            this.importDocx.isSaving = false;
            this.modals.importDocx = false;

            if (typeof showNotify === 'function') {
              showNotify('Sukses', `Berhasil mengimpor ${payloads.length} dokumen Uraian Tugas ke Cloud Firestore!`, 'success');
            } else {
              alert(`Berhasil mengimpor ${payloads.length} dokumen Uraian Tugas ke Cloud Firestore!`);
            }
          } catch (err) {
            this.importDocx.isSaving = false;
            console.error('Gagal import massal jobdes:', err);
            if (typeof showNotify === 'function') {
              showNotify('Error', 'Gagal menyimpan ke Cloud Firestore: ' + (err.message || err), 'error');
            } else {
              alert('Gagal menyimpan ke Cloud Firestore: ' + (err.message || err));
            }
          }
        }
      },
      mounted() {
        const activeMenu = (window.vueState && window.vueState.currentMenu) || localStorage.getItem('transkep_last_menu');
        if (activeMenu === 'jobdes') {
          this.initFirebaseJobdesListener();
          this.loadUsulanMenungguIfAdmin();
        }
      }
    }).mount('#vue-jobdes-app');
  });

  window.renderJobdesView = function() {
      if(window.vmJobdes) {
          if (typeof window.vmJobdes.initFirebaseJobdesListener === 'function') {
              window.vmJobdes.initFirebaseJobdesListener();
          }
          if (typeof window.vmJobdes.loadUsulanMenungguIfAdmin === 'function') {
              window.vmJobdes.loadUsulanMenungguIfAdmin();
          }
          if (typeof window.vmJobdes.initView === 'function') {
              window.vmJobdes.initView();
          }
      }
  };

  document.addEventListener('click', function(e) {
      if(window.vmJobdes) {
          const containerMain = document.getElementById('jdSearchContainer');
          if (window.vmJobdes.showDropdown && containerMain && !containerMain.contains(e.target)) {
              window.vmJobdes.showDropdown = false;
          }
          
          const containerAtasan = document.getElementById('jdAtasanContainer');
          if (window.vmJobdes.showDropdownAtasan && containerAtasan && !containerAtasan.contains(e.target)) {
              window.vmJobdes.showDropdownAtasan = false;
              
              const atasanObj = window.vmJobdes.listAtasan.find(a => a.nip === window.vmJobdes.formEdit.atasan);
              window.vmJobdes.searchAtasanQuery = atasanObj ? atasanObj.nama + " (" + atasanObj.jabatan + ")" : '';
          }
      }
  });

// Logika Cetak Jobdes dipisahkan ke js/cetak/cetak_jobdes.js
