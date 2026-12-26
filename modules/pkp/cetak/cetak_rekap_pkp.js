// ==========================================
// FILE: cetak_rekap_pkp.js
// MODUL CETAK MANDIRI (Clean Architecture)
// ==========================================

// --- Source: pkp/js_rekap_cetak.html ---
/**
 * ========================================================
 * KONTROLER CETAK DOKUMEN: REKAPITULASI GLOBAL
 * File: js_rekap_cetak.html
 * ========================================================
 */

function cetakRekapPCKBulanan(snapshotData) {
    try {
        var thnEl = document.getElementById("filterTahunPCK");
        var blnEl = document.getElementById("filterBulanPCK");

        var thn = (snapshotData && snapshotData.tahun) || (thnEl && thnEl.value) || (window.vueState ? window.vueState.selectedYear : (new Date().getFullYear()));
        var bln = (snapshotData && snapshotData.bulan) || (blnEl && blnEl.value) || (window.vueState ? window.vueState.selectedMonth : "0");

        if (bln === "0" || !bln) {
            showNotify("Bulan Belum Dipilih", "Silakan pilih bulan spesifik (misal: Januari) di dropdown untuk mencetak rekapitulasi.", "warning");
            return;
        }

        showLoading("Mempersiapkan Dokumen Cetak Rekapitulasi...");

        var dataToPrint = [];
        var isFromSnapshot = false;

        // 1. Prioritaskan data dari snapshot Firestore yang telah disahkan / dikunci (Opsi B)
        if (snapshotData && Array.isArray(snapshotData.daftar_nilai) && snapshotData.daftar_nilai.length > 0) {
            dataToPrint = snapshotData.daftar_nilai;
            isFromSnapshot = true;
        } else {
            // Cek apakah ada snapshot di state / window.vueState
            var activeSnapshot = null;
            if (window.vueState && typeof window.vueState.currentRekapSnapshot !== 'undefined' && window.vueState.currentRekapSnapshot) {
                activeSnapshot = window.vueState.currentRekapSnapshot;
            }
            if (activeSnapshot && Array.isArray(activeSnapshot.daftar_nilai) && activeSnapshot.daftar_nilai.length > 0) {
                dataToPrint = activeSnapshot.daftar_nilai;
                isFromSnapshot = true;
                snapshotData = activeSnapshot;
            } else {
                // Filter data kalkulasi berjalan dari dokumen PCK yang sudah disetujui / final
                var pckList = (typeof state !== 'undefined' && state.pckDokumen) ? state.pckDokumen : ((window.vueState && window.vueState.pckDokumen) ? window.vueState.pckDokumen : []);
                dataToPrint = pckList.filter(function(item) {
                    return String(item.tahun).trim() === String(thn).trim() &&
                           String(item.bulan).trim().toLowerCase() === String(bln).trim().toLowerCase() &&
                           (item.status === "Disetujui" || item.status === "Final");
                });
            }
        }

        if (dataToPrint.length === 0) {
            hideLoading();
            showNotify("Data Kosong", "Belum ada dokumen PCK yang sudah disetujui / final pada bulan " + bln + " " + thn + ".", "error");
            return;
        }

        // 2. Suntik Data ke Tabel Template
        var tbody = document.getElementById("rekap-pck-tbody");
        var html = "";
        var users = (typeof state !== 'undefined' && state.usersList) ? state.usersList : ((window.vueState && window.vueState.usersList) ? window.vueState.usersList : []);
        
        for (var i = 0; i < dataToPrint.length; i++) {
            var row = dataToPrint[i];
            var namaPegawai = row.nama || row.nama_pegawai;
            var nipPegawai = row.nip || row.nip_pegawai;
            var jabatanPegawai = row.jabatan || row.jabatan_pegawai;
            var nilai = parseFloat(row.nilai || row.nilai_akhir || 0);

            if (!namaPegawai || !jabatanPegawai) {
                var cleanNip = String(nipPegawai || '').replace(/'/g, "").trim();
                var userDetail = users.find(function(u) { return String(u.nip).replace(/'/g, "").trim() === cleanNip; });
                if (userDetail) {
                    namaPegawai = namaPegawai || userDetail.nama;
                    jabatanPegawai = jabatanPegawai || userDetail.jabatan;
                } else {
                    namaPegawai = namaPegawai || "Pegawai (" + nipPegawai + ")";
                    jabatanPegawai = jabatanPegawai || "-";
                }
            }

            // Logika Predikat (Standard BKN)
            var predikat = row.predikat;
            if (!predikat) {
                if (nilai >= 91) predikat = "Sangat Baik";
                else if (nilai >= 76) predikat = "Baik";
                else if (nilai >= 61) predikat = "Cukup";
                else if (nilai >= 51) predikat = "Kurang";
                else predikat = "Buruk";
            }

            var _escRekap = (typeof window !== 'undefined' && typeof window.escHtml === 'function')
                ? window.escHtml
                : function(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
            html += "<tr>" +
                "<td class='text-center'>" + (i+1) + "</td>" +
                "<td><div class='font-bold' style='margin-bottom: 2px;'>" + _escRekap(namaPegawai) + "</div><div>NIP. " + _escRekap(nipPegawai) + "</div></td>" +
                "<td class='text-center'>-</td>" +
                "<td>" + _escRekap(jabatanPegawai) + "</td>" +
                "<td class='text-center'>" +
                    "<div class='font-bold'>" + _escRekap(predikat) + "</div>" +
                    "<div style='font-size: 8.5pt;'>(" + nilai.toFixed(2) + ")</div>" +
                "</td>" +
                "<td>" + (isFromSnapshot ? "<span style='font-size:7.5pt; color:#666;'>Terkunci</span>" : "") + "</td>" +
            "</tr>";
        }
        
        tbody.innerHTML = html;

        // 3. Suntik Header & Footer Template
        document.getElementById("rekap-pck-print-bulan").innerText = String(bln).toUpperCase() + " TAHUN " + thn;

        var tglFull = new Date();
        var blnArray = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
        var tanggalText = "Indramayu, ..... " + blnArray[tglFull.getMonth()] + " " + tglFull.getFullYear();

        if (snapshotData && snapshotData.tgl_pengesahan) {
            var parts = String(snapshotData.tgl_pengesahan).split('-');
            if (parts.length === 3) {
                var mIdx = parseInt(parts[1], 10) - 1;
                tanggalText = "Indramayu, " + parseInt(parts[2], 10) + " " + (blnArray[mIdx] || parts[1]) + " " + parts[0];
            }
        }
        document.getElementById("rekap-pck-print-tanggal").innerText = tanggalText;

        // 4. Pejabat Penilai Dinamis (Mencari Pimpinan Satker secara cerdas dari usersList / snapshot)
        var pejabatNama = "Ketua Pengadilan Agama Indramayu";
        var pejabatNip = "-";

        if (snapshotData && snapshotData.pejabat_nama && snapshotData.pejabat_nama !== '-') {
            pejabatNama = snapshotData.pejabat_nama;
            pejabatNip = snapshotData.pejabat_nip ? ("NIP. " + String(snapshotData.pejabat_nip).replace(/NIP\.?\s*/i, '').trim()) : "-";
        } else {
            var ketua = users.find(function(u) {
                var jab = String(u.jabatan || '').toLowerCase();
                return jab.includes("ketua") && !jab.includes("wakil");
            });
            if (!ketua) {
                ketua = users.find(function(u) {
                    var jab = String(u.jabatan || '').toLowerCase();
                    return jab.includes("wakil ketua") || u.role === 'Pejabat Berwenang';
                });
            }
            if (ketua) {
                pejabatNama = ketua.nama;
                pejabatNip = ketua.nip ? ("NIP. " + String(ketua.nip).replace(/'/g, '').trim()) : "-";
            }
        }

        document.getElementById("rekap-pck-print-pejabat-nama").innerText = pejabatNama;
        document.getElementById("rekap-pck-print-pejabat-nip").innerText = pejabatNip;

        // 5. Eksekusi Print
        var container = document.getElementById("template-rekap-pck-bkn");
        document.body.appendChild(container);
        document.body.classList.add("print-mode-rekap");
        
        hideLoading();
        
        setTimeout(function() {
            window.print();
            document.body.classList.remove("print-mode-rekap");
        }, 800);

    } catch (e) {
        hideLoading();
        console.error("Error Cetak Rekap PCK:", e);
        showNotify("Error Sistem", "Terjadi kesalahan saat memproses data cetak.", "error");
    }
}
