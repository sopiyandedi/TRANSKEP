// ==========================================
// FILE: sop.js (Modul SOP Kedinasan)
// ==========================================

// --- Source: sop/js_sop.html ---
// ==========================================
// FILE: sop/js_sop.html (VUE.JS VERSION FULL FIX)
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
    window.vmSopApp = Vue.createApp({
        data() {
            return {
                globalState: window.vueState,
                currentSopFilter: 'Rekap per Pegawai',
                firestoreSops: [],
                isFirebaseConnected: false, // FIX: Tab Rekap menjadi default saat modul dibuka
                _sopListenerEpoch: -1,
                sopSearchQuery: '',
                expandedSopRows: [],
                expandedSopRekapRows: [],

                showModalSop: false,
                modalSopMode: 'add',
                formSop: {
                    id: '', judul_sop: '', kategori_pj: '',
                    nomor_sop: '', tanggal_pembuatan: '', tanggal_revisi: '',
                    tanggal_efektif: '', link_drive: ''
                },
                sopPelaksanaTerpilih: [],
                sopPegawaiSearchInput: '',

                // TRANSKEP: State Upload PDF/Word Smart Dual-Drop, Kunci Anti-Edit & Tanda Cek Admin SOP
                sopSelectedFile: null,
                sopFileDataBase64: null,
                sopFileRawBytes: null,
                sopParsedWordFile: null,
                sopIsParsingDoc: false,
                sopProtectAntiEdit: true,
                sopHasEmbeddedSig: false,
                sopIsBsreSig: false,
                sopParseNotice: null,
                sopUnmatchedPelaksana: [],
                sopPendingEditPelaksana: null,
                isUploadingSop: false,
                isDraggingSop: false,
                isOpeningDriveSop: false,
                sopDriveFolderUrl: null,

                showModalWaSop: false,
                waTargetSopObj: null,
                waSopTargets: [],
                waSopSendingMap: {},

                showModalWaRekapSop: false,
                waTargetRekapSopObj: null,
                waRekapSopSelected: [],
                isSendingWaRekapSop: false
            };
        },
        computed: {
            unifiedSopList() {
                const sheetList = (this.globalState && this.globalState.sopList) ? this.globalState.sopList : [];
                const fsList = this.firestoreSops || [];
                const map = new Map();
                sheetList.forEach(item => {
                    if (item.id) map.set(String(item.id), item);
                });
                fsList.forEach(item => {
                    if (item.id) {
                        const existing = map.get(String(item.id)) || {};
                        map.set(String(item.id), { ...existing, ...item, is_firebase: true });
                    }
                });
                return Array.from(map.values());
            },
            isAdminOrOperator() {
                if(!this.globalState.user) return false;
                const role = this.globalState.user.role.toLowerCase();
                return role.includes('admin') || role.includes('operator');
            },
            canManageSop() {
                return this.isAdminOrOperator;
            },
            groupTagsOptions() {
                return typeof GROUP_TAGS !== 'undefined' ? GROUP_TAGS : {};
            },
            filteredSopList() {
                let filtered = this.unifiedSopList;

                if (this.currentSopFilter !== 'Semua SOP' && this.currentSopFilter !== 'Rekap per Pegawai') {
                    filtered = filtered.filter(s => s.kategori_pj === this.currentSopFilter);
                }

                // FIX: Transparansi penuh. Tidak ada filter berdasarkan role pegawai di tab "Semua SOP".
                
                if (this.sopSearchQuery) {
                    const q = this.sopSearchQuery.toLowerCase();
                    filtered = filtered.filter(s => {
                        const j = s.judul_sop.toLowerCase();
                        const n = s.nomor_sop.toLowerCase();
                        let pelaksanaStr = '';
                        try {
                            const arr = JSON.parse(s.pelaksana_json || '[]');
                            pelaksanaStr = arr.map(p => this.getMemberNameDisplay(p.nip).toLowerCase()).join(' ');
                        } catch(e) {}
                        return j.includes(q) || n.includes(q) || pelaksanaStr.includes(q);
                    });
                }

                return filtered;
            },
            sopRekapData() {
                if (!this.globalState.usersList) return [];
                const allSops = this.unifiedSopList;

                let userMapping = this.globalState.usersList.map(u => {
                    let terlibatSops = allSops.filter(sop => {
                        try {
                            const arr = JSON.parse(sop.pelaksana_json || '[]');
                            if (typeof cekKeterlibatanPegawai !== 'undefined') {
                                return cekKeterlibatanPegawai(arr, u.nip).terlibat;
                            }
                            return arr.some(p => String(p.nip) === String(u.nip));
                        } catch(e) { return false; }
                    });

                    let readCount = 0;
                    terlibatSops.forEach(sop => {
                        if (this.isSopAcknowledged(sop.id, u.nip)) readCount++;
                    });

                    const progressPercent = terlibatSops.length > 0 ? Math.round((readCount / terlibatSops.length) * 100) : 0;

                    return {
                        user: u, sopList: terlibatSops, count: terlibatSops.length,
                        readCount: readCount,
                        progressPercent: progressPercent,
                        progressColor: progressPercent === 100 ? 'bg-emerald-500' : (progressPercent > 0 ? 'bg-amber-500' : 'bg-rose-500'),
                        textProgressColor: progressPercent === 100 ? 'text-emerald-400' : 'text-slate-500'
                    };
                });

                userMapping = userMapping.filter(item => item.count > 0);

                if (!this.isAdminOrOperator) {
                    userMapping = userMapping.filter(item => Boolean(this.globalState && this.globalState.user && this.globalState.user.nip) && item && item.user && String(item.user.nip) === String(this.globalState.user.nip));
                }

                return userMapping.sort((a, b) => {
                    if (b.count !== a.count) return b.count - a.count;
                    return a.user.nama.localeCompare(b.user.nama);
                });
            },
            filteredSopRekapData() {
                if (!this.sopSearchQuery) return this.sopRekapData;
                const q = this.sopSearchQuery.toLowerCase();
                return this.sopRekapData.filter(item => item && item.user && (String(item.user.nama || '').toLowerCase().includes(q) || String(item.user.nip || '').includes(q)));
            }
        },
        methods: {
            getPjColorClass(pj) {
                if(pj === 'PJ. Manajemen') return "text-blue-400 bg-blue-500/10 border-blue-500/20";
                if(pj === 'PJ. Kepaniteraan') return "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
                if(pj === 'PJ. Kesekretariatan') return "text-amber-400 bg-amber-500/10 border-amber-500/20";
                return "text-slate-400 bg-slate-800 border-slate-700";
            },
            formatTglSop(dateStr) {
                if (!dateStr || dateStr === '-') return '-';
                try {
                    const d = new Date(dateStr);
                    if(isNaN(d)) return dateStr;
                    return d.toLocaleDateString('id-ID', {day: '2-digit', month: 'long', year: 'numeric'});
                } catch(e) { return dateStr; }
            },
            formatDateForInput(dateStr) {
                if (!dateStr || dateStr === '-') return '';
                try {
                    const d = new Date(dateStr);
                    if (isNaN(d.getTime())) return dateStr;
                    return d.toISOString().split('T')[0];
                } catch(e) { return ''; }
            },
            getTooltipProgressSop(readCount, total) {
                const unreadCount = total - readCount;
                return unreadCount > 0 ? "Kekurangan: " + unreadCount + " Dokumen SOP belum dibaca" : "Sempurna! Semua Dokumen SOP telah dibaca";
            },
            toggleSopDetail(id) {
                const idx = this.expandedSopRows.indexOf(id);
                if(idx !== -1) this.expandedSopRows.splice(idx, 1);
                else this.expandedSopRows.push(id);
            },
            toggleSopRekapRow(nip) {
                const idx = this.expandedSopRekapRows.indexOf(nip);
                if(idx !== -1) this.expandedSopRekapRows.splice(idx, 1);
                else this.expandedSopRekapRows.push(nip);
            },
            getParsedPelaksana(sop) {
                try { return JSON.parse(sop.pelaksana_json || '[]'); }
                catch(e) { return []; }
            },
            getSopPelaksanaCount(sop) {
                return this.getParsedPelaksana(sop).length;
            },
            isGroupMember(nip) {
                return String(nip).startsWith('[TAG:');
            },
            getMemberNameDisplay(nip) {
                if (this.isGroupMember(nip)) {
                    return this.groupTagsOptions[nip] ? "[GRUP] " + this.groupTagsOptions[nip].label : 'Data Dihapus';
                }
                const pns = (this.globalState.usersList || []).find(u => String(u.nip) === String(nip));
                return pns ? pns.nama : 'Unknown User';
            },
            getMemberJabatanDisplay(nip) {
                if (this.isGroupMember(nip)) {
                    const estimasi = typeof hitungEstimasiGrup === 'function' ? hitungEstimasiGrup(nip) : 0;
                    return "Sistem mendeteksi estimasi ±" + estimasi + " pegawai";
                }
                const pns = (this.globalState.usersList || []).find(u => String(u.nip) === String(nip));
                return pns ? pns.jabatan : '-';
            },
            getPeranDetail(sop, nip) {
                let peranDetail = '-';
                try {
                    const arr = JSON.parse(sop.pelaksana_json || '[]');
                    if (typeof cekKeterlibatanPegawai !== 'undefined') {
                        const cek = cekKeterlibatanPegawai(arr, nip);
                        if (cek.terlibat) peranDetail = cek.peran;
                    } else {
                        const found = arr.find(p => String(p.nip) === String(nip));
                        if (found && found.peran) peranDetail = found.peran;
                    }
                } catch(e) {}
                return peranDetail;
            },
            openFlipbookPdf(link, judul) {
                if (typeof window.openFlipbook === 'function') {
                    window.openFlipbook(link, judul);
                }
            },

            // FIX: Pintasan Buka Folder Google Drive TRANSKEP SOP (Anti-Popup Blocker)
            async openSopDriveFolder() {
                if (this.sopDriveFolderUrl) {
                    window.open(this.sopDriveFolderUrl, '_blank', 'noopener,noreferrer');
                    return;
                }
                const token = localStorage.getItem('transkep_session_token');
                this.isOpeningDriveSop = true;

                // Buka tab baru secara instan saat klik agar tidak diblokir Popup Blocker browser
                const newTab = window.open('about:blank', '_blank');
                if (newTab) {
                    newTab.document.write('<body style="background:#020617;color:#94a3b8;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;font-size:14px;">Menghubungkan ke Folder Google Drive TRANSKEP SOP...</body>');
                }

                try {
                    const res = await window.SopDataService.getDriveFolderUrl(this.globalState.user.nip, token);
                    this.isOpeningDriveSop = false;
                    if (res && res.status === 'success' && res.url) {
                        this.sopDriveFolderUrl = res.url;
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
                    this.isOpeningDriveSop = false;
                    if (newTab) newTab.close();
                    if(window.showNotify) window.showNotify("Error Sistem", err.message || err.toString(), "error");
                }
            },

            // TRANSKEP: Format ukuran file (KB / MB)
            formatFileSize(bytes) {
                if (!bytes) return '0 B';
                if (bytes < 1024) return bytes + ' B';
                else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
                else return (bytes / 1048576).toFixed(2) + ' MB';
            },

            // FIX: Reset input file & status auto-fill sebelum buka modal SOP
            openModalSop(mode, id = null) {
                this.modalSopMode = mode;
                this.sopPelaksanaTerpilih = [];
                this.sopPegawaiSearchInput = '';

                this.sopSelectedFile = null;
                this.sopFileDataBase64 = null;
                this.sopFileRawBytes = null;
                this.sopParsedWordFile = null;
                this.sopIsParsingDoc = false;
                this.sopProtectAntiEdit = true;
                this.sopHasEmbeddedSig = false;
                this.sopIsBsreSig = false;
                this.sopParseNotice = null;
                this.sopUnmatchedPelaksana = [];
                this.sopPendingEditPelaksana = null;
                this.isUploadingSop = false;
                this.isDraggingSop = false;
                if (this.$refs.sopFileInput) this.$refs.sopFileInput.value = '';

                if (mode === 'add') {
                    const defaultKategoriFromTab = ['PJ. Manajemen', 'PJ. Kepaniteraan', 'PJ. Kesekretariatan'].includes(this.currentSopFilter)
                        ? this.currentSopFilter
                        : '';
                    this.formSop = {
                        id: '', judul_sop: '', kategori_pj: defaultKategoriFromTab,
                        nomor_sop: '', tanggal_pembuatan: '', tanggal_revisi: '',
                        tanggal_efektif: '', link_drive: ''
                    };
                } else if (mode === 'edit') {
                    const sourceList = (Array.isArray(this.unifiedSopList) && this.unifiedSopList.length > 0)
                        ? this.unifiedSopList
                        : (this.globalState.sopList || []);
                    const sop = sourceList.find(s => String(s.id) === String(id));
                    if (sop) {
                        this.formSop = {
                            id: sop.id, judul_sop: sop.judul_sop, kategori_pj: sop.kategori_pj || '',
                            nomor_sop: sop.nomor_sop, link_drive: sop.link_drive,
                            tanggal_pembuatan: this.formatDateForInput(sop.tanggal_pembuatan),
                            tanggal_revisi: this.formatDateForInput(sop.tanggal_revisi !== '-' ? sop.tanggal_revisi : ''),
                            tanggal_efektif: this.formatDateForInput(sop.tanggal_efektif)
                        };
                        try {
                            const rawPel = Array.isArray(sop.pelaksana) ? sop.pelaksana : JSON.parse(sop.pelaksana_json || '[]');
                            this.sopPelaksanaTerpilih = Array.isArray(rawPel) ? JSON.parse(JSON.stringify(rawPel)) : [];
                        } catch(e) {}
                    }
                }
                this.showModalSop = true;
            },

            // TRANSKEP: Smart Dual-Drop PDF/Word Auto-Fill SOP & Deteksi Segel Digital
            async processSopFiles(fileList, inputEl = null) {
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

                this.sopIsParsingDoc = true;
                this.sopParseNotice = null;
                this.sopPendingEditPelaksana = null;

                try {
                    const usersList = (this.globalState && Array.isArray(this.globalState.usersList)) ? this.globalState.usersList : [];
                    let pdfBuffer = null;

                    if (pdfFile) {
                        const resPdf = await window.SopDataService.validateAndReadPdf(pdfFile);
                        this.sopFileDataBase64 = resPdf.base64;
                        this.sopSelectedFile = resPdf.file;
                        pdfBuffer = await pdfFile.arrayBuffer();
                        this.sopFileRawBytes = new Uint8Array(pdfBuffer);

                        if (window.SkDocParser && typeof window.SkDocParser.detectEmbeddedPdfSignature === 'function') {
                            const sigInfo = window.SkDocParser.detectEmbeddedPdfSignature(this.sopFileRawBytes);
                            this.sopHasEmbeddedSig = !!(sigInfo && sigInfo.isExternalOrSigned);
                            this.sopIsBsreSig = !!(sigInfo && sigInfo.isBsre);
                            this.sopProtectAntiEdit = !this.sopHasEmbeddedSig;
                        } else {
                            this.sopHasEmbeddedSig = false;
                            this.sopIsBsreSig = false;
                            this.sopProtectAntiEdit = true;
                        }
                    }

                    let parsed = null;
                    let sourceLabel = '';
                    if (wordFile) {
                        if (wordFile.size > 15 * 1024 * 1024) {
                            throw new Error("Ukuran file Word maksimal 15 MB.");
                        }
                        this.sopParsedWordFile = wordFile;
                        const wordBuf = await wordFile.arrayBuffer();
                        if (window.SkDocParser && typeof window.SkDocParser.parseSopWordFile === 'function') {
                            parsed = await window.SkDocParser.parseSopWordFile(wordBuf, wordFile.name, usersList);
                            sourceLabel = pdfFile ? `Word (${wordFile.name}) + PDF` : `Word (${wordFile.name})`;
                        }
                    } else if (pdfFile && pdfBuffer) {
                        if (window.SkDocParser && typeof window.SkDocParser.parseSopPdfFile === 'function') {
                            parsed = await window.SkDocParser.parseSopPdfFile(pdfBuffer, pdfFile.name, usersList);
                            sourceLabel = `PDF (${pdfFile.name})`;
                        }
                    }

                    if (parsed) {
                        if (this.modalSopMode === 'add') {
                            if (parsed.judul_sop) this.formSop.judul_sop = parsed.judul_sop;
                            if (parsed.nomor_sop) this.formSop.nomor_sop = parsed.nomor_sop;
                            if (parsed.tanggal_pembuatan) this.formSop.tanggal_pembuatan = parsed.tanggal_pembuatan;
                            if (parsed.tanggal_revisi) this.formSop.tanggal_revisi = parsed.tanggal_revisi;
                            if (parsed.tanggal_efektif) this.formSop.tanggal_efektif = parsed.tanggal_efektif;
                            // kategori_pj sengaja dibiarkan manual dipilih Admin
                        } else {
                            // Edit SOP: pertahankan metadata lama (isi hanya bila kolom sebelumnya kosong)
                            if (!String(this.formSop.judul_sop || '').trim() && parsed.judul_sop) this.formSop.judul_sop = parsed.judul_sop;
                            if (!String(this.formSop.nomor_sop || '').trim() && parsed.nomor_sop) this.formSop.nomor_sop = parsed.nomor_sop;
                            if (!String(this.formSop.tanggal_pembuatan || '').trim() && parsed.tanggal_pembuatan) this.formSop.tanggal_pembuatan = parsed.tanggal_pembuatan;
                            if (!String(this.formSop.tanggal_revisi || '').trim() && parsed.tanggal_revisi) this.formSop.tanggal_revisi = parsed.tanggal_revisi;
                            if (!String(this.formSop.tanggal_efektif || '').trim() && parsed.tanggal_efektif) this.formSop.tanggal_efektif = parsed.tanggal_efektif;
                        }

                        const splitRes = (window.SkDocParser && typeof window.SkDocParser.splitMatchedMembersForForm === 'function')
                            ? window.SkDocParser.splitMatchedMembersForForm(parsed.members)
                            : { matched: [], unmatched: [] };

                        if (this.modalSopMode === 'edit' && this.sopPelaksanaTerpilih.length > 0 && (splitRes.matched.length > 0 || splitRes.unmatched.length > 0)) {
                            this.sopPendingEditPelaksana = {
                                matched: splitRes.matched,
                                unmatched: splitRes.unmatched,
                                sourceLabel
                            };
                        } else if (splitRes.matched.length > 0 || splitRes.unmatched.length > 0) {
                            this.sopPelaksanaTerpilih = splitRes.matched;
                            this.sopUnmatchedPelaksana = splitRes.unmatched;
                        }

                        if (!parsed.hasReadableText && parsed.sourceType === 'pdf') {
                            this.sopParseNotice = {
                                tone: 'warning',
                                title: 'PDF Terdeteksi Tanpa Lapisan Teks (Scan / Print-to-PDF)',
                                detail: 'File PDF berhasil dilampirkan dan siap dikunci anti-edit, namun teksnya tidak bisa dibaca otomatis. Silakan isi kolom & pilih pelaksana manual (atau seret file Word .docx bersamaan).'
                            };
                        } else if (wordFile && !pdfFile) {
                            this.sopParseNotice = {
                                tone: 'info',
                                title: `Data SOP Otomatis Terisi dari ${sourceLabel}`,
                                detail: `Terbaca ${splitRes.matched.length} pelaksana cocok` +
                                        (splitRes.unmatched.length > 0 ? ` (${splitRes.unmatched.length} perlu cek Admin)` : '') +
                                        '. Untuk mengunggah arsip ke Google Drive, seret juga file PDF hasil Save As PDF dari MS Word.'
                            };
                        } else {
                            this.sopParseNotice = {
                                tone: splitRes.unmatched.length > 0 ? 'warning' : 'success',
                                title: `Auto-Fill SOP Selesai dari ${sourceLabel}`,
                                detail: (this.modalSopMode === 'add'
                                          ? (this.formSop.kategori_pj
                                              ? 'Judul, Nomor SOP, Tanggal, Kategori PJ & Pelaksana terisi otomatis. '
                                              : 'Judul, Nomor SOP, Tanggal & Pelaksana terisi otomatis (Kategori PJ pilih manual). ')
                                          : 'Judul, Nomor, Tanggal & Kategori PJ lama dipertahankan. ') +
                                        `Cocok: ${splitRes.matched.length} pelaksana` +
                                        (splitRes.unmatched.length > 0 ? `, Perlu dicek Admin: ${splitRes.unmatched.length} baris.` : '.')
                            };
                        }
                    }
                } catch (err) {
                    if (inputEl) inputEl.value = '';
                    if (!this.sopSelectedFile) {
                        this.sopFileDataBase64 = null;
                        this.sopFileRawBytes = null;
                    }
                    if (window.showNotify) window.showNotify("Pemeriksaan Berkas", err.message || err.toString(), "warning");
                } finally {
                    this.sopIsParsingDoc = false;
                }
            },

            handleSopFileSelect(event) {
                this.processSopFiles(event.target && event.target.files, event.target);
            },

            handleSopFileDrop(event) {
                this.isDraggingSop = false;
                const files = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files : [];
                this.processSopFiles(files, this.$refs.sopFileInput);
            },

            resolveUnmatchedPelaksana(uid, selectedNip) {
                const idx = this.sopUnmatchedPelaksana.findIndex(u => u.uid === uid);
                if (idx === -1 || !selectedNip) return;
                const item = this.sopUnmatchedPelaksana[idx];
                const cleanNip = String(selectedNip).trim();
                if (!this.sopPelaksanaTerpilih.some(p => String(p.nip) === cleanNip)) {
                    this.sopPelaksanaTerpilih.push({
                        nip: cleanNip,
                        peran: item.peran || 'Pelaksana',
                        _matchLabel: cleanNip.startsWith('[TAG:') ? 'Grup Dipilih Admin' : 'Dipilih Admin'
                    });
                }
                this.sopUnmatchedPelaksana.splice(idx, 1);
            },

            dismissUnmatchedPelaksana(uid) {
                this.sopUnmatchedPelaksana = this.sopUnmatchedPelaksana.filter(u => u.uid !== uid);
            },

            applyPendingEditPelaksana() {
                if (!this.sopPendingEditPelaksana) return;
                this.sopPelaksanaTerpilih = JSON.parse(JSON.stringify(this.sopPendingEditPelaksana.matched || []));
                this.sopUnmatchedPelaksana = JSON.parse(JSON.stringify(this.sopPendingEditPelaksana.unmatched || []));
                this.sopPendingEditPelaksana = null;
                if (window.showNotify) window.showNotify("Pelaksana Diperbarui", "Daftar pelaksana SOP diperbarui dari dokumen.", "success");
            },

            dismissPendingEditPelaksana() {
                this.sopPendingEditPelaksana = null;
            },

            handleAddPegawaiSopChange() {
                if(!this.sopPegawaiSearchInput) return;

                let targetNip = null;
                const inputVal = this.sopPegawaiSearchInput;
                const nipMatch = inputVal.match(/\((.*?)\)$/);

                if (nipMatch && nipMatch[1]) {
                    targetNip = nipMatch[1];
                }
                else {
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
                    if (this.sopPelaksanaTerpilih.some(p => String(p.nip) === String(targetNip))) {
                        if(window.showNotify) window.showNotify("Duplikat", "Pegawai/Grup tersebut sudah ada dalam daftar pelaksana.", "warning");
                    } else {
                        const defaultPeran = targetNip.startsWith('[TAG:') ? "Sesuai Tupoksi" : "Pelaksana";
                        this.sopPelaksanaTerpilih.push({ nip: targetNip, peran: defaultPeran });
                    }
                    this.sopPegawaiSearchInput = "";
                } else {
                    if(window.showNotify) window.showNotify("Tidak Ditemukan", "Pegawai tidak ditemukan dari kata kunci tersebut.", "error");
                }
            },
            removePegawaiFromSop(nipToRemove) {
                this.sopPelaksanaTerpilih = this.sopPelaksanaTerpilih.filter(p => String(p.nip) !== String(nipToRemove));
            },
            async saveSopSubmit() {
                if (this.isUploadingSop) return;
                if (!this.formSop.judul_sop || !this.formSop.kategori_pj || !this.formSop.nomor_sop || !this.formSop.tanggal_pembuatan || !this.formSop.tanggal_efektif) {
                    if(window.showNotify) window.showNotify("Data Belum Lengkap", "Mohon lengkapi Judul, Kategori PJ, Nomor SOP, Tanggal Pembuatan, dan Tanggal Efektif.", "warning");
                    return;
                }

                if (this.modalSopMode === 'add' && !this.sopFileDataBase64) {
                    if(window.showNotify) window.showNotify("Dokumen Kosong", "Mohon unggah file dokumen (.PDF) SOP terlebih dahulu (bisa gunakan hasil Save As PDF dari Word).", "warning");
                    return;
                }

                const cleanPelaksana = (this.sopPelaksanaTerpilih || [])
                    .map(p => ({ nip: String(p.nip || '').trim(), peran: String(p.peran || 'Pelaksana').trim() || 'Pelaksana' }))
                    .filter(p => p.nip);

                const token = localStorage.getItem('transkep_session_token');
                this.isUploadingSop = true;

                try {
                    let finalBase64 = this.sopFileDataBase64;
                    if (finalBase64 && this.sopFileRawBytes && this.sopProtectAntiEdit && !this.sopHasEmbeddedSig) {
                        if (window.TranskepPdfSigner && typeof window.TranskepPdfSigner.protectAndSealPdf === 'function' && window.TranskepPdfSigner.isReady()) {
                            if (window.showNotify) {
                                window.showNotify("Mengunci PDF Anti-Edit SOP...", "Sedang menyatukan halaman menjadi gambar HD anti-edit sebelum unggah ke Drive...", "info");
                            }
                            const protectedRes = await window.TranskepPdfSigner.protectAndSealPdf(this.sopFileRawBytes, {
                                flatten: true,
                                seal: false,
                                signerUser: (this.globalState && this.globalState.user) ? this.globalState.user : null,
                                noSk: this.formSop.nomor_sop,
                                judulSk: this.formSop.judul_sop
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
                        ...this.formSop,
                        pelaksana: cleanPelaksana,
                        fileBase64: finalBase64,
                        fileName: this.sopSelectedFile ? this.sopSelectedFile.name : null
                    };

                    if(window.showNotify && finalBase64) {
                        window.showNotify("Mengunggah File...", "Mohon jangan tutup jendela ini hingga proses upload ke Google Drive selesai.", "success");
                    }

                    const res = await window.SopDataService.saveSop(payload, this.globalState.user.nip, token);
                    this.isUploadingSop = false;
                    if(res && res.status === 'success') {
                        this.showModalSop = false;
                        if(window.showNotify) window.showNotify("Berhasil Disimpan", res.message, "success");
                        if(typeof syncAllServerData === 'function') syncAllServerData();
                    } else {
                        if(window.showNotify) window.showNotify("Gagal", res ? res.message : "Gagal menyimpan data", "error");
                    }
                } catch(err) {
                    this.isUploadingSop = false;
                    if(window.showNotify) window.showNotify("Error Jaringan", err.message || err.toString(), "error");
                }
            },
            deleteSopConfirm(id) {
                const token = localStorage.getItem('transkep_session_token');
                if(window.showCustomConfirm) {
                    window.showCustomConfirm(
                        "Hapus Dokumen SOP?",
                        "Tindakan ini tidak bisa dibatalkan. Riwayat persetujuan/baca dari pegawai untuk SOP ini juga akan dihapus.",
                        async () => {
                            // OPTIMISTIC DELETE SOP TAHAP 4 (0ms)
                            const backupSop = [...(this.globalState.sopList || [])];
                            const backupAck = [...(this.globalState.sopAckList || [])];
                            this.globalState.sopList = this.globalState.sopList.filter(s => s.id !== id);
                            this.globalState.sopAckList = this.globalState.sopAckList.filter(a => a.sop_id !== id);
                            if(window.showNotify) window.showNotify("SOP Dihapus ⚡", "Dokumen SOP telah dihapus dari daftar (0ms).", "info");

                            try {
                                const res = await window.SopDataService.deleteSop(id, this.globalState.user.nip, token);
                                if (!res || res.status !== 'success') {
                                    this.globalState.sopList = backupSop; this.globalState.sopAckList = backupAck;
                                    if(window.showNotify) window.showNotify("Gagal Hapus SOP", (res ? res.message : "Gagal menghapus.") + " (Data dikembalikan)", "error");
                                }
                            } catch (err) {
                                this.globalState.sopList = backupSop; this.globalState.sopAckList = backupAck;
                                if(window.showNotify) window.showNotify("Error", (err.message || err.toString()) + " (Data dikembalikan)", "error");
                            }
                        }
                    );
                }
            },

            isSopAcknowledged(sopId, nip) {
                const cleanNip = String(nip || '').replace(/['"\s]/g, '').trim();
                if (this.globalState.sopAckList && this.globalState.sopAckList.some(a => String(a.sop_id) === String(sopId) && String(a.nip) === cleanNip)) {
                    return true;
                }
                const fSop = (this.firestoreSops || []).find(s => String(s.id) === String(sopId));
                if (fSop) {
                    if (fSop.acknowledgments_map && typeof fSop.acknowledgments_map === 'object' && fSop.acknowledgments_map[cleanNip]) return true;
                    if (Array.isArray(fSop.acknowledgments) && fSop.acknowledgments.some(a => String(a.nip) === cleanNip)) return true;
                }
                const gSop = (this.globalState.sopList || []).find(s => String(s.id) === String(sopId));
                if (gSop) {
                    if (gSop.acknowledgments_map && typeof gSop.acknowledgments_map === 'object' && gSop.acknowledgments_map[cleanNip]) return true;
                    if (Array.isArray(gSop.acknowledgments) && gSop.acknowledgments.some(a => String(a.nip) === cleanNip)) return true;
                }
                return false;
            },
            getSopAckDate(sopId, nip) {
                const cleanNip = String(nip || '').replace(/['"\s]/g, '').trim();
                if (this.globalState.sopAckList) {
                    const ackData = this.globalState.sopAckList.find(a => String(a.sop_id) === String(sopId) && String(a.nip) === cleanNip);
                    if (ackData && ackData.tanggal_baca) return ackData.tanggal_baca.split(' ')[0];
                }
                const fSop = (this.firestoreSops || []).find(s => String(s.id) === String(sopId));
                if (fSop) {
                    if (fSop.acknowledgments_map && typeof fSop.acknowledgments_map === 'object' && fSop.acknowledgments_map[cleanNip] && fSop.acknowledgments_map[cleanNip].tanggal_baca) {
                        return String(fSop.acknowledgments_map[cleanNip].tanggal_baca).split(' ')[0];
                    }
                    if (Array.isArray(fSop.acknowledgments)) {
                        const ack = fSop.acknowledgments.find(a => String(a.nip) === cleanNip);
                        if (ack && ack.tanggal_baca) return ack.tanggal_baca.split(' ')[0];
                    }
                }
                return '-';
            },
            doAcknowledgeSop(sopId, nip, isAuto = false) {
                const token = localStorage.getItem('transkep_session_token');
                
                const processAck = async () => {
                    const nowRaw = new Date();
                    const nowString = (("0"+nowRaw.getDate()).slice(-2)) + '/' + (("0"+(nowRaw.getMonth()+1)).slice(-2)) + '/' + nowRaw.getFullYear() + ' ' + nowRaw.toLocaleTimeString('en-GB');

                    if(!this.globalState.sopAckList) this.globalState.sopAckList = [];

                    this.globalState.sopAckList.push({
                        id: 'ACK-TEMP', sop_id: sopId, nip: nip,
                        tanggal_baca: nowString
                    });

                    if (typeof updateSidebarBadges === 'function') updateSidebarBadges();

                    try {
                        const res = await window.SopDataService.acknowledgeSop(sopId, nip, token);
                        if(res && res.status === 'success') {
                            if(!isAuto && window.showNotify) window.showNotify("Tercatat", res.message, "success");
                        } else {
                            this.globalState.sopAckList = this.globalState.sopAckList.filter(a => !(a.sop_id === sopId && a.nip === nip));
                            if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                            if(!isAuto && window.showNotify) window.showNotify("Gagal", res ? res.message : "Gagal mencatat", "error");
                        }
                    } catch (err) {
                        this.globalState.sopAckList = this.globalState.sopAckList.filter(a => !(a.sop_id === sopId && a.nip === nip));
                        if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                        if(!isAuto && window.showNotify) window.showNotify("Error", err.message || err.toString(), "error");
                    }
                };

                if (isAuto) {
                    processAck();
                } else if (window.showCustomConfirm) {
                    window.showCustomConfirm("Tandai Sudah Dibaca?", "Dengan menekan YA, Anda menyatakan telah membaca dan memahami isi dari Standar Operasional Prosedur ini.", processAck);
                }
            },
            markWaSent(event) {
                const el = event.currentTarget;
                el.className = "px-3 py-1.5 bg-slate-700 text-slate-400 rounded-lg transition text-xs font-bold flex items-center shadow-sm whitespace-nowrap";
                el.innerHTML = '<i class="fa-solid fa-check mr-1"></i> Terkirim';
            },
            openWaSopBlast(sopId) {
                const list = this.unifiedSopList || (this.globalState && this.globalState.sopList) || [];
                this.waTargetSopObj = list.find(s => String(s.id) === String(sopId));
                if(!this.waTargetSopObj) return;

                let pelaksanaArr = this.getParsedPelaksana(this.waTargetSopObj);
                let finalWaTargets = [];
                if (typeof cekKeterlibatanPegawai !== 'undefined') {
                    this.globalState.usersList.forEach(u => {
                        if (u.role === 'Admin') return;
                        const cek = cekKeterlibatanPegawai(pelaksanaArr, u.nip);
                        if (cek.terlibat) finalWaTargets.push({ user: u, peran: cek.peran });
                    });
                }
                this.waSopTargets = finalWaTargets;
                this.waSopSendingMap = {};
                this.showModalWaSop = true;
            },
            getSapaanByNip(nip) {
                const cleanNip = String(nip || '').replace(/[^0-9]/g, '');
                if (cleanNip.length === 18) {
                    if (cleanNip.charAt(14) === '1') return 'Bapak';
                    if (cleanNip.charAt(14) === '2') return 'Ibu';
                }
                return 'Bapak/Ibu';
            },
            buildSopSingleWaMessage(u, peran) {
                const sapaan = this.getSapaanByNip(u && u.nip);
                const sopObj = this.waTargetSopObj || {};
                return "Yth. " + sapaan + " *" + ((u && u.nama) || 'Pegawai') + "*,\n\n" +
                       "Kami informasikan bahwa Anda telah ditetapkan sebagai pelaksana pada SOP *" + (sopObj.judul_sop || '-') + "* sebagai *" + peran + "*.\n\n" +
                       "Silakan membuka portal *TRANSKEP* untuk membaca/mengunduh PDF SOP resmi serta menekan tombol *Telah Dibaca & Dipahami*:\n" +
                       "🔗 https://sso.pa-indramayu.go.id/\n\n" +
                       "Terima Kasih.\n_Sistem Kepegawaian TRANSKEP_";
            },
            generateWaSopLink(u, peran) {
                let phone = String((u && u.no_hp) || '').replace(/[^0-9]/g, '');
                if(phone.startsWith('0')) phone = '62' + phone.substring(1);
                return "https://api.whatsapp.com/send?phone=" + phone + "&text=" + encodeURIComponent(this.buildSopSingleWaMessage(u, peran));
            },
            async sendWaSingleSopViaWaha(u, peran) {
                if (!u || !u.nip) return;
                if (this.waSopSendingMap[u.nip] === 'sending') return;

                const cleanNo = String(u.no_hp || '').replace(/[^0-9]/g, '');
                if (cleanNo.length < 9) {
                    if (window.showNotify) window.showNotify("Nomor Tidak Valid", "Pegawai ini tidak memiliki nomor WhatsApp yang valid.", "error");
                    return;
                }
                const svc = this.SopDataService || window.SopDataService;
                if (!svc || typeof svc.sendDirectWa !== 'function') {
                    if (window.showNotify) window.showNotify("Layanan Belum Siap", "Layanan pengiriman WAHA tidak tersedia.", "error");
                    return;
                }

                this.waSopSendingMap = { ...this.waSopSendingMap, [u.nip]: 'sending' };
                const actorNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || localStorage.getItem('transkep_active_nip') || '';
                const token = localStorage.getItem('transkep_session_token') || '';
                try {
                    const res = await svc.sendDirectWa({
                        phone: cleanNo,
                        message: this.buildSopSingleWaMessage(u, peran),
                        kategori: 'sop_satuan',
                        target_nip: u.nip,
                        target_nama: u.nama
                    }, actorNip, token);
                    if (res && res.status === 'success') {
                        this.waSopSendingMap = { ...this.waSopSendingMap, [u.nip]: 'sent' };
                        if (window.showNotify) window.showNotify("WA Terkirim", "Notifikasi SOP berhasil dikirim ke " + u.nama + " via WAHA.", "success");
                    } else {
                        this.waSopSendingMap = { ...this.waSopSendingMap, [u.nip]: 'error' };
                        if (window.showNotify) window.showNotify("Gagal Kirim WA", (res && res.message) ? res.message : "Gagal mengirim lewat WAHA.", "error");
                    }
                } catch (err) {
                    this.waSopSendingMap = { ...this.waSopSendingMap, [u.nip]: 'error' };
                    if (window.showNotify) window.showNotify("Error Kirim WA", err.message || err.toString(), "error");
                }
            },
            openWaRekapSopBlast(nip) {
                this.waTargetRekapSopObj = this.sopRekapData.find(item => String(item.user.nip) === String(nip));
                if(!this.waTargetRekapSopObj) return;

                this.waRekapSopSelected = this.waTargetRekapSopObj.sopList.map(sop => sop.id);
                this.isSendingWaRekapSop = false;
                this.showModalWaRekapSop = true;
            },
            toggleAllWaRekapSop() {
                if (this.waTargetRekapSopObj && this.waRekapSopSelected.length === this.waTargetRekapSopObj.sopList.length) {
                    this.waRekapSopSelected = [];
                } else {
                    this.waRekapSopSelected = this.waTargetRekapSopObj.sopList.map(sop => sop.id);
                }
            },
            buildSopRekapWaMessage() {
                if (!this.waTargetRekapSopObj) return '';
                const u = this.waTargetRekapSopObj.user;
                const sapaan = this.getSapaanByNip(u && u.nip);
                let msg = "Yth. " + sapaan + " *" + u.nama + "*,\n\nKami informasikan bahwa Anda telah ditetapkan sebagai tim pelaksana pada daftar Standar Operasional Prosedur (SOP) berikut:\n\n";
                let counter = 1;
                (this.waTargetRekapSopObj.sopList || []).forEach(sop => {
                    if (this.waRekapSopSelected.includes(sop.id)) {
                        const peranDetail = this.getPeranDetail(sop, u.nip);
                        msg += counter + ". *" + sop.judul_sop + "* sebagai *" + peranDetail + "*\n";
                        counter++;
                    }
                });
                msg += "\nSilakan membuka portal *TRANSKEP* untuk membaca/mengunduh PDF SOP resmi dan menekan tombol *Telah Dibaca & Dipahami*:\n🔗 https://sso.pa-indramayu.go.id/\n\nTerima Kasih.\n_Sistem Kepegawaian TRANSKEP_";
                return msg;
            },
            async sendBulkWaRekapSop() {
                if (this.isSendingWaRekapSop) return;
                if(!this.waTargetRekapSopObj) return;
                const u = this.waTargetRekapSopObj.user;

                let phone = String(u.no_hp || '').replace(/[^0-9]/g, '');
                if(phone.startsWith('0')) phone = '62' + phone.substring(1);

                if(phone.length < 9) {
                    if(window.showNotify) window.showNotify("Gagal Mengirim WA", "Pegawai ini tidak memiliki nomor WhatsApp yang valid.", "error");
                    return;
                }

                if(this.waRekapSopSelected.length === 0) {
                    if(window.showNotify) window.showNotify("Pilih SOP", "Silakan centang minimal 1 SOP untuk dirakit ke dalam pesan.", "warning");
                    return;
                }

                const svc = this.SopDataService || window.SopDataService;
                if (!svc || typeof svc.sendDirectWa !== 'function') {
                    if (window.showNotify) window.showNotify("Layanan Belum Siap", "Layanan pengiriman WAHA tidak tersedia.", "error");
                    return;
                }

                this.isSendingWaRekapSop = true;
                const actorNip = (this.globalState && this.globalState.user && this.globalState.user.nip) || localStorage.getItem('transkep_active_nip') || '';
                const token = localStorage.getItem('transkep_session_token') || '';
                try {
                    const res = await svc.sendDirectWa({
                        phone: phone,
                        message: this.buildSopRekapWaMessage(),
                        kategori: 'sop_rekap',
                        target_nip: u.nip,
                        target_nama: u.nama
                    }, actorNip, token);

                    if (res && res.status === 'success') {
                        this.showModalWaRekapSop = false;
                        if (window.showNotify) window.showNotify("WA Terkirim Otomatis", "Rekap SOP berhasil dikirim ke " + u.nama + " via WAHA.", "success");
                    } else {
                        if (window.showNotify) window.showNotify("Gagal Kirim WA", (res && res.message) ? res.message : "Gagal mengirim rekap SOP via WAHA.", "error");
                    }
                } catch (err) {
                    if (window.showNotify) window.showNotify("Error Kirim WA", err.message || err.toString(), "error");
                } finally {
                    this.isSendingWaRekapSop = false;
                }
            },
            sendBulkWaRekapSopManual() {
                if (!this.waTargetRekapSopObj) return;
                const u = this.waTargetRekapSopObj.user;
                let phone = String(u.no_hp || '').replace(/[^0-9]/g, '');
                if (phone.startsWith('0')) phone = '62' + phone.substring(1);
                if (phone.length < 9) {
                    if (window.showNotify) window.showNotify("Gagal Membuka WA", "Pegawai ini tidak memiliki nomor WhatsApp yang valid.", "error");
                    return;
                }
                if (this.waRekapSopSelected.length === 0) {
                    if (window.showNotify) window.showNotify("Pilih SOP", "Silakan centang minimal 1 SOP untuk dirakit ke dalam pesan.", "warning");
                    return;
                }
                const waLink = "https://api.whatsapp.com/send?phone=" + phone + "&text=" + encodeURIComponent(this.buildSopRekapWaMessage());
                window.open(waLink, '_blank', 'noopener,noreferrer');
                this.showModalWaRekapSop = false;
            },

            // ==========================================
            // CLOUD FIRESTORE REALTIME SYNC & MIGRATION
            // ==========================================
            initFirebaseSopListener() {
                if (typeof TranskepFirebase !== 'undefined' && TranskepFirebase.isReady()) {
                    const curEpoch = (typeof TranskepFirebase._authEpoch === 'number') ? TranskepFirebase._authEpoch : 0;
                    if (this._sopListenerEpoch === curEpoch) return;
                    this._sopListenerEpoch = curEpoch;
                    this.isFirebaseConnected = true;
                    console.log("🔥 [TRANSKEP SOP] Menghubungkan listener realtime Firestore SOP...");
                    TranskepFirebase.subscribeFirestoreSops((list) => {
                        this.firestoreSops = list || [];
                        console.log(`🔥 [TRANSKEP SOP] Realtime Sync: ${this.firestoreSops.length} dokumen SOP di Firestore.`);

                        // Sinkronkan ke globalState.sopList
                        if (this.globalState && Array.isArray(this.globalState.sopList)) {
                            this.firestoreSops.forEach(fSop => {
                                const idx = this.globalState.sopList.findIndex(s => String(s.id) === String(fSop.id));
                                if (idx > -1) {
                                    this.globalState.sopList[idx] = { ...this.globalState.sopList[idx], ...fSop, is_firebase: true };
                                } else {
                                    this.globalState.sopList.push({ ...fSop, is_firebase: true });
                                }

                                const combinedSopAcks = [];
                                if (Array.isArray(fSop.acknowledgments)) combinedSopAcks.push(...fSop.acknowledgments);
                                if (fSop.acknowledgments_map && typeof fSop.acknowledgments_map === 'object') combinedSopAcks.push(...Object.values(fSop.acknowledgments_map));
                                if (combinedSopAcks.length > 0 && Array.isArray(this.globalState.sopAckList)) {
                                    combinedSopAcks.forEach(ack => {
                                        if (!ack || !ack.nip) return;
                                        const ackIdx = this.globalState.sopAckList.findIndex(a => String(a.sop_id) === String(fSop.id) && String(a.nip) === String(ack.nip));
                                        if (ackIdx > -1) {
                                            this.globalState.sopAckList[ackIdx] = { ...this.globalState.sopAckList[ackIdx], ...ack };
                                        } else {
                                            this.globalState.sopAckList.push({ id: `ACK-${fSop.id}-${ack.nip}`, sop_id: fSop.id, nip: ack.nip, tanggal_baca: ack.tanggal_baca });
                                        }
                                    });
                                }
                            });
                        }
                    });


                }
            },

            async migrateAllSopsToFirestore() {
                if (!this.isAdminOrOperator) return;
                const list = this.globalState.sopList || [];
                if (!list || list.length === 0) {
                    if (window.showNotify) window.showNotify("Data Kosong", "Belum ada data SOP di Spreadsheet untuk dimigrasikan.", "warning");
                    return;
                }

                const acks = this.globalState.sopAckList || [];
                const confirmFn = window.showCustomConfirm || ((title, msg, cb) => { if(confirm(title + "\n" + msg)) cb(); });
                confirmFn(
                    "Migrasi SOP ke Cloud Firestore",
                    `Apakah Anda ingin memigrasikan seluruh ${list.length} dokumen SOP beserta riwayat tanda baca pegawai ke Cloud Firestore (transkep-314c0)?`,
                    async () => {
                        if (window.showLoading) window.showLoading(`Memigrasikan data SOP ke Firestore...`);
                        try {
                            if (typeof TranskepFirebase === 'undefined' || !TranskepFirebase.isReady()) {
                                throw new Error("Koneksi Firebase Firestore belum siap. Pastikan konfigurasi aktif.");
                            }
                            let count = 0;
                            for (const item of list) {
                                if (!item.id) continue;
                                const relatedAcks = acks.filter(a => String(a.sop_id) === String(item.id)).map(a => ({
                                    nip: String(a.nip || '').replace(/['"\s]/g, '').trim(),
                                    tanggal_baca: a.tanggal_baca || '-'
                                })).filter(a => a.nip);

                                let pelaksanaArr = [];
                                try { pelaksanaArr = JSON.parse(item.pelaksana_json || '[]'); } catch(e) { pelaksanaArr = []; }

                                const rawLink = String(item.link_drive || '').trim();
                                const safeLink = (!rawLink || rawLink === '-' || rawLink === '#') ? '-' : (/^https?:\/\//i.test(rawLink) ? rawLink : '-');

                                await TranskepFirebase.saveSopToFirestore({
                                    id: item.id,
                                    judul_sop: item.judul_sop || '-',
                                    nomor_sop: item.nomor_sop || '-',
                                    kategori_pj: item.kategori_pj || 'PJ. Kesekretariatan',
                                    tanggal_pembuatan: item.tanggal_pembuatan || '',
                                    tanggal_revisi: item.tanggal_revisi || '-',
                                    tanggal_efektif: item.tanggal_efektif || '',
                                    link_drive: safeLink,
                                    pelaksana: pelaksanaArr,
                                    pelaksana_json: item.pelaksana_json || '[]',
                                    acknowledgments: relatedAcks
                                });

                                count++;
                                if (window.showLoading && count % 5 === 0) {
                                    window.showLoading(`Memigrasikan ${count} / ${list.length} SOP ke Firestore...`);
                                }
                            }
                            if (window.hideLoading) window.hideLoading();
                            if (window.showNotify) {
                                window.showNotify("Sukses Migrasi! 🔥", `${count} dokumen SOP resmi tersimpan di Cloud Firestore (koleksi sop_documents).`, "success");
                            }
                        } catch (err) {
                            if (window.hideLoading) window.hideLoading();
                            if (window.showNotify) window.showNotify("Gagal Migrasi", err.message || err.toString(), "error");
                        }
                    }
                );
            }
        },
        mounted() {
            const activeMenu = (window.vueState && window.vueState.currentMenu) || (typeof localStorage !== 'undefined' ? localStorage.getItem('transkep_last_menu') : null);
            if (!activeMenu || activeMenu === 'sop') {
                this.initFirebaseSopListener();
            }
        }
    }).mount('#vue-sop-app');
});

// TRANSKEP: Sambungkan ulang listener realtime SOP bila sempat terputus pasca logout->login
window.renderSopView = function() {
    if (window.SopDataService && typeof window.SopDataService.initRealtimeSync === 'function') {
        window.SopDataService.initRealtimeSync();
    }
    if (window.vmSopApp && typeof window.vmSopApp.initFirebaseSopListener === 'function') {
        window.vmSopApp.initFirebaseSopListener();
    }
};
