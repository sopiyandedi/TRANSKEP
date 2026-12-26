// ==========================================
// FILE: sk.js (Modul Surat Keputusan)
// ==========================================

// --- Source: sk/js_sortir.html ---
/* STREAMING_CHUNK:Initializing global dictionary for job groups */
  // ==========================================
  // FILE: js_sortir.html
  // FUNGSI: Sentralisasi Logika Role-Based Access
  // ==========================================

  // 1. KAMUS PEMETAAN JABATAN (ROLE DICTIONARY)
  const GROUP_TAGS = {
    '[TAG:SEMUA_PEGAWAI]': {
      label: 'Seluruh Pegawai',
      keywords: [] // Kosong, karena mencakup semua secara otomatis
    },
    '[TAG:HAKIM]': {
      label: 'Kelompok Hakim',
      keywords: ['ketua', 'wakil ketua', 'hakim']
    },
    '[TAG:KEPANITERAAN]': {
      label: 'Kelompok Kepaniteraan',
      keywords: ['panitera', 'juru sita', 'jsp', 'panmud', 'klerek', 'analis perkara']
    },
    '[TAG:KESEKRETARIATAN]': {
      label: 'Kelompok Kesekretariatan',
      keywords: ['sekretaris', 'kasubbag', 'pranata', 'operator', 'penata', 'arsiparis']
    }
  };

  /* STREAMING_CHUNK:Defining core logic for evaluating user involvement */
  // 2. MESIN CEK KETERLIBATAN PEGAWAI (CORE FILTER)
  // Digunakan oleh Tabel SK dan Tabel SOP untuk mengecek apakah seorang NIP terlibat
  // Return: { terlibat: boolean, peran: string, isGrup: boolean }
  function cekKeterlibatanPegawai(pelaksanaArr, targetNip) {
    let result = { terlibat: false, peran: '-', isGrup: false };
    
    // Jika tidak ada data pelaksana, otomatis false
    if (!pelaksanaArr || pelaksanaArr.length === 0) return result;

    // Ambil identitas lengkap target (NIP dan Jabatannya) dari state global
    const targetUser = (typeof state !== 'undefined' && state.usersList) 
        ? state.usersList.find(u => String(u.nip) === String(targetNip)) 
        : null;

    if (!targetUser) return result;

    // PRIORITAS 1: Cek Ekplisit (Apakah NIP dia disebut spesifik?)
    const exactMatch = pelaksanaArr.find(p => String(p.nip) === String(targetNip));
    if (exactMatch) {
        return { terlibat: true, peran: exactMatch.peran || '-', isGrup: false };
    }

    // PRIORITAS 2: Cek Berdasarkan Grup Jabatan (Apakah dia kena efek TAG?)
    const targetJabatan = (targetUser.jabatan || '').toLowerCase();

    for (let i = 0; i < pelaksanaArr.length; i++) {
        const p = pelaksanaArr[i];
        const tagKey = String(p.nip); // Tag disimpan memanfaatkan properti nip

        if (tagKey.startsWith('[TAG:')) {
            // Evaluasi Jika Tag SEMUA PEGAWAI
            if (tagKey === '[TAG:SEMUA_PEGAWAI]') {
                return { terlibat: true, peran: p.peran || '-', isGrup: true };
            }

            // Evaluasi Jika Kelompok Tertentu
            const dictionaryItem = GROUP_TAGS[tagKey];
            if (dictionaryItem && dictionaryItem.keywords) {
                // Memindai apakah kata kunci kamus ada di dalam string jabatan pegawai
                const isMatch = dictionaryItem.keywords.some(kw => targetJabatan.includes(kw));
                if (isMatch) {
                    return { terlibat: true, peran: p.peran || '-', isGrup: true };
                }
            }
        }
    }

    return result; // Jika lolos semua cek dan tetap false
  }

  /* STREAMING_CHUNK:Defining group target estimation simulator */
  // 3. MESIN SIMULASI ESTIMASI TARGET (Untuk UI Form Tambah Data)
  // Digunakan untuk memberi tahu Admin berapa jumlah pegawai yang tercakup di grup tersebut
  function hitungEstimasiGrup(tagKey) {
    if (!tagKey || typeof state === 'undefined' || !state.usersList) return 0;
    
    // Jika tag SEMUA, hitung semua kecuali Admin IT
    if (tagKey === '[TAG:SEMUA_PEGAWAI]') {
        return state.usersList.filter(u => u.role !== 'Admin').length;
    }

    const dictionaryItem = GROUP_TAGS[tagKey];
    if (!dictionaryItem || !dictionaryItem.keywords) return 0;

    // Filter manual berdasarkan keywords
    const count = state.usersList.reduce((acc, u) => {
        const jab = (u.jabatan || '').toLowerCase();
        const isMatch = dictionaryItem.keywords.some(kw => jab.includes(kw));
        if (isMatch && u.role !== 'Admin') return acc + 1;
        return acc;
    }, 0);

    return count;
  }

