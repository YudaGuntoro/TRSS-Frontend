# Catatan Rilis (Changelog) - TRSS Frontend

Dokumen ini mencatat ringkasan fitur, perubahan UI/UX, perbaikan bug, dan peningkatan frontend TRSS Traceability berdasarkan versi rilis. Versi menggunakan Semantic Versioning (`vMAJOR.MINOR.PATCH`) dan dimulai dari `v0.1.0` selama tahap development.

---

## [Belum Dirilis] (Unreleased)

---

## [v0.4.7-alpha.1] - 14 Desember 2026

### Perubahan UI/UX

- Mengekstrak komponen grid parameter responsif shared (`ExpandableParameterGrid`) dan menambahkan batas tampilan awal maksimal 2 baris beserta tombol **`Show more` / `Show less`** pada detail parameter di halaman Traceability Log Detail (`TraceabilityLogDetailView`) dan Process Log Detail (`ProcessLogDetailView`).

---

## [v0.4.6-alpha.1] - 14 Desember 2026

### Fitur Frontend

- Menambahkan kolom checkbox (termasuk select-all pada header halaman aktif) serta tombol `Export Excel Detail (N)` dan `Clear` pada halaman Traceability Report (`TraceabilityReport`) untuk mengekspor banyak detail unit sekaligus dalam satu file Excel (`POST /api/reports/traceability-log/export-bulk`).
- Menambahkan `GuestRouteGuard` pada layout halaman auth (`/login`, `/signin`, `/signup`) agar user yang sudah login otomatis diarahkan kembali ke dashboard (`/`).
- Menambahkan kolom `Note` setelah kolom `Status` pada tabel Process Log (`ProcessLogTable`) dan Traceability Log (`TraceabilityLogTable`).

### Perubahan UI/UX

- Mendesain ulang tampilan Scan Rework (`ReworkCreateForm`) menjadi 1 kolom vertikal yang ringkas, ringkasan `NG Terdeteksi` multi-kolom, kolom `Status` & tombol pilihan `Disposition` (`STOCK IN` / `SCRAP`), checkbox unit tanpa badge `UNIT`/`MF`, serta alert informasi penambahan akhiran `-R` untuk `STOCK IN`.
- Mengubah filter default halaman Rework History (`StockInReworkHistoryTable`) menjadi `All Dispositions` (`ALL`).

### Pengujian

- Menambahkan pengujian service `exportBulkDetailExcel` pada `tests/traceabilityReport.test.mjs`.

---

## [v0.4.5-alpha.1] - 3 Desember 2026

### Fitur & Perubahan UI/UX

- Menambahkan tombol `Refresh` beserta indikator loading (`Refreshing...` dengan animasi ikon putar) pada halaman `Process Log Detail` (`ProcessLogDetailView`) dan `Traceability Log Detail` (`TraceabilityLogDetailView`) untuk memuat ulang data detail terbaru beserta modal `ProcessHistoryModal` tanpa menghilangkan tampilan yang sedang dibuka.

---

## [v0.4.4-alpha.1] - 23 November 2026

### Fitur Frontend

- Menambahkan kolom `Action` dengan tombol `Set Disposition` (`Completed` jika sudah final) pada halaman Rework History beserta modal pemilihan tujuan (`Stock In` atau `Scrap (Rusak)`), penjelasan proses per pilihan, dan modal konfirmasi (`ConfirmModal`).
- Menambahkan input `Catatan / Note` (opsional) per issue number pada halaman Scan Rework (`ReworkCreateForm`).

### Perubahan UI/UX

- Mengubah nama sub-menu Rework dari `Tambah` menjadi `Scan` serta menyesuaikan judul halaman menjadi `Scan Rework`.
- Mengatur filter default pada halaman Rework History menjadi `Pending` dan menyembunyikan nomor issue `-R` untuk item yang berstatus `Scrap`.
- Menampilkan kartu peringatan informasi di atas card scan dengan bahasa non-teknis ketika produk yang di-scan sudah berstatus selesai dan `OK` (tanpa kerusakan).
- Mengganti inline alert sukses dan error pada halaman Scan Rework menjadi notifikasi `toast`, serta memastikan tombol `ConfirmModal` tampil satu baris (`whitespace-nowrap`).

### Perbaikan Bug & Validasi

- Mencegah scan ulang pada halaman Scan Rework apabila pasangan `Serial Number` dan `Issue Number` sudah terdaftar di data rework.

---

## [v0.4.2-alpha.1] - 16 November 2026

### Perubahan UI/UX

