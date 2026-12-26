// ==========================================
// FILE: cetak_st.js
// MODUL CETAK MANDIRI (Clean Architecture)
// ==========================================

// --- Source: permohonan/st/js_cetak_st.html ---
function formatTanggalRentang(start, end) {
        if (start === end) return formatDateIndoCetak(start);
        return formatDateIndoCetak(start) + " s.d. " + formatDateIndoCetak(end);
    }

    function parseTanggalLokalSt(str) {
        if (!str) return null;
        var s = String(str).trim().split(' ')[0];
        var mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (mIso) return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
        var mIndo = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (mIndo) return new Date(parseInt(mIndo[3], 10), parseInt(mIndo[2], 10) - 1, parseInt(mIndo[1], 10));
        var d = new Date(s);
        return isNaN(d.getTime()) ? null : d;
    }

    function formatHariRentang(start, end) {
        var hariArr = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
        var dMulai = parseTanggalLokalSt(start);
        if (!dMulai) return "-";
        var hariMulai = hariArr[dMulai.getDay()];
        var dSelesai = parseTanggalLokalSt(end);
        if (!dSelesai) return hariMulai;
        if (
            dMulai.getFullYear() === dSelesai.getFullYear() &&
            dMulai.getMonth() === dSelesai.getMonth() &&
            dMulai.getDate() === dSelesai.getDate()
        ) {
            return hariMulai;
        }
        return hariMulai + " s.d. " + hariArr[dSelesai.getDay()];
    }

    // FIX TAHAP 2: Perombakan fungsi format teks menggunakan Table Borderless
    // agar tulisan baris kedua rata menggantung persis seperti Microsoft Word.
    function _escSt(v) {
        return (typeof window !== 'undefined' && typeof window.escHtml === 'function')
            ? window.escHtml(v)
            : String(v == null ? '' : v).replace(/[&<>"']/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); });
    }

    function formatTeksRapi(text) {
        if (!text) return "-";
        var lines = String(text).split('\n');
        var html = '<table style="width: 100%; border: none; font-size: 11pt; border-spacing: 0; padding: 0; margin: 0;">';
        
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (line) {
                var match = line.match(/^([0-9a-zA-Z]+[\.\)])\s+(.*)/);
                if (match) {
                    html += '<tr>' +
                               '<td style="width: 22px; vertical-align: top; padding: 0 0 2px 0; border: none;">' + _escSt(match[1]) + '</td>' +
                               '<td style="vertical-align: top; text-align: justify; padding: 0 0 2px 0; border: none;">' + _escSt(match[2]) + '</td>' +
                            '</tr>';
                } else {
                    html += '<tr>' +
                               '<td colspan="2" style="vertical-align: top; text-align: justify; padding: 0 0 2px 0; border: none;">' + _escSt(line) + '</td>' +
                            '</tr>';
                }
            }
        }
        html += '</table>';
        return html;
    }

    function printSuratTugas(idST, stDataObj) {
        if (!stDataObj) { showNotify("Gagal", "Data ST tidak ditemukan", "error"); return; }
        
        var template = document.getElementById('template-cetak-st-container');
        if (!template) { showNotify("Gagal", "Template belum dimuat", "error"); return; }

        showLoading("Menyiapkan dokumen Surat Tugas...");

        var listPeserta = [];
        try {
            listPeserta = JSON.parse(stDataObj.peserta);
        } catch (e) {
            showNotify("Format Data Rusak", "Data peserta tidak bisa dibaca", "error");
            hideLoading(); return;
        }

        // =========================================================================
        // FIX: SAKLAR DUMMY UNTUK CANVAS / TESTING
        // Ubah TEST_MODE menjadi true untuk mensimulasikan hasil print tanpa data asli.
        // =========================================================================
        var TEST_MODE = false; // <-- GANTI KE TRUE JIKA INGIN TES
        var JUMLAH_DUMMY = 4;  // <-- GANTI ANGKA UNTUK TES LAYOUT SINGLE, DOUBLE, ATAU CHUNKING
        
        if (TEST_MODE) {
            listPeserta = [];
            for (var d = 1; d <= JUMLAH_DUMMY; d++) {
                listPeserta.push({
                    nama: "Pegawai Tester " + d + ", S.Kom.",
                    nip: "19800101200003100" + d,
                    pangkat: "Penata Muda (III/a)",
                    jabatan: "Fungsional Pranata Komputer"
                });
            }
        }
        
        var totalPeserta = listPeserta.length;

        function buildPesertaItemHtml(p, globalIndex) {
            var showNum = totalPeserta > 1;
            var colNumTag = showNum ? '<td class="p-col-num">' + (globalIndex + 1) + '.</td>' : '';
            var colEmptyTag = showNum ? '<td class="p-col-num"></td>' : '';
            var paddingNama = (totalPeserta === 1) ? ' style="width: 25%;"' : '';

            return '<div class="peserta-item">' +
                      '<table class="peserta-table">' +
                         '<tr>' +
                            colNumTag +
                            '<td class="p-col-label"' + paddingNama + '>N a m a</td>' +
                            '<td class="p-col-colon">:</td>' +
                            '<td class="p-col-value"><b>' + _escSt(p.nama) + '</b></td>' +
                         '</tr>' +
                         '<tr>' +
                            colEmptyTag +
                            '<td class="p-col-label">N I P</td>' +
                            '<td class="p-col-colon">:</td>' +
                            '<td class="p-col-value">' + _escSt(p.nip) + '</td>' +
                         '</tr>' +
                         '<tr>' +
                            colEmptyTag +
                            '<td class="p-col-label">Pangkat/Golongan</td>' +
                            '<td class="p-col-colon">:</td>' +
                            '<td class="p-col-value">' + _escSt(p.pangkat || '-') + '</td>' +
                         '</tr>' +
                         '<tr>' +
                            colEmptyTag +
                            '<td class="p-col-label">J a b a t a n</td>' +
                            '<td class="p-col-colon">:</td>' +
                            '<td class="p-col-value">' + _escSt(p.jabatan || '-') + '</td>' +
                         '</tr>' +
                      '</table>' +
                   '</div>';
        }
        
        // FIX: Penentuan Class Layout Dinamis untuk Spacing CSS A4
        var layoutClass = "st-layout-normal";
        var overflowChunks = [];
        if (totalPeserta === 1) {
            layoutClass = "st-layout-single";
        } else if (totalPeserta === 2) {
            layoutClass = "st-layout-double";
        } else if (totalPeserta === 3) {
            layoutClass = "st-layout-normal";
        } else if (totalPeserta === 4) {
            layoutClass = "st-layout-multi";
        } else {
            var rem = listPeserta.slice(4);
            var remIdx = 0;
            while (remIdx < rem.length) {
                var left = rem.length - remIdx;
                if (left <= 5) {
                    overflowChunks.push(rem.slice(remIdx));
                    break;
                }
                // Halaman lanjutan tengah: maksimal 6 orang; bila sisa tepat 6 ambil 5 agar minimal 1 peserta menemani blok Untuk s.d. TTD
                var take = (left === 6) ? 5 : 6;
                overflowChunks.push(rem.slice(remIdx, remIdx + take));
                remIdx += take;
            }
            var lastChunkLen = overflowChunks.length > 0 ? overflowChunks[overflowChunks.length - 1].length : 0;
            var compactClass = (lastChunkLen >= 5)
                ? " st-overflow-compact-5"
                : (lastChunkLen === 4 ? " st-overflow-compact" : "");
            layoutClass = "st-layout-multi st-has-overflow-peserta" + compactClass;
        }

        // FIX: Logika Chunking & Page Break Dinamis
        // Halaman 1 memuat 1-4 peserta; peserta ke-5 dst. dipindah ke blok halaman lanjutan agar menyatu dengan "Untuk" s.d. TTD.
        var page1Peserta = listPeserta.slice(0, 4);
        var trHTML = '<div class="chunk-container">';
        for (var j = 0; j < page1Peserta.length; j++) {
            trHTML += buildPesertaItemHtml(page1Peserta[j], j);
        }
        trHTML += '</div>';

        var pesertaLanjutanHTML = "";
        if (overflowChunks.length > 0) {
            var runningGlobalIndex = 4;
            for (var c = 0; c < overflowChunks.length; c++) {
                var isLastOverflowChunk = (c === overflowChunks.length - 1);
                var pageClasses = "st-peserta-lanjutan-page" + (isLastOverflowChunk ? " st-peserta-lanjutan-last" : "");
                pesertaLanjutanHTML += '<div class="' + pageClasses + '">' +
                    '<table class="st-content-table">' +
                        '<tr class="baris-kepada">' +
                            '<td class="col-label"></td>' +
                            '<td class="col-colon"></td>' +
                            '<td class="col-value">' +
                                '<div class="chunk-container">';
                for (var k = 0; k < overflowChunks[c].length; k++) {
                    pesertaLanjutanHTML += buildPesertaItemHtml(overflowChunks[c][k], runningGlobalIndex);
                    runningGlobalIndex++;
                }
                pesertaLanjutanHTML += '</div></td></tr></table></div>';
            }
        }

        var pejabat = state.usersList.find(function(u) { return u.nip === stDataObj.pejabat_ttd; }) || {nama: '-', nip: '-', jabatan: '-'};
        var namaTtdBersih = formatNamaBersih(pejabat.nama);
        var jabatanKop = pejabat.jabatan ? (pejabat.jabatan.toUpperCase() + " PENGADILAN AGAMA INDRAMAYU") : "PENGADILAN AGAMA INDRAMAYU";

        var hariKegiatan = formatHariRentang(stDataObj.tgl_mulai, stDataObj.tgl_selesai);

        var ekstra = {};
        try { ekstra = JSON.parse(stDataObj.data_ekstra || '{}'); } catch(e) {}
        
        var bebanAnggaranHtml = ekstra.paragraf_biaya ? '<p style="text-align: justify; margin-top: 5px; margin-bottom: 2px;">' + _escSt(ekstra.paragraf_biaya) + '</p>' : '';

        var htmlContent = template.innerHTML;
        
        // Ganti class layout dinamis
        htmlContent = htmlContent.replace(/\{\{layout_class\}\}/g, layoutClass);

        var replacements = {
            "{{nomor_surat}}": _escSt(stDataObj.nomor),
            "{{jabatan_kop}}": _escSt(jabatanKop),
            "{{menimbang}}": formatTeksRapi(stDataObj.menimbang),
            "{{dasar}}": formatTeksRapi(stDataObj.dasar),
            "{{baris_peserta_html}}": trHTML,
            "{{peserta_lanjutan_html}}": pesertaLanjutanHTML,
            "{{tujuan}}": _escSt(stDataObj.tujuan || '').replace(/\n/g, "<br>"),
            "{{hari_kegiatan}}": _escSt(hariKegiatan),
            "{{tanggal_kegiatan}}": _escSt(formatTanggalRentang(stDataObj.tgl_mulai, stDataObj.tgl_selesai)),
            "{{tempat}}": _escSt(stDataObj.tempat),
            "{{jam}}": _escSt(stDataObj.jam),
            "{{beban_anggaran_html}}": bebanAnggaranHtml,
            "{{tanggal_ttd}}": _escSt(formatDateIndoCetak(String(stDataObj.waktu || '').split(' ')[0])),
            "{{jabatan_pejabat_ttd}}": _escSt(pejabat.jabatan),
            "{{nama_pejabat_ttd}}": _escSt(namaTtdBersih)
        };

        for (var key in replacements) {
            htmlContent = htmlContent.split(key).join(replacements[key]);
        }

        var finalHTML = "<!DOCTYPE html><html><head><meta charset='UTF-8'><title>Surat Tugas</title></head><body>" + htmlContent + "</body></html>";

        var iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);

        var doc = iframe.contentWindow.document;
        doc.open();
        doc.write(finalHTML);
        doc.close();

        setTimeout(function() {
            hideLoading();
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            setTimeout(function() { if (document.body.contains(iframe)) document.body.removeChild(iframe); }, 3000);
        }, 1500);
    }