// --- Source: sk/js_sk.html ---
// ==========================================
// FILE: sk/js_sk.html (VUE.JS VERSION FULL)
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
    window.vmSkApp = Vue.createApp({
        mixins: [window.SkBuilderMixin || {}],
        data() {
            return {
                globalState: window.vueState,
                currentSkTab: 'Pegawai', // FIX: Tab Rekap menjadi default saat modul dibuka
                skSearchQuery: '',
                expandedSkRows: [],
                expandedPegawaiRows: [],
                
                showModalSkForm: false,
                modalSkMode: 'add',
                formSk: {
                    id: '', tgl_input: '', judul_sk: '', pj_sk: '',
                    link_drive: '', no_sk: '', tgl_sk: ''
                },
                tempMembers: [],
                skSearchMemberInput: '',

                // TRANSKEP: State Upload PDF/Word Smart Dual-Drop, Kunci Anti-Edit & Tanda Cek Admin
                skSelectedFile: null,
                skFileDataBase64: null,
                skFileRawBytes: null,
                skParsedWordFile: null,
                skIsParsingDoc: false,
                skProtectAntiEdit: true,
                skHasEmbeddedSig: false,
                skIsBsreSig: false,
                skParseNotice: null,
                skUnmatchedMembers: [],
                skPendingEditMembers: null,
                isUploading: false,
                isDraggingSk: false,
                isOpeningDriveSk: false,
                skDriveFolderUrl: null,

                showModalWaSk: false,
                waTargetSkObj: null,
                waSkTargets: [],
                waSkSendingMap: {},
                
                showModalWaPegawaiSk: false,
                waTargetPegawaiObj: null,
                waPegawaiSkSelected: [],
                isSendingWaPegawaiSk: false,
                firestoreSks: [],
                isFirebaseConnected: false,
                _skListenerEpoch: -1
            };
        },
        computed: {
            isAdminOrOperator() {
                if(!this.globalState.user) return false;
                const role = this.globalState.user.role.toLowerCase();
                return role.includes('admin') || role.includes('operator');
            },
            groupTagsOptions() {
                return typeof GROUP_TAGS !== 'undefined' ? GROUP_TAGS : {};
            },
            groupedSkData() {
                const mapGroup = {};
                const normLegacySkBaseId = (rawId) => {
                    const s = String(rawId || '').replace(/'/g, '').trim();
                    return /^(SK-\d{10,})-\d{1,3}$/.test(s) ? s.replace(/-\d{1,3}$/, '') : s;
                };

                (this.globalState.skList || []).forEach(sk => {
                   if (!sk || !sk.id) return;
                   if (sk.is_firebase) {
                       const docId = String(sk.id).trim();
                       const prev = mapGroup[docId] || {};
                       mapGroup[docId] = {
                           id: docId,
                           judul_sk: sk.judul_sk || prev.judul_sk || '-',
                           link_drive: (sk.link_drive && sk.link_drive !== '-') ? sk.link_drive : (prev.link_drive || '-'),
                           tgl_input: (sk.tgl_input && sk.tgl_input !== 'undefined') ? sk.tgl_input : (prev.tgl_input || '-'),
                           no_sk: sk.no_sk || prev.no_sk || '-',
                           tgl_sk: sk.tgl_sk || prev.tgl_sk || '-',
                           pj_sk: sk.pj_sk || prev.pj_sk || 'PJ. Kesekretariatan',
                           status: sk.status || prev.status || 'Aktif',
                           versi_aktif: sk.versi_aktif || prev.versi_aktif || 1,
                           members: (Array.isArray(sk.members) && sk.members.length > 0) ? sk.members : (prev.members || []),
                           revisi_history: Array.isArray(sk.revisi_history) ? sk.revisi_history : (prev.revisi_history || []),
                           naskah_utama: sk.naskah_utama || prev.naskah_utama || null,
                           lampiran: Array.isArray(sk.lampiran) ? sk.lampiran : (prev.lampiran || []),
                           template_gdoc_id: sk.template_gdoc_id || prev.template_gdoc_id || '',
                           is_firebase: true
                       };
                       return;
                   }

                   const baseId = normLegacySkBaseId(sk.id);
                   if (!baseId) return;
                   if(!mapGroup[baseId]) {
                      let fallbackPj = (sk.pj_sk && sk.pj_sk !== '-' && sk.pj_sk !== 'undefined') ? sk.pj_sk : 'PJ. Kesekretariatan';
                      let parsedData = { no_sk: '-', tgl_sk: '-', pj: fallbackPj, peran: '-' };
                      try {
                         if(sk.tugas_sk && sk.tugas_sk.startsWith('{')) {
                             let j = JSON.parse(sk.tugas_sk);
                             parsedData = { no_sk: j.no_sk || '-', tgl_sk: j.tgl_sk || '-', pj: j.pj || fallbackPj, peran: j.peran || '-' };
                         }
                      } catch(e) {}
            
                      mapGroup[baseId] = {
                         id: baseId, judul_sk: sk.judul_sk, link_drive: sk.link_drive, 
                         tgl_input: (sk.tgl_input && sk.tgl_input !== 'undefined') ? sk.tgl_input : '-',
                         no_sk: parsedData.no_sk, tgl_sk: parsedData.tgl_sk, pj_sk: parsedData.pj, members: []
                      };
                   }
                   let peran = '-';
                   try { 
                       if(sk.tugas_sk && sk.tugas_sk.startsWith('{')) peran = JSON.parse(sk.tugas_sk).peran || '-'; 
                   } catch(e) {}
                   
                   if (sk.nip && String(sk.nip).trim() !== '-') {
                       mapGroup[baseId].members.push({ nip: sk.nip, peran: peran });
                   }
                });

                // TAHAP 44: Integrasi & Realtime Sync dari Cloud Firestore
                (this.firestoreSks || []).forEach(fSk => {
                    if (!fSk || !fSk.id) return;
                    const docId = String(fSk.id).trim();
                    const prev = mapGroup[docId] || {};
                    mapGroup[docId] = {
                        id: docId,
                        judul_sk: fSk.judul_sk || prev.judul_sk || '-',
                        link_drive: (fSk.link_drive && fSk.link_drive !== '-') ? fSk.link_drive : (prev.link_drive || '-'),
                        tgl_input: fSk.tgl_input || prev.tgl_input || '-',
                        no_sk: fSk.no_sk || prev.no_sk || '-',
                        tgl_sk: fSk.tgl_sk || prev.tgl_sk || '-',
                        pj_sk: fSk.pj_sk || prev.pj_sk || 'PJ. Kesekretariatan',
                        status: fSk.status || 'Aktif',
                        versi_aktif: fSk.versi_aktif || 1,
                        members: (Array.isArray(fSk.members) && fSk.members.length > 0) ? fSk.members : (prev.members || []),
                        revisi_history: Array.isArray(fSk.revisi_history) ? fSk.revisi_history : [],
                        naskah_utama: fSk.naskah_utama || null,
                        lampiran: Array.isArray(fSk.lampiran) ? fSk.lampiran : [],
                        template_gdoc_id: fSk.template_gdoc_id || '',
                        is_firebase: true
                    };
                });

                return Object.values(mapGroup).reverse();
            },
            filteredSkData() {
                let filtered = this.groupedSkData;
                if (this.currentSkTab !== 'all' && this.currentSkTab !== 'Pegawai') {
                   filtered = filtered.filter(sk => sk.pj_sk === this.currentSkTab);
                }
                
                // FIX: Hapus limitasi role Pegawai agar mereka bisa melihat seluruh dokumen SK
                // (Transparansi penuh untuk koleksi dokumen di tab Semua SK / Filter PJ)
                
                if (this.skSearchQuery) {
                    const q = this.skSearchQuery.toLowerCase();
                    filtered = filtered.filter(sk => {
                        let matchMembers = sk.members.some(m => this.getMemberNameDisplay(m.nip).toLowerCase().includes(q));
                        return sk.judul_sk.toLowerCase().includes(q) || sk.no_sk.toLowerCase().includes(q) || matchMembers;
                    });
                }
                return filtered;
            },
            groupedSkPegawaiData() {
                let mapPegawai = {};
                if (typeof cekKeterlibatanPegawai !== 'undefined') {
                    (this.globalState.usersList || []).forEach(u => {
                        if (u.role === 'Admin') return; 
                        
                        let terlibatSks = [];
                        this.groupedSkData.forEach(sk => {
                            const cek = cekKeterlibatanPegawai(sk.members, u.nip);
                            if (cek.terlibat) {
                                terlibatSks.push({
                                    id: sk.id, judul_sk: sk.judul_sk, link_drive: sk.link_drive, 
                                    no_sk: sk.no_sk, tgl_sk: sk.tgl_sk, peran: cek.peran
                                });
                            }
                        });
                        
                        if (terlibatSks.length > 0) {
                            let readCount = 0;
                            terlibatSks.forEach(sk => {
                                if (this.isSkAcknowledged(sk.id, u.nip)) readCount++;
                            });
                            
                            const progressPercent = Math.round((readCount / terlibatSks.length) * 100);
                            
                            mapPegawai[u.nip] = {
                                nip: u.nip, nama: u.nama, jabatan: u.jabatan, no_hp: u.no_hp, skList: terlibatSks,
                                readCount: readCount,
                                progressPercent: progressPercent,
                                progressColor: progressPercent === 100 ? 'bg-emerald-500' : (progressPercent > 0 ? 'bg-amber-500' : 'bg-rose-500'),
                                textProgressColor: progressPercent === 100 ? 'text-emerald-400' : 'text-slate-500'
                            };
                        }
                    });
                }
                
                const hierarki = ["Ketua", "Wakil Ketua", "Hakim", "Panitera", "Sekretaris", "Panitera Muda Gugatan", "Panitera Muda Permohonan", "Panitera Muda Hukum", "Kepala Sub Bagian Umum dan Keuangan", "Kepala Sub Bagian Kepegawaian, ORTALA", "Kepala Sub Bagian Perencanaan, TI dan Pelaporan", "Panitera Pengganti", "Juru Sita", "Juru Sita Pengganti", "Pranata Komputer Ahli Pertama", "Operator - Penata Layanan Operasional", "Arsiparis Terampil", "Klerek - Analis Perkara Peradilan", "Penata Layanan Operasional", "Operator Layanan Operasional"];
                
                return Object.values(mapPegawai).sort((a,b) => {
                    const idxA = hierarki.findIndex(j => j.toLowerCase() === (a.jabatan || '').toLowerCase().trim());
                    const idxB = hierarki.findIndex(j => j.toLowerCase() === (b.jabatan || '').toLowerCase().trim());
                    const bobotA = idxA !== -1 ? idxA : 999;
                    const bobotB = idxB !== -1 ? idxB : 999;
                    if (bobotA === bobotB) return a.nama.localeCompare(b.nama); 
                    return bobotA - bobotB;
                });
            },
            filteredSkPegawaiData() {
                let filtered = this.groupedSkPegawaiData;
                // FIX: Tab Rekap tetap aman, hanya menampilkan data milik user sendiri (jika bukan Admin)
                if (this.globalState.user && this.globalState.user.role === 'Pegawai') {
                   filtered = filtered.filter(p => String(p.nip) === String(this.globalState.user.nip));
                }
                if (this.skSearchQuery) {
                    const q = this.skSearchQuery.toLowerCase();
                    filtered = filtered.filter(p => p.nama.toLowerCase().includes(q) || p.nip.toLowerCase().includes(q));
                }
                return filtered;
            }
        },
        methods: {
            getPjColorClass(pj) {
                if(pj === 'PJ. Manajemen') return "text-blue-400 bg-blue-500/10 border-blue-500/20";
                if(pj === 'PJ. Kepaniteraan') return "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
                if(pj === 'PJ. Kesekretariatan') return "text-amber-400 bg-amber-500/10 border-amber-500/20";
                return "text-slate-400 bg-slate-800 border-slate-700";
            },
            formatTglSk(dateStr) {
                if (!dateStr || dateStr === '-') return '-';
                try {
                    const d = new Date(dateStr);
                    if(isNaN(d.getTime())) return dateStr;
                    return d.toLocaleDateString('id-ID', {day: '2-digit', month: 'long', year: 'numeric'});
                } catch(e) { return dateStr; }
            },
            getTooltipProgress(readCount, total) {
                const unreadCount = total - readCount;
                return unreadCount > 0 ? "Kekurangan: " + unreadCount + " Dokumen SK belum dibaca" : "Sempurna! Semua Dokumen SK telah dibaca";
            },
            toggleSkDetail(id) {
                const idx = this.expandedSkRows.indexOf(id);
                if(idx !== -1) this.expandedSkRows.splice(idx, 1);
                else this.expandedSkRows.push(id);
            },
            toggleSkPegawaiDetail(nip) {
                const idx = this.expandedPegawaiRows.indexOf(nip);
                if(idx !== -1) this.expandedPegawaiRows.splice(idx, 1);
                else this.expandedPegawaiRows.push(nip);
            },
            isGroupMember(nip) {
                return String(nip).startsWith('[TAG:');
            },
            getMemberNameDisplay(nip) {
                if (this.isGroupMember(nip)) {
                    return this.groupTagsOptions[nip] ? "[GRUP] " + this.groupTagsOptions[nip].label : 'Data Dihapus';
                }
                const pns = (this.globalState.usersList || []).find(u => String(u.nip) === String(nip));
                return pns ? pns.nama : 'Data Dihapus';
            },
            getMemberJabatanDisplay(nip) {
                if (this.isGroupMember(nip)) {
                    const estimasi = typeof hitungEstimasiGrup === 'function' ? hitungEstimasiGrup(nip) : 0;
                    return "Sistem mendeteksi estimasi ±" + estimasi + " pegawai";
                }
                const pns = (this.globalState.usersList || []).find(u => String(u.nip) === String(nip));
                return pns ? pns.jabatan : '-';
            },
            openFlipbookPdf(link, judul) {
                if (typeof window.openFlipbook === 'function') {
                    window.openFlipbook(link, judul);
                }
            },
            async openSkDriveFolder() {
                if (!this.globalState.user || !this.globalState.user.nip) {
                    if(window.showNotify) window.showNotify("Akses Ditolak", "Sesi Anda tidak valid.", "error");
                    return;
                }
                const token = localStorage.getItem('transkep_session_token');
                this.isOpeningDriveSk = true;

                const newTab = window.open('about:blank', '_blank');
                if (newTab) {
                    newTab.document.write('<body style="background:#020617;color:#94a3b8;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;font-size:14px;">Menghubungkan ke Folder Google Drive TRANSKEP SK...</body>');
                }

                try {
                    const res = await window.SkDataService.getDriveFolderUrl(this.globalState.user.nip, token);
                    this.isOpeningDriveSk = false;
                    if (res && res.status === 'success' && res.url) {
                        this.skDriveFolderUrl = res.url;
                        if (newTab) {
                            newTab.location.href = res.url;
                        } else {
                            window.open(res.url, '_blank', 'noopener,noreferrer');
                        }
                    } else {
                        if (newTab) newTab.close();
                        if(window.showNotify) window.showNotify("Gagal Membuka Folder", res ? res.message : "Respon tidak valid", "error");
                    }
                } catch(err) {
                    this.isOpeningDriveSk = false;
                    if (newTab) newTab.close();
                    if(window.showNotify) window.showNotify("Error Sistem", err.message || err.toString(), "error");
                }
            },
            formatFileSize(bytes) {
                if (!bytes) return '0 B';
                if (bytes < 1024) return bytes + ' B';
                else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
                else return (bytes / 1048576).toFixed(2) + ' MB';
            },
            openSkFormModal(mode, id = null) {
                this.modalSkMode = mode;
                this.skSearchMemberInput = '';
                
                this.skSelectedFile = null;
                this.skFileDataBase64 = null;
                this.skFileRawBytes = null;
                this.skParsedWordFile = null;
                this.skIsParsingDoc = false;
                this.skProtectAntiEdit = true;
                this.skHasEmbeddedSig = false;
                this.skIsBsreSig = false;
                this.skParseNotice = null;
                this.skUnmatchedMembers = [];
                this.skPendingEditMembers = null;
                this.isUploading = false;
                this.isDraggingSk = false;
                if(this.$refs.skFileInput) this.$refs.skFileInput.value = '';
                
                if(mode === 'add') {
                    const defaultPjFromTab = ['PJ. Manajemen', 'PJ. Kepaniteraan', 'PJ. Kesekretariatan'].includes(this.currentSkTab)
                        ? this.currentSkTab
                        : '';
                    this.formSk = { id: '', tgl_input: '', judul_sk: '', pj_sk: defaultPjFromTab, link_drive: '', no_sk: '', tgl_sk: '' };
                    this.tempMembers = [];
                } else {
                    const sk = this.groupedSkData.find(s => s.id === id);
                    if(sk) {
                        this.formSk = {
                            id: sk.id, tgl_input: sk.tgl_input, judul_sk: sk.judul_sk, pj_sk: sk.pj_sk || '',
                            link_drive: sk.link_drive, no_sk: sk.no_sk !== '-' ? sk.no_sk : "", tgl_sk: sk.tgl_sk !== '-' ? sk.tgl_sk : ""
                        };
                        this.tempMembers = JSON.parse(JSON.stringify(sk.members)); 
                    }
                }
                this.showModalSkForm = true;
            },
            async processSkFiles(fileList, inputEl = null) {
                const files = Array.from(fileList || []).filter(Boolean);
                if (files.length === 0) return;

                let pdfFile = null;
                let wordFile = null;
                for (let i = 0; i < files.length; i++) {
                    const f = files[i];
                    const nm = (f.name || '').toLowerCase();
                    if (!pdfFile && (f.type === 'application/pdf' || nm.endsWith('.pdf'))) {
                        pdfFile = f;
                    } else if (!wordFile && (nm.endsWith('.docx') || nm.endsWith('.doc'))) {
                        wordFile = f;
                    }
                }

                if (!pdfFile && !wordFile) {
                    if (inputEl) inputEl.value = '';
                    if (window.showNotify) window.showNotify("Format Tidak Didukung", "Silakan unggah file .PDF (hasil Save As PDF) atau Word (.docx / .doc).", "warning");
                    return;
                }

                this.skIsParsingDoc = true;
                this.skParseNotice = null;
                this.skPendingEditMembers = null;

                try {
                    const usersList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
                    let pdfBuffer = null;

                    if (pdfFile) {
                        const resPdf = await window.SkDataService.validateAndReadPdf(pdfFile);
                        this.skFileDataBase64 = resPdf.base64;
                        this.skSelectedFile = resPdf.file;
                        pdfBuffer = await pdfFile.arrayBuffer();
                        this.skFileRawBytes = new Uint8Array(pdfBuffer);

                        if (window.SkDocParser && typeof window.SkDocParser.detectEmbeddedPdfSignature === 'function') {
                            const sigInfo = window.SkDocParser.detectEmbeddedPdfSignature(this.skFileRawBytes);
                            this.skHasEmbeddedSig = !!(sigInfo && sigInfo.isExternalOrSigned);
                            this.skIsBsreSig = !!(sigInfo && sigInfo.isBsre);
                            this.skProtectAntiEdit = !this.skHasEmbeddedSig;
                        } else {
                            this.skHasEmbeddedSig = false;
                            this.skIsBsreSig = false;
                            this.skProtectAntiEdit = true;
                        }
                    }

                    let parsed = null;
                    let sourceLabel = '';
                    if (wordFile) {
                        if (wordFile.size > 15 * 1024 * 1024) {
                            throw new Error("Ukuran file Word maksimal 15 MB.");
                        }
                        this.skParsedWordFile = wordFile;
                        const wordBuf = await wordFile.arrayBuffer();
                        if (window.SkDocParser && typeof window.SkDocParser.parseWordFile === 'function') {
                            parsed = await window.SkDocParser.parseWordFile(wordBuf, wordFile.name, usersList);
                            sourceLabel = pdfFile ? `Word (${wordFile.name}) + PDF` : `Word (${wordFile.name})`;
                        }
                    } else if (pdfFile && pdfBuffer) {
                        if (window.SkDocParser && typeof window.SkDocParser.parsePdfFile === 'function') {
                            parsed = await window.SkDocParser.parsePdfFile(pdfBuffer, pdfFile.name, usersList);
                            sourceLabel = `PDF (${pdfFile.name})`;
                        }
                    }

                    if (parsed) {
                        if (this.modalSkMode === 'add') {
                            if (parsed.judul_sk) this.formSk.judul_sk = parsed.judul_sk;
                            if (parsed.no_sk) this.formSk.no_sk = parsed.no_sk;
                            if (parsed.tgl_sk) this.formSk.tgl_sk = parsed.tgl_sk;
                            // PJ SK sengaja dibiarkan manual dipilih Admin pada modal Daftarkan SK Baru
                        } else {
                            // Ubah Data SK: pertahankan Judul, Nomor, Tanggal, & PJ sebelumnya (isi hanya jika sebelumnya kosong)
                            if (!String(this.formSk.judul_sk || '').trim() && parsed.judul_sk) this.formSk.judul_sk = parsed.judul_sk;
                            if (!String(this.formSk.no_sk || '').trim() && parsed.no_sk) this.formSk.no_sk = parsed.no_sk;
                            if (!String(this.formSk.tgl_sk || '').trim() && parsed.tgl_sk) this.formSk.tgl_sk = parsed.tgl_sk;
                        }

                        const splitRes = (window.SkDocParser && typeof window.SkDocParser.splitMatchedMembersForForm === 'function')
                            ? window.SkDocParser.splitMatchedMembersForForm(parsed.members)
                            : { matched: [], unmatched: [] };

                        if (this.modalSkMode === 'edit' && this.tempMembers.length > 0 && (splitRes.matched.length > 0 || splitRes.unmatched.length > 0)) {
                            this.skPendingEditMembers = {
                                matched: splitRes.matched,
                                unmatched: splitRes.unmatched,
                                sourceLabel
                            };
                        } else if (splitRes.matched.length > 0 || splitRes.unmatched.length > 0) {
                            this.tempMembers = splitRes.matched;
                            this.skUnmatchedMembers = splitRes.unmatched;
                        }

                        if (!parsed.hasReadableText && parsed.sourceType === 'pdf') {
                            this.skParseNotice = {
                                tone: 'warning',
                                title: 'PDF Terdeteksi Tanpa Lapisan Teks (Scan / Print-to-PDF)',
                                detail: 'File PDF berhasil dilampirkan dan siap dikunci anti-edit, namun teksnya tidak bisa dibaca otomatis. Silakan isi kolom & pilih anggota manual (atau seret file Word .docx bersamaan).'
                            };
                        } else if (wordFile && !pdfFile) {
                            this.skParseNotice = {
                                tone: 'info',
                                title: `Data Otomatis Terisi dari ${sourceLabel}`,
                                detail: `Terbaca ${splitRes.matched.length} anggota cocok` +
                                        (splitRes.unmatched.length > 0 ? ` (${splitRes.unmatched.length} perlu cek Admin)` : '') +
                                        '. Untuk mengunggah arsip ke Google Drive, seret juga file PDF hasil Save As PDF dari MS Word.'
                            };
                        } else {
                            this.skParseNotice = {
                                tone: splitRes.unmatched.length > 0 ? 'warning' : 'success',
                                title: `Auto-Fill Selesai dari ${sourceLabel}`,
                                detail: (this.modalSkMode === 'add'
                                          ? (this.formSk.pj_sk
                                              ? 'Judul, Nomor, Tanggal, PJ & Anggota terisi otomatis. '
                                              : 'Judul, Nomor, Tanggal & Anggota terisi otomatis (PJ SK pilih manual). ')
                                          : 'Judul, Nomor, Tanggal & PJ lama dipertahankan. ') +
                                        `Cocok: ${splitRes.matched.length} pegawai` +
                                        (splitRes.unmatched.length > 0 ? `, Perlu dicek Admin: ${splitRes.unmatched.length} baris.` : '.')
                            };
                        }
                    }
                } catch (err) {
                    if (inputEl) inputEl.value = '';
                    if (!this.skSelectedFile) {
                        this.skFileDataBase64 = null;
                        this.skFileRawBytes = null;
                    }
                    if (window.showNotify) window.showNotify("Pemeriksaan Berkas", err.message || err.toString(), "warning");
                } finally {
                    this.skIsParsingDoc = false;
                }
            },
            handleSkFileSelect(event) {
                this.processSkFiles(event.target && event.target.files, event.target);
            },
            handleSkFileDrop(event) {
                this.isDraggingSk = false;
                const files = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files : [];
                this.processSkFiles(files, this.$refs.skFileInput);
            },
            resolveUnmatchedMember(uid, selectedNip) {
                const idx = this.skUnmatchedMembers.findIndex(u => u.uid === uid);
                if (idx === -1 || !selectedNip) return;
                const item = this.skUnmatchedMembers[idx];
                const cleanNip = String(selectedNip).trim();
                if (!this.tempMembers.some(m => String(m.nip) === cleanNip)) {
                    this.tempMembers.push({
                        nip: cleanNip,
                        peran: item.peran || 'Anggota',
                        _matchLabel: 'Dipilih Admin'
                    });
                }
                this.skUnmatchedMembers.splice(idx, 1);
            },
            dismissUnmatchedMember(uid) {
                this.skUnmatchedMembers = this.skUnmatchedMembers.filter(u => u.uid !== uid);
            },
            applyPendingEditMembers() {
                if (!this.skPendingEditMembers) return;
                this.tempMembers = JSON.parse(JSON.stringify(this.skPendingEditMembers.matched || []));
                this.skUnmatchedMembers = JSON.parse(JSON.stringify(this.skPendingEditMembers.unmatched || []));
                this.skPendingEditMembers = null;
                if (window.showNotify) window.showNotify("Anggota Diperbarui", "Daftar anggota tim diperbarui dari dokumen.", "success");
            },
            dismissPendingEditMembers() {
                this.skPendingEditMembers = null;
            },
            handleAddMemberChange() {
                if(!this.skSearchMemberInput) return;
    
                let targetNip = null;
                const inputVal = this.skSearchMemberInput;
                const nipMatch = inputVal.match(/\((.*?)\)$/);
    
                if (nipMatch && nipMatch[1]) {
                    targetNip = nipMatch[1];
                } else {
                    const searchTxt = inputVal.toLowerCase();
                    const foundUser = (this.globalState.usersList || []).find(u => u.nama.toLowerCase().includes(searchTxt));
                    if (foundUser) {
                        targetNip = foundUser.nip;
                    } else {
                        const groupKeys = Object.keys(this.groupTagsOptions || {});
                        const foundGroupKey = groupKeys.find(key => this.groupTagsOptions[key].label.toLowerCase().includes(searchTxt));
                        if (foundGroupKey) targetNip = foundGroupKey;
                    }
                }
    
                if (targetNip) {
                    if(this.tempMembers.some(m => String(m.nip) === String(targetNip))) {
                        if(window.showNotify) window.showNotify("Duplikat", "Pegawai/Grup ini sudah ada di dalam daftar tim.", "warning");
                    } else {
                        const defaultPeran = targetNip.startsWith('[TAG:') ? "Sesuai Jabatan" : "Anggota";
                        this.tempMembers.push({ nip: targetNip, peran: defaultPeran });
                    }
                    this.skSearchMemberInput = ""; 
                } else {
                    if(window.showNotify) window.showNotify("Tidak Ditemukan", "Pegawai tidak ditemukan dari kata kunci tersebut.", "error");
                }
            },
            removeMember(nip) {
                this.tempMembers = this.tempMembers.filter(m => m.nip !== nip);
            },
            async submitSk() {
                if (this.isUploading) return;
                if(this.tempMembers.length === 0) {
                    if(window.showNotify) window.showNotify("Gagal Disimpan", "Daftar susunan tim tidak boleh kosong.", "error"); 
                    return;
                }
                
                if (this.modalSkMode === 'add' && !this.skFileDataBase64) {
                    if(window.showNotify) window.showNotify("Dokumen Kosong", "Mohon unggah file dokumen (.PDF) SK terlebih dahulu (bisa gunakan hasil Save As PDF dari MS Word).", "warning");
                    return;
                }

                if (this.skPendingEditMembers && window.showNotify) {
                    window.showNotify("Info Anggota", "Daftar anggota lama tetap dipertahankan saat menyimpan.", "info");
                }

                const cleanMembers = (this.tempMembers || [])
                    .map(m => ({ nip: String(m.nip || '').trim(), peran: String(m.peran || 'Anggota').trim() || 'Anggota' }))
                    .filter(m => m.nip);

                const token = localStorage.getItem('transkep_session_token');
                this.isUploading = true;

                try {
                    let finalBase64 = this.skFileDataBase64;
                    if (finalBase64 && this.skFileRawBytes && this.skProtectAntiEdit && !this.skHasEmbeddedSig) {
                        if (window.TranskepPdfSigner && typeof window.TranskepPdfSigner.protectAndSealPdf === 'function' && window.TranskepPdfSigner.isReady()) {
                            if (window.showNotify) {
                                window.showNotify("Mengunci PDF Anti-Edit...", "Sedang menyatukan halaman menjadi gambar HD anti-edit sebelum unggah ke Drive...", "info");
                            }
                            const protectedRes = await window.TranskepPdfSigner.protectAndSealPdf(this.skFileRawBytes, {
                                flatten: true,
                                seal: false,
                                signerUser: (this.globalState && this.globalState.user) ? this.globalState.user : null,
                                noSk: this.formSk.no_sk,
                                judulSk: this.formSk.judul_sk
                            });
                            if (protectedRes && protectedRes.bytes && protectedRes.bytes.length > 0) {
                                if (protectedRes.bytes.length > 14.5 * 1024 * 1024) {
                                    throw new Error("Ukuran PDF hasil flatten melebihi batas unggah 14.5 MB. Silakan perkecil dokumen terlebih dahulu.");
                                }
                                finalBase64 = window.TranskepPdfSigner.uint8ToBase64(protectedRes.bytes);
                            }
                        }
                    }

                    const payload = { 
                        ...this.formSk, 
                        members: cleanMembers,
                        fileBase64: finalBase64,
                        fileName: this.skSelectedFile ? this.skSelectedFile.name : null
                    };

                    if(window.showNotify && finalBase64) {
                        window.showNotify("Mengunggah File...", "Mohon jangan tutup jendela ini hingga proses upload ke Google Drive selesai.", "success");
                    }

                    const isEdit = (this.modalSkMode === 'edit' && !!payload.id);
                    const existingSk = isEdit ? (this.groupedSkData || []).find(s => String(s.id) === String(payload.id)) : null;
                    const docId = isEdit ? String(payload.id).trim() : ('SK-' + Date.now());
                    const rawLink = String(payload.link_drive || '').trim();
                    const cleanLink = (rawLink === '#') ? '-' : rawLink;
                    const actorName = (this.globalState.user ? this.globalState.user.nama : "Admin");
                    const revHistory = (existingSk && Array.isArray(existingSk.revisi_history) && existingSk.revisi_history.length > 0)
                        ? existingSk.revisi_history
                        : [{
                            versi: (existingSk && Number(existingSk.versi_aktif)) || 1,
                            tgl_revisi: payload.tgl_sk || new Date().toISOString().split('T')[0],
                            catatan: isEdit ? "Pembaruan SK via Form Input" : "Pendaftaran SK Baru via Form Input",
                            oleh: actorName
                        }];

                    const canonicalPayload = {
                        ...payload,
                        id: docId,
                        tgl_input: payload.tgl_input || new Date().toISOString().split('T')[0],
                        link_drive: cleanLink,
                        status: (existingSk && existingSk.status) || "Aktif",
                        versi_aktif: (existingSk && Number(existingSk.versi_aktif)) || 1,
                        naskah_utama: (existingSk && existingSk.naskah_utama) ? existingSk.naskah_utama : null,
                        lampiran: (existingSk && Array.isArray(existingSk.lampiran)) ? existingSk.lampiran : [],
                        template_gdoc_id: (existingSk && existingSk.template_gdoc_id) || '',
                        members: cleanMembers,
                        revisi_history: revHistory
                    };

                    let res = null;
                    if (window.SkDataService && typeof window.SkDataService.saveSk === 'function') {
                        res = await window.SkDataService.saveSk(canonicalPayload, this.globalState.user.nip, token);
                    } else if (typeof TranskepFirebase !== 'undefined' && TranskepFirebase.isReady()) {
                        await TranskepFirebase.saveSkToFirestore(canonicalPayload);
                        res = { status: 'success', id: docId, message: 'Data SK berhasil disimpan ke Cloud Firestore.' };
                    } else {
                        throw new Error("Layanan penyimpanan SK belum siap.");
                    }

                    this.isUploading = false;
                    if (res && res.status === 'success') {
                        this.showModalSkForm = false;
                        if(window.showNotify) window.showNotify("SK Tersimpan 🔥", res.message, "success");
                        if(typeof syncAllServerData === 'function') syncAllServerData(); 
                    } else {
                        if(window.showNotify) window.showNotify("Gagal Simpan", res ? res.message : "Gagal menyimpan data", "error");
                    }
                } catch (err) {
                    this.isUploading = false;
                    if(window.showNotify) window.showNotify("Error Sistem", err.message || err.toString(), "error");
                }
            },
            deleteSkRecord(id) {
                const token = localStorage.getItem('transkep_session_token');
                if(window.showCustomConfirm) {
                    window.showCustomConfirm("Hapus Surat Keputusan", "Anda yakin ingin menghapus seluruh catatan keikutsertaan penugasan pada SK ini?", async () => {
                        // OPTIMISTIC DELETE SK TAHAP 4 (0ms)
                        const backupSk = [...(this.globalState.skList || [])];
                        const backupAck = [...(this.globalState.skAckList || [])];
                        this.globalState.skList = this.globalState.skList.filter(s => String(s.id) !== String(id));
                        this.globalState.skAckList = (this.globalState.skAckList || []).filter(a => String(a.sk_id) !== String(id));
                        if(window.showNotify) window.showNotify("SK Dihapus ⚡", "Dokumen SK telah dihapus dari daftar (0ms).", "info");

                        try {
                            if (typeof TranskepFirebase !== 'undefined' && TranskepFirebase.isReady()) {
                                try {
                                    await TranskepFirebase.deleteSkFromFirestore(id);
                                } catch (e) {
                                    console.warn("Firestore delete warning:", e);
                                }
                            }
                            let res = null;
                            if (typeof google !== 'undefined' && google.script && google.script.run) {
                                res = await window.SkDataService.deleteSk(id, this.globalState.user.nip, token);
                            } else {
                                res = { status: 'success', message: 'Dokumen SK berhasil dihapus dari Cloud Firestore.' };
                            }
                            if (!res || res.status !== 'success') {
                                this.globalState.skList = backupSk; this.globalState.skAckList = backupAck;
                                if(window.showNotify) window.showNotify("Gagal Hapus SK", (res ? res.message : "Gagal menghapus data.") + " (Data dikembalikan)", "error");
                            }
                        } catch (err) {
                            this.globalState.skList = backupSk; this.globalState.skAckList = backupAck;
                            if(window.showNotify) window.showNotify("Error Jaringan", (err.message || err.toString()) + " (Data dikembalikan)", "error");
                        }
                    });
                }
            },
            isSkAcknowledged(skId, nip) {
                if(!this.globalState.skAckList) return false;
                const normSk = (v) => {
                    const c = String(v || '').replace(/['"\s]/g, '').trim();
                    return /^(SK-\d{10,})-\d{1,3}$/.test(c) ? c.replace(/-\d{1,3}$/, '') : c;
                };
                const cleanSkId = normSk(skId);
                const cleanNip = String(nip || '').replace(/['"\s]/g, '').trim();
                const fromAckList = this.globalState.skAckList.some(a => normSk(a.sk_id) === cleanSkId && String(a.nip || '').replace(/['"\s]/g, '').trim() === cleanNip);
                if (fromAckList) return true;
                const fSk = (this.firestoreSks || []).find(s => normSk(s.id) === cleanSkId);
                if (!fSk) return false;
                if (fSk.acknowledgments_map && typeof fSk.acknowledgments_map === 'object' && fSk.acknowledgments_map[cleanNip]) return true;
                return !!(Array.isArray(fSk.acknowledgments) && fSk.acknowledgments.some(a => String(a.nip || '').replace(/['"\s]/g, '').trim() === cleanNip));
            },
            getSkAckDate(skId, nip) {
                if(!this.globalState.skAckList) return '';
                const normSk = (v) => {
                    const c = String(v || '').replace(/['"\s]/g, '').trim();
                    return /^(SK-\d{10,})-\d{1,3}$/.test(c) ? c.replace(/-\d{1,3}$/, '') : c;
                };
                const cleanSkId = normSk(skId);
                const cleanNip = String(nip || '').replace(/['"\s]/g, '').trim();
                let ack = this.globalState.skAckList.find(a => normSk(a.sk_id) === cleanSkId && String(a.nip || '').replace(/['"\s]/g, '').trim() === cleanNip);
                if (!ack) {
                    const fSk = (this.firestoreSks || []).find(s => normSk(s.id) === cleanSkId);
                    if (fSk) {
                        if (fSk.acknowledgments_map && typeof fSk.acknowledgments_map === 'object' && fSk.acknowledgments_map[cleanNip]) {
                            ack = fSk.acknowledgments_map[cleanNip];
                        } else if (Array.isArray(fSk.acknowledgments)) {
                            ack = fSk.acknowledgments.find(a => String(a.nip || '').replace(/['"\s]/g, '').trim() === cleanNip);
                        }
                    }
                }
                return ack && ack.tanggal_baca ? String(ack.tanggal_baca).split(' ')[0] : '';
            },
            doAcknowledgeSk(skId, nip, isAuto = false) {
                const token = localStorage.getItem('transkep_session_token');
                
                const processAck = async () => {
                    const nowRaw = new Date();
                    if(!this.globalState.skAckList) this.globalState.skAckList = [];
                    
                    this.globalState.skAckList.push({
                        id: 'ACK-TEMP', sk_id: skId, nip: nip, 
                        tanggal_baca: nowRaw.toLocaleDateString('en-GB') + ' ' + nowRaw.toLocaleTimeString('en-GB')
                    });
                    
                    if (typeof updateSidebarBadges === 'function') updateSidebarBadges(); 
                    
                    try {
                        const res = await window.SkDataService.acknowledgeSk(skId, nip, token);
                        if(res && res.status === 'success') {
                            if(!isAuto && window.showNotify) window.showNotify("Tercatat", res.message, "success");
                        } else {
                            this.globalState.skAckList = this.globalState.skAckList.filter(a => !(a.sk_id === skId && a.nip === nip));
                            if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                            if(!isAuto && window.showNotify) window.showNotify("Gagal", res ? res.message : "Gagal mencatat", "error");
                        }
                    } catch (err) { 
                        this.globalState.skAckList = this.globalState.skAckList.filter(a => !(a.sk_id === skId && a.nip === nip));
                        if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                        if(!isAuto && window.showNotify) window.showNotify("Error", err.message || err.toString(), "error"); 
                    }
                };

                if (isAuto) {
                    processAck();
                } else if (window.showCustomConfirm) {
                    window.showCustomConfirm("Tandai Sudah Dibaca?", "Dengan menekan YA, Anda menyatakan telah membaca dan memahami tugas/peran Anda di dalam Surat Keputusan (SK) ini.", processAck);
                }
            },
            markWaSent(event) {
                const el = event.currentTarget;
                el.className = "px-3 py-1.5 bg-slate-700 text-slate-400 rounded-lg transition text-xs font-bold flex items-center shadow-sm whitespace-nowrap";
                el.innerHTML = '<i class="fa-solid fa-check mr-1"></i> Terkirim';
            },
            openWaModal(skId) {
                this.waTargetSkObj = this.groupedSkData.find(s => s.id === skId);
                if(!this.waTargetSkObj) return;

                let finalWaTargets = [];
                if (typeof cekKeterlibatanPegawai !== 'undefined') {
                    (this.globalState.usersList || []).forEach(u => {
                        if (u.role === 'Admin') return;
                        const cek = cekKeterlibatanPegawai(this.waTargetSkObj.members, u.nip);
                        if (cek.terlibat) finalWaTargets.push({ user: u, peran: cek.peran });
                    });
                }
                this.waSkTargets = finalWaTargets;
                this.waSkSendingMap = {};
                this.showModalWaSk = true;
            },
            getSapaanByNip(nip) {
                const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
                if (cleanNip.length === 18) {
                    if (cleanNip.charAt(14) === '1') return 'Bapak';
                    if (cleanNip.charAt(14) === '2') return 'Ibu';
                }
                return 'Bapak/Ibu';
            },
            buildSkSingleWaMessage(pns, peranAktual) {
                const sapaan = this.getSapaanByNip(pns && pns.nip);
                const skObj = this.waTargetSkObj || {};
                return "Yth. " + sapaan + " *" + ((pns && pns.nama) || 'Pegawai') + "*,\n\n" +
                       "Kami informasikan bahwa Anda telah ditetapkan ke dalam SK *" + (skObj.judul_sk || '-') + "* sebagai *" + peranAktual + "*.\n\n" +
                       "Silakan membuka portal *TRANSKEP* untuk membaca/mengunduh PDF SK resmi serta menekan tombol *Telah Dibaca & Dipahami*:\n" +
                       "🔗 https://sso.pa-indramayu.go.id/\n\n" +
                       "Terima Kasih.\n_Sistem Kepegawaian TRANSKEP_";
            },
            generateWaLinkSk(pns, peranAktual) {
                const cleanNo = String((pns && pns.no_hp) || '').replace(/[^0-9]/g, "");
                const formattedNo = cleanNo.startsWith("0") ? "62" + cleanNo.slice(1) : cleanNo;
                return "https://api.whatsapp.com/send?phone=" + formattedNo + "&text=" + encodeURIComponent(this.buildSkSingleWaMessage(pns, peranAktual));
            },
            async sendWaSingleSkViaWaha(pns, peranAktual) {
                if (!pns || !pns.nip) return;
                if (this.waSkSendingMap[pns.nip] === 'sending') return;

                const cleanNo = String(pns.no_hp || '').replace(/[^0-9]/g, "");
                if (cleanNo.length < 9) {
                    if (window.showNotify) window.showNotify("Nomor Tidak Valid", "Nomor WA pegawai tidak ditemukan/valid.", "error");
                    return;
                }
                const svc = this.SkDataService || window.SkDataService;
                if (!svc || typeof svc.sendDirectWa !== 'function') {
                    if (window.showNotify) window.showNotify("Layanan Belum Siap", "Layanan pengiriman WAHA tidak tersedia.", "error");
                    return;
                }

                this.waSkSendingMap = { ...this.waSkSendingMap, [pns.nip]: 'sending' };
                const actorNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || localStorage.getItem('transkep_active_nip') || '';
                const token = localStorage.getItem('transkep_session_token') || '';
                try {
                    const res = await svc.sendDirectWa({
                        phone: cleanNo,
                        message: this.buildSkSingleWaMessage(pns, peranAktual),
                        kategori: 'sk_satuan',
                        target_nip: pns.nip,
                        target_nama: pns.nama
                    }, actorNip, token);
                    if (res && res.status === 'success') {
                        this.waSkSendingMap = { ...this.waSkSendingMap, [pns.nip]: 'sent' };
                        if (window.showNotify) window.showNotify("WA Terkirim", "Notifikasi SK berhasil dikirim ke " + pns.nama + " via WAHA.", "success");
                    } else {
                        this.waSkSendingMap = { ...this.waSkSendingMap, [pns.nip]: 'error' };
                        if (window.showNotify) window.showNotify("Gagal Kirim WA", (res && res.message) ? res.message : "Gagal mengirim lewat WAHA.", "error");
                    }
                } catch (err) {
                    this.waSkSendingMap = { ...this.waSkSendingMap, [pns.nip]: 'error' };
                    if (window.showNotify) window.showNotify("Error Kirim WA", err.message || err.toString(), "error");
                }
            },
            openWaPegawaiModal(nip) {
                this.waTargetPegawaiObj = this.groupedSkPegawaiData.find(p => p.nip === nip);
                if(!this.waTargetPegawaiObj) return;
                
                this.waPegawaiSkSelected = this.waTargetPegawaiObj.skList.map(sk => sk.id);
                this.isSendingWaPegawaiSk = false;
                this.showModalWaPegawaiSk = true;
            },
            toggleWaPegawaiCheckAll() {
                if(this.waTargetPegawaiObj && this.waPegawaiSkSelected.length === this.waTargetPegawaiObj.skList.length) {
                    this.waPegawaiSkSelected = [];
                } else {
                    this.waPegawaiSkSelected = this.waTargetPegawaiObj.skList.map(sk => sk.id);
                }
            },
            buildSkRekapWaMessage() {
                if (!this.waTargetPegawaiObj) return '';
                const sapaan = this.getSapaanByNip(this.waTargetPegawaiObj.nip);
                let pesan = "Yth. " + sapaan + " *" + this.waTargetPegawaiObj.nama + "*,\n\nKami informasikan bahwa Anda telah ditetapkan ke dalam daftar Surat Keputusan (SK) berikut:\n\n";
                let counter = 1;
                (this.waTargetPegawaiObj.skList || []).forEach(sk => {
                    if (this.waPegawaiSkSelected.includes(sk.id)) {
                        pesan += counter + ". *" + sk.judul_sk + "* sebagai *" + sk.peran + "*\n";
                        counter++;
                    }
                });
                pesan += "\nSilakan membuka portal *TRANSKEP* untuk membaca/mengunduh PDF SK resmi dan menekan tombol *Telah Dibaca & Dipahami*:\n🔗 https://sso.pa-indramayu.go.id/\n\nTerima Kasih.\n_Sistem Kepegawaian TRANSKEP_";
                return pesan;
            },
            async executeWaPegawai() {
                if (this.isSendingWaPegawaiSk) return;
                if (!this.waTargetPegawaiObj) return;
                if(this.waPegawaiSkSelected.length === 0) {
                    if(window.showNotify) window.showNotify("Peringatan", "Pilih minimal 1 SK untuk dikirimkan.", "error"); 
                    return;
                }
          
                const cleanNo = String(this.waTargetPegawaiObj.no_hp || '').replace(/[^0-9]/g, "");
                if(cleanNo.length < 9) {
                    if(window.showNotify) window.showNotify("Nomor Tidak Valid", "Nomor WA pegawai tidak ditemukan/valid.", "error"); 
                    return;
                }

                const svc = this.SkDataService || window.SkDataService;
                if (!svc || typeof svc.sendDirectWa !== 'function') {
                    if (window.showNotify) window.showNotify("Layanan Belum Siap", "Layanan pengiriman WAHA tidak tersedia.", "error");
                    return;
                }

                this.isSendingWaPegawaiSk = true;
                const actorNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || localStorage.getItem('transkep_active_nip') || '';
                const token = localStorage.getItem('transkep_session_token') || '';
                try {
                    const res = await svc.sendDirectWa({
                        phone: cleanNo,
                        message: this.buildSkRekapWaMessage(),
                        kategori: 'sk_rekap',
                        target_nip: this.waTargetPegawaiObj.nip,
                        target_nama: this.waTargetPegawaiObj.nama
                    }, actorNip, token);

                    if (res && res.status === 'success') {
                        const targetNama = this.waTargetPegawaiObj.nama;
                        this.showModalWaPegawaiSk = false;
                        if(window.showNotify) window.showNotify("WA Terkirim Otomatis", "Rekap SK berhasil dikirim ke " + targetNama + " via WAHA.", "success");
                    } else {
                        if(window.showNotify) window.showNotify("Gagal Kirim WA", (res && res.message) ? res.message : "Gagal mengirim rekap SK via WAHA.", "error");
                    }
                } catch (err) {
                    if(window.showNotify) window.showNotify("Error Kirim WA", err.message || err.toString(), "error");
                } finally {
                    this.isSendingWaPegawaiSk = false;
                }
            },
            executeWaPegawaiManual() {
                if (!this.waTargetPegawaiObj) return;
                if (this.waPegawaiSkSelected.length === 0) {
                    if (window.showNotify) window.showNotify("Peringatan", "Pilih minimal 1 SK untuk dikirimkan.", "error");
                    return;
                }
                const cleanNo = String(this.waTargetPegawaiObj.no_hp || '').replace(/[^0-9]/g, "");
                if (cleanNo.length < 9) {
                    if (window.showNotify) window.showNotify("Nomor Tidak Valid", "Nomor WA pegawai tidak ditemukan/valid.", "error");
                    return;
                }
                const formattedNo = cleanNo.startsWith("0") ? "62" + cleanNo.slice(1) : cleanNo;
                const waUrl = "https://api.whatsapp.com/send?phone=" + formattedNo + "&text=" + encodeURIComponent(this.buildSkRekapWaMessage());
                window.open(waUrl, "_blank", "noopener,noreferrer");
                this.showModalWaPegawaiSk = false;
                if (window.showNotify) window.showNotify("WhatsApp Dibuka", "Silakan klik tombol kirim di aplikasi WhatsApp Anda.", "success");
            },

            // ==========================================
            // TAHAP 44: CLOUD FIRESTORE METHODS
            // ==========================================
            initFirebaseSkListener() {
                if (typeof TranskepFirebase !== 'undefined' && TranskepFirebase.isReady()) {
                    const curEpoch = (typeof TranskepFirebase._authEpoch === 'number') ? TranskepFirebase._authEpoch : 0;
                    if (this._skListenerEpoch === curEpoch) return;
                    this._skListenerEpoch = curEpoch;
                    this.isFirebaseConnected = true;
                    console.log("🔥 [TRANSKEP SK] Menghubungkan listener realtime Firestore SK...");
                    TranskepFirebase.subscribeFirestoreSks((list) => {
                        this.firestoreSks = list || [];
                        console.log(`🔥 [TRANSKEP SK] Realtime Sync: ${this.firestoreSks.length} dokumen SK aktif di Firestore.`);
                    });
                }
            },
            async migrateSingleSkToFirestore(sk) {
                if (!this.isAdminOrOperator) return;
                if (!sk) {
                    if (window.showNotify) window.showNotify("Data Kosong", "Pilih dokumen SK yang ingin dimigrasikan.", "warning");
                    return;
                }

                const confirmFn = window.showCustomConfirm || ((title, msg, cb) => { if(confirm(title + "\n" + msg)) cb(); });
                confirmFn(
                    "Migrasi ke Cloud Firestore",
                    `Migrasikan dokumen "${sk.judul_sk}" (${sk.members ? sk.members.length : 0} personil) ke Cloud Firestore (transkep-314c0)?`,
                    async () => {
                        if (window.showLoading) window.showLoading("Mengirim dokumen ke Firestore...");
                        try {
                            if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
                                throw new Error("Koneksi Firebase belum siap. Pastikan Firestore aktif.");
                            }
                            await TranskepFirebase.saveSkToFirestore({
                                id: sk.id,
                                no_sk: sk.no_sk,
                                judul_sk: sk.judul_sk,
                                pj_sk: sk.pj_sk,
                                tgl_sk: sk.tgl_sk,
                                tgl_input: sk.tgl_input,
                                link_drive: sk.link_drive,
                                status: "Aktif",
                                versi_aktif: 1,
                                members: sk.members || [],
                                revisi_history: [{
                                    versi: 1,
                                    tgl_revisi: sk.tgl_sk || new Date().toISOString().split('T')[0],
                                    catatan: "Migrasi perdana dari Google Sheets",
                                    oleh: (this.globalState.user ? this.globalState.user.nama : "Admin")
                                }]
                            });
                            if (window.hideLoading) window.hideLoading();
                            if (window.showNotify) {
                                window.showNotify("Sukses ke Firestore! 🔥", "Dokumen SK berhasil tersimpan di Cloud Firestore transkep-314c0.", "success");
                            }
                        } catch (err) {
                            if (window.hideLoading) window.hideLoading();
                            if (window.showNotify) window.showNotify("Gagal Migrasi", err.message || err.toString(), "error");
                        }
                    }
                );
            },
            migrateFirstSkToFirestore() {
                const list = this.groupedSkData;
                if (!list || list.length === 0) {
                    if (window.showNotify) window.showNotify("Data Kosong", "Belum ada dokumen SK untuk dimigrasikan.", "warning");
                    return;
                }
                const targetSk = list.find(s => !s.is_firebase) || list[0];
                this.migrateSingleSkToFirestore(targetSk);
            }
        },
        mounted() {
            const activeMenu = (window.vueState && window.vueState.currentMenu) || (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_last_menu') : null);
            if (!activeMenu || activeMenu === 'sk') {
                this.initFirebaseSkListener();
            }
        }
    }).mount('#vue-sk-app');
});

// TRANSKEP: Sambungkan ulang listener realtime SK bila sempat terputus pasca logout->login
window.renderSkView = function() {
    if (window.SkDataService && typeof window.SkDataService.initRealtimeSync === 'function') {
        window.SkDataService.initRealtimeSync();
    }
    if (window.vmSkApp && typeof window.vmSkApp.initFirebaseSkListener === 'function') {
        window.vmSkApp.initFirebaseSkListener();
    }
};