- Menghapus petunjuk format QR di bawah input scan Rework.
- Menampilkan hanya serial number dari parameter ke-4 pada input setelah scan berhasil.
- Menambahkan tombol Clear berukuran kecil di samping input untuk mengosongkan scan, membatalkan permintaan issue yang berjalan, dan memfokuskan cursor kembali.

### Perbaikan Bug

- Mengambil serial number dari parameter ke-4 menggantikan parameter ke-3 pada QR empat parameter.
- Menggunakan endpoint `GET /api/process-logs/get-issue-by-serial-number/{serialNumber}` untuk mengambil issue Rework sesuai kontrak backend terbaru.

### Peningkatan Lainnya

- Memperbarui pengujian parser QR dan dokumentasi menu Rework sesuai format scan terbaru.

---

## [v0.4.1-alpha.1] - 13 November 2026

### Perubahan UI/UX

- Mengganti logo TRSS pada halaman login, sidebar, dan header seluler dengan gambar PNG transparan terbaru.
- Menggunakan logo terbaru untuk ikon browser, shortcut, dan Apple touch icon.
- Menyamakan aset logo pada tampilan terang dan gelap.

---

## [v0.4.0-alpha.1] - 13 November 2026

### Fitur Frontend

- Mengganti navigasi Stock In Rework menjadi dropdown Rework dengan halaman Tambah dan History sesuai hak akses pengguna.
- Menampilkan daftar issue number dari hasil scan QR empat parameter dengan serial number pada parameter ke-3, lalu mengirim pilihan OK/NG seluruh issue melalui API yang sudah tersedia.
- Menampilkan History per issue number, termasuk data PENDING, STOCK_IN, dan SCRAP, dengan pencarian serial number lengkap dan paginasi.

### Perubahan UI/UX

- Memfokuskan input QR secara otomatis saat halaman dibuka dan setelah submit selesai.
- Memuat issue number otomatis setelah scanner mengirim Enter atau Tab, maupun setelah input selesai tanpa akhiran; tombol Tampilkan Issue dihapus.
- Menambahkan banner Silahkan scan, petunjuk format QR berwarna merah, ringkasan jumlah issue dan OK/NG, serta tampilan responsif untuk ponsel dan dark mode.
- Menghapus tombol Kelola Disposition dari halaman History agar navigasi mengikuti alur Rework Tambah dan History.

### Perbaikan Bug

- Menggunakan ID serial number pada filter API agar pencarian Rework sesuai kontrak backend yang tersedia.
- Mewajibkan pilihan status setiap issue, mencegah submit ganda, dan membatalkan pengambilan issue lama ketika QR diganti.
- Menjelaskan pembatasan hasil seluruhnya OK sesuai validasi API yang sudah ada.

### Peningkatan Lainnya

- Mendukung pemisah QR titik koma, koma, pipe, dan spasi dengan validasi tepat empat parameter tanpa memecah strip pada serial number.
- Menambahkan tujuh pengujian parser QR dan integrasi service Rework serta dokumentasi penggunaan menu Rework.

---

## [v0.3.0-alpha.1] - 6 November 2026

### Fitur Frontend

- Menambahkan export list Excel pada Report Traceability untuk seluruh hasil sesuai filter tanggal yang diterapkan, termasuk data di halaman lain.

### Perubahan UI/UX

- Menambahkan tombol Export Excel pada card filter Traceability dengan tampilan seperti Report Stock In dan indikator Exporting selama unduhan diproses.
- Menonaktifkan export saat data kosong, sedang dimuat, atau laporan gagal dimuat, serta menampilkan pesan jika export gagal.

### Peningkatan Lainnya

- Menggunakan endpoint export list Traceability dengan format Excel, validasi tipe konten XLSX, dan nama file `traceability_list_YYYYMMDD.xlsx`.
- Membatalkan permintaan export list saat halaman ditutup dan mencegah permintaan export list ganda.

---

## [v0.2.2-alpha.1] - 29 Oktober 2026

### Perubahan UI/UX

- Memindahkan filter Stock In, Traceability Log, dan Process Log ke card tersendiri; pencarian tetap berada di card tabel.
- Menata ulang card filter pada Report Stock In dan Traceability Report, serta menghapus ringkasan Applied filters dari Report Stock In.
- Memindahkan kolom Date ke posisi pertama pada tabel Traceability Report dan menghapus kontrol Sort by; urutan terbaru tetap menjadi default.

### Hak Akses

- Membatasi penghapusan user untuk Super Admin; Admin tidak lagi melihat action hapus.

### Peningkatan Lainnya

