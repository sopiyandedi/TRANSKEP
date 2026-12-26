// ==========================================
// FILE: cetak_wfh_rencana.js
// MODUL CETAK MANDIRI (Clean Architecture)
// ==========================================

// --- Source: permohonan/wfh/js_cetak_wfh_rencana.html ---
// FIX: Fungsi Otomatis Mendeteksi Hari dari Tanggal
    function formatDateFullIndo(dateStr) {
        if (!dateStr) return "-";
        const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
        const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
        
        let d, m, y;
        let parts = dateStr.split('-');
        
        // Jika format YYYY-MM-DD
        if (parts.length === 3) {
            y = parseInt(parts[0], 10);
            m = parseInt(parts[1], 10);
            d = parseInt(parts[2], 10);
        } else {
            // Jika format DD/MM/YYYY
            parts = dateStr.split('/');
            if (parts.length === 3) {
                d = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10);
                y = parseInt(parts[2], 10);
            } else {
                return dateStr;
            }
        }
        
        // Membuat objek waktu untuk mendeteksi nama hari
        let dateObj = new Date(y, m - 1, d);
        let dayName = days[dateObj.getDay()];
        
        // Hasil akhir: "Jumat, 4 September 2026"
        return dayName + ", " + d + " " + months[m - 1] + " " + y;
    }

    function cetakRencanaWFH(id) {
        if (window.isGlobalPrinting) {
            showNotify("Proses Sibuk", "Sistem sedang merakit dokumen PDF.", "warning");
            return; 
        }
        
        if (!state || !state.user) {
            showNotify("Sistem Memuat", "Data belum siap.", "warning");
            return;
        }
        
        window.isGlobalPrinting = true;
        showLoading("Merakit Rencana PDF dengan presisi tinggi... (Mohon tunggu)");
        
        const token = localStorage.getItem('transkep_session_token');
        
        if (typeof google !== 'undefined') {
            google.script.run
                .withSuccessHandler(function(res) {
                    hideLoading(); 
                    window.isGlobalPrinting = false;
                    
                    if (res.status === 'success') {
                        showNotify("Berhasil", "Rencana PDF berhasil dibuat!", "success");
                        if (typeof window.openSecureDriveFile === 'function') {
                            window.openSecureDriveFile(res.url, 'Rencana WFH');
                        } else {
                            window.open(res.url, '_blank');
                        }
                    } else {
                        showNotify("Gagal Mencetak", res.message, "error");
                    }
                })
                .withFailureHandler(function(err) {
                    hideLoading(); 
                    window.isGlobalPrinting = false;
                    showNotify("Error Koneksi", err.toString(), "error");
                })
                .generatePdfRencanaWFH(id, state.user.nip, token); // Panggil fungsi backend baru
        } else {
            setTimeout(() => { 
                hideLoading(); 
                window.isGlobalPrinting = false; 
                if (typeof showNotify === "function") showNotify("Pratinjau Cetak", "Dokumen siap dicetak dalam Canvas Mode.", "info"); 
            }, 1500);
        }
    }
    
    function renderTemplateCetakRencanaWFH(data) {
        try {
            const templateContainer = document.getElementById('templateCetakRencanaWfh');
            if (!templateContainer) {
                hideLoading(); window.isGlobalPrinting = false;
                showNotify("Error", "Template cetak WFH tidak ditemukan.", "error"); return;
            }
            
            let htmlContent = templateContainer.innerHTML;
            
            const pemohon = state.usersList.find(u => String(u.nip) === String(data?.nip)) || { nama: '[Data Kosong]', jabatan: '-', alamat: '' };
            const atasan = state.usersList.find(u => String(u.nip) === String(data?.atasan_nip)) || { nama: '[Data Kosong]', jabatan: '-' };
            
            let tBodyHtml = "";
            try {
                const targetList = JSON.parse(data?.rencana_json || '[]');
            const _escWfh = (v) => (typeof window !== 'undefined' && typeof window.escHtml === 'function')
                ? window.escHtml(v)
                : String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            if (targetList.length === 0) {
                    tBodyHtml = '<tr><td colspan="4" style="text-align: center; font-style: italic; color: gray;">Tidak ada rincian target.</td></tr>';
                } else {
                    targetList.forEach((item, idx) => {
                        tBodyHtml += `<tr>
                            <td class="wfh-row-center">${idx + 1}</td>
                            <td>${_escWfh(item.deskripsi || '-')}</td>
                            <td class="wfh-row-center">Dokumen/Laporan</td>
                            <td class="wfh-row-center">${_escWfh(item.kuantitas || '-')}</td>
                        </tr>`;
                    });
                }
            } catch (e) {
                tBodyHtml = '<tr><td colspan="4" style="color: red; text-align: center;">Error data.</td></tr>';
            }

            const tglBuatStr = data?.waktu ? data.waktu.split(' ')[0] : '-';

            const replacements = {
                "{{wfh_nama}}": _escWfh(pemohon.nama),
                "{{wfh_nip}}": _escWfh(data?.nip || '-'),
                "{{wfh_jabatan}}": _escWfh(pemohon.jabatan),
                "{{wfh_unit}}": "Pengadilan Agama Indramayu",
                "{{wfh_tanggal}}": _escWfh(formatDateFullIndo(data?.tanggal)),
                "{{wfh_tempat}}": _escWfh(pemohon.alamat || "Tempat Tinggal Pegawai (Domisili)"),
                "{{wfh_kendala}}": "Gangguan jaringan internet / akses VPN Instansi",
                "{{wfh_nama_atasan}}": _escWfh(atasan.nama),
                "{{wfh_nip_atasan}}": _escWfh(data?.atasan_nip || '-'),
                "{{wfh_tgl_buat}}": _escWfh(formatDateFullIndo(tglBuatStr))
            };

            for (let key in replacements) {
                htmlContent = htmlContent.split(key).join(replacements[key]);
            }

            let finalHTML = "<!DOCTYPE html><html lang='id'><head><meta charset='UTF-8'><title>Cetak WFH - " + _escWfh(pemohon.nama) + "</title>";
            finalHTML += "</head><body style='margin:0; padding:0; background:white;'>";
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

            // FIX: Suntik tabel pakai DOM murni agar Chrome tidak membuang teks keluar tabel
            const targetTbody = doc.getElementById('wfh_target_tbody');
            if (targetTbody) {
                targetTbody.innerHTML = tBodyHtml;
            }

            setTimeout(function() {
                hideLoading();
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
                
                setTimeout(function() {
                    if (document.body.contains(iframe)) { document.body.removeChild(iframe); }
                    window.isGlobalPrinting = false;
                }, 3000);
            }, 1500);
            
        } catch(e) {
            hideLoading();
            window.isGlobalPrinting = false;
            showNotify("Error Render", "Terjadi kesalahan sistem.", "error");
            console.error(e);
        }
    }