- Menggunakan nama file unduhan dengan tanggal `YYYYMMDD`, termasuk `stock_in_YYYYMMDD.xlsx` dan `traceability_<serial>_YYYYMMDD.xlsx`.

---

## [v0.2.1-alpha.1] - 27 Oktober 2026

### Perubahan UI/UX

- Mengganti opsi ekspor PDF pada menu Report menjadi Export Excel untuk laporan Stock In dan detail Traceability, mengikuti format yang didukung backend.
- Memindahkan tombol Export Excel Stock In ke dalam card Incoming Stock dan mengganti label kecil XLSX dengan ikon workbook Excel.

### Peningkatan Lainnya

- Mengirim parameter `format=excel`, memvalidasi tipe konten XLSX, dan menggunakan ekstensi `.xlsx` pada nama file unduhan.

---

## [v0.1.1] - 16 Oktober 2026

### Perubahan UI/UX

- Memindahkan tombol History pada Traceability Log Detail ke sebelah nama setiap proses; jumlah sesi dan isi modal mengikuti proses yang dipilih.
- Menghapus keterangan MQTT status, Reason, dan pesan nilai parameter belum tersedia dari Process Log Detail.
- Menerapkan penghapusan keterangan tersebut pada Traceability Log Detail dan menghapus MQTT status serta Reason dari modal riwayat proses, sehingga informasi MQTT cukup berupa badge Disabled.
- Menampilkan badge MQTT Publisher hanya untuk status Disabled pada detail Traceability Log dan modal riwayat Process Log; status Enabled dan status tidak tersedia disembunyikan.

---

## [v0.1.0] - 16 Oktober 2026

### Fitur Frontend

- **Peluncuran awal versi frontend**:
  - Dashboard Overview untuk pemantauan produksi.
  - Halaman pengelolaan master Part, Process, dan Parameter.
  - Halaman Stock In, Stock In Rework, Print History, log System/MQTT, User, dan App Configuration.
  - Navigasi menu berdasarkan hak akses pengguna.
- **Traceability Log**:
  - Daftar dan detail unit dengan pengelompokan proses produksi, nomor seri, dan nomor issue/lot.
  - Riwayat proses dengan pilihan tampilan Session dan List, pencarian parameter/nilai, serta filter status.
  - Ringkasan pengecekan multi-titik dengan akses ke rincian nilai pengukuran.
  - Informasi konfigurasi MQTT Publisher per proses pada detail unit.
- **Process Log**:
  - Daftar log dengan pencarian nomor seri, filter tanggal, status, progres, dan pagination.
  - Halaman detail tersendiri di `/process-log/{serial-number}`, termasuk akses riwayat proses dan rincian parameter multi-titik.

### Perubahan UI/UX

- Tombol Detail Process Log pada desktop dan mobile membuka halaman detail, dilengkapi tombol Kembali ke Process Log.
- Menambahkan kolom Timestamp dari waktu pencatatan (`createdAt`) sebelum kolom Detail pada daftar Process Log.
- Memindahkan kolom Timestamp tepat sebelum Action pada daftar Traceability Log.
- Membatasi tampilan awal parameter di setiap proses pada Process Log Detail menjadi dua baris sesuai lebar layar, dengan tombol Show more / Show less.
- Menampilkan badge MQTT Publisher pada Process Log Detail hanya untuk status Disabled.
- Menyembunyikan informasi Current MQTT Publisher pada modal riwayat Traceability Log.
- Menghilangkan kode proses di bawah nama proses dan badge Result: OK/NG di sebelah status MQTT pada detail Traceability Log.

### Perbaikan Bug & Penyesuaian Tampilan

- Mengganti pengalihan otomatis route detail Process Log ke daftar dengan halaman detail yang memuat data berdasarkan nomor seri.
- Menyesuaikan warna kartu parameter Process Log Detail berdasarkan nilai dari backend: OK berwarna hijau, NG berwarna merah, dan nilai lainnya tetap ditampilkan apa adanya dengan kartu netral.
- Nilai biasa seperti nomor lot/issue tidak diubah menjadi OK/NG hanya karena memiliki field `status`.

### Peningkatan Lainnya

- Memisahkan tampilan detail Process Log dari komponen tabel agar halaman detail dapat digunakan secara mandiri.
- Mendokumentasikan kebijakan version tagging frontend dan format description annotated tag dalam README.md serta petunjuk kerja AGENTS.md.
- Menambahkan CHANGELOG.md sebagai catatan rilis khusus frontend; perubahan backend tidak dicatat sebagai fitur rilis frontend.
