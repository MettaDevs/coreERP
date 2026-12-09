# Register aset

## Aset sebagai perencanaan

Register menyimpan aset aktual dan aset rencana pada tabel yang sama. Kartu rencana bertanda **Aset sebagai perencanaan** (`is_budgeted: true`, status `budgeted`) dapat dibuat melalui menu Inventarisasi atau Baru pada lookup perencanaan, memakai `BudgetedAssetCard` yang sama. Ia hanya membawa identitas, perusahaan, unit penanggung jawab, group, jenis, dan keterangan. Jenis tidak dipilih ulang pada baris rencana.

`POST aset` hanya menerima kartu rencana. Penyelesaian penerimaan tetap menjadi pintu perolehan aset aktual. Kartu rencana tidak memiliki tanggal perolehan/pemakaian, mata uang aktual, buku penyusutan, penempatan fisik, atau ledger; nilai aktualnya nol. Penandanya tidak dapat diubah menjadi aktual lewat update. Database menolak buku dan ledger aktual yang menunjuk kartu rencana. Query operasional model Aset memakai scope `actual`; register dan ekspor membukanya secara eksplisit sambil mempertahankan tenant serta hak organisasi.

Kode kartu rencana memakai reference `management-aset.budgeted-asset` (`ASTP-00001`), terpisah dari `management-aset.asset-code` yang membutuhkan kelompok harta fiskal, lokasi awal, dan tahun perolehan aktual. Counter tetap milik Core dan Idempotency-Key yang sama tidak membuat kartu atau nomor kedua. Kartu rencana dan aset aktual hasil penerimaan memiliki identitas masing-masing; penelusuran realisasi melewati baris rencana dan permintaan asal. Lihat [Perencanaan aset](../perencanaan-aset/).

Lampiran Penerimaan yang dirujuk snapshot posting finance dapat dibaca sistem finance melalui GET `/api/internal/v1/finance-postings/{posting_id}/receipts/{receipt}/attachments` dan endpoint berkasnya. Core memeriksa token tenant, prefix jenis dan status pending/posted; module menjawab apakah parent Penerimaan aktif masih milik tenant/entitas posting melalui `FinanceEvidenceRecordType`. Ini hak integrasi atas bukti posting, terpisah dari izin sesi pengguna CoreERP. Pembaca BO memeriksa role/unit penggunanya sendiri. File tetap pada storage CoreERP, daftar mengirim metadata publik, dan unduh memeriksa hash/ukuran25MiB. Snapshot jurnal dan ACK tidak berubah saat bukti dibuka. Tidak berlaku bagi semua jenis dokumen aset; kiriman lama tanpa receipt tidak mendapat akses lewat tebakan.

## Nomenklatur kode aset

Reference `management-aset.asset-code` membentuk kode dari kode kelompok harta fiskal pada grup, kode grup, kode lokasi pertama, tahun tanggal perolehan, dan nomor urut empat digit. Contoh `01.00A.UGD.2026.0001`. Semua kode master berasal dari database tenant; nama lokasi atau kelompok tidak ditulis mati pada Core. Tahun perolehan tetap berlaku untuk impor aset lama, bukan tahun ketika impor dijalankan.

Counter terpisah per perusahaan dan kombinasi nilai yang tercetak. Kombinasi lain mulai dari 0001, maksimum 9999. Dua record kelompok fiskal berversi dengan kode yang sama dan kombinasi lain yang sama memakai satu counter; versi record tidak boleh membuat dua kode aset identik.

Kode tidak berubah saat aset pindah lokasi atau grup. Penerimaan dan pemecahan aset meminta nomor lewat `AssetNumberSequenceIssuer::issueAssets()` di dalam transaksi dokumennya. Permintaan nomor diurutkan berdasarkan kombinasi nilai agar dokumen yang memuat baris terbalik tidak saling menunggu counter. Data master dibaca dengan shared lock supaya perubahan grup atau lokasi tidak membuat kode berbeda dari data awal aset. Lokasi dokumen yang kosong memakai lokasi bawaan grup; tanpa kode kelompok atau lokasi yang diperlukan, penyelesaian ditolak dan nomor tidak terpakai. Format baru memakai reference baru; nomor lama dan riwayatnya tidak ditulis ulang.

Halaman ini untuk developer. Isinya bukan cara memakai layar, melainkan cara kerja register aset di dalam: data apa yang disimpan, aturan mana yang dijaga kode, dan kenapa aturannya begitu.

Di menu modul, layarnya bernama **Inventarisasi aset** dan jalurnya `/management-aset/inventarisasi-aset` — id entri menu pada `app.yaml` sekaligus jalur rutenya. Nama "register aset" dipakai di sini dan di kode untuk datanya, bukan untuk layarnya.

Register aset adalah **catatan satu barang fisik milik perusahaan**, sejak diterima sampai dilepas. Satu baris di sini mewakili satu benda nyata: satu mesin, satu mobil, satu laptop. Bukan stok, bukan kuantitas agregat — kalau perusahaan membeli sepuluh laptop yang sama, ada sepuluh baris record.

## FactBox dan catatan record

Daftar inventarisasi mempunyai record aktif yang terpisah dari pilihan banyak untuk cetak label.
Klik baris memilih satu aset dan memperbarui FactBox tanpa berpindah halaman; kode aset dan tindakan
**Buka rincian** membuka halaman record. Tidak ada aset aktif saat daftar pertama kali dimuat.
Foto, lampiran, dan catatan dibaca berdasarkan ID aset aktif, bukan kode bisnisnya.

Tab Lampiran pada daftar dan rincian memuat berkas serta catatan teks, mengikuti
[Notes pada FactBox Business Central](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-how-add-link-to-record).
Catatan disimpan Core di `document_notes`, dengan `tenant_id`, `record_type`, `record_id`, `content`,
klasifikasi data induk, penulis, waktu, dan versi baris. Catatan tidak mengubah keterangan pada aset.
Hak baca dan ubah mengikuti `AttachmentRecordType` induk; record di luar tenant atau hak organisasi
tetap dijawab 404. Arsip mengisi `deleted_at`, dan edit maupun arsip memerlukan versi terbaru.
Catatan tidak memerlukan nomor dokumen atau workflow sendiri.

Endpoint sesi Shell berada di `/api/v1/records/{recordType}/{recordId}/notes`: GET untuk daftar,
POST untuk menambah, serta PATCH/DELETE pada `/{note}` untuk mengubah atau mengarsipkan.
Implementasinya ada pada `AttachmentController`, `DocumentNote`, dan `record-notes.tsx` di Core;
regresi hak akses, tenant, versi, dan arsip ada pada `DocumentAttachmentTest`.

## Nomor dan penelusuran antarperusahaan

Nomor penerimaan (`management-aset.penerimaan-aset`) dan nomor aset (`management-aset.aset`)
diterbitkan per entitas legal. Prefix tetap mengikuti konfigurasi number sequence; angka urut
bertambah dalam PT masing-masing. Dua PT boleh mempunyai nomor yang sama. Indeks unik pada
`aset_tr_penerimaan_aset` dan `aset_tr_aset` menjaga `(tenant_id, legal_entity_id, kode)` hanya
untuk baris yang belum diarsipkan, selaras dengan scope penerbitnya.

Identitas relasi dan URL tetap `id`, bukan `kode`. Daftar penerimaan dan register menampilkan
perusahaan di kolom tersendiri; judul rincian menyebut perusahaan bersama nomor. Posting finance
membawa `legal_entity` dan `posting_id` yang diturunkan dari id dokumen. Pembaca memilih database
tujuan berdasarkan entitas legal dan menjaga idempotensi berdasarkan `posting_id`, bukan nomor
penerimaan saja.

Kegagalan menyimpan atau menyelesaikan penerimaan tampil sebagai pesan yang tetap terlihat di
form, sementara isian tetap tersedia. Error 5xx tetap dilaporkan oleh penangan server ke Sentry;
layar tidak menampilkan SQL atau detail exception. Regresi di `PenerimaanAsetTest` memeriksa
penerimaan hingga aset terbit pada dua PT bernomor sama, serta penolakan duplikat aktif di satu PT.

```mermaid
graph TD
    subgraph ASET["Satu Baris Aset (tr_aset)"]
        KODE["Kode Aset (Number Sequence Core)"]
        NAMA["Nama Aset (Identitas Deskriptif)"]
        STATE["Lifecycle State: received, in_use, decommissioned, disposed"]
    end

    GROUP["Group Aset (Sumbu Finansial)"] -->|Menentukan| BUKU["Buku Penyusutan (tr_buku_aset)"]
    JENIS["Jenis Aset (Sumbu Teknis)"] -->|Menentukan| ATRIBUT["Definisi Atribut (tr_aset_atribut)"]
    LOKASI["Lokasi Aset"] -->|Menentukan Otomatis| DIMENSI["Dimensi Keuangan (Biaya)"]

    ASET --> GROUP
    ASET --> JENIS
    ASET --> LOKASI
    ASET --> BUKU
    ASET --> ATRIBUT
    ASET --> DIMENSI
```

---

## Dua sumbu klasifikasi, dan kenapa keduanya wajib

Ini konsep paling penting di modul ini. Setiap aset menunjuk **dua** master sekaligus, dan keduanya tidak saling menyaring:

| Sumbu | Kolom | Menentukan |
| --- | --- | --- |
| **Group aset** | `group_aset_id` | Perlakuan uang: buku penyusutan, kelompok harta fiskal, pembebanan |
| **Jenis aset** | `jenis_aset_id` | Perlakuan teknis: atribut apa yang harus diisi, pekerjaan maintenance apa yang berlaku |

Dua mobil bisa berada di group yang sama (disusutkan dengan metode yang sama) tetapi jenis yang berbeda (yang satu truk butuh catatan tonase dan kilometer, yang lain mobil dinas tidak). Sebaliknya juga bisa.

Karena itu **memilih group tidak mempersempit pilihan jenis**, dan sebaliknya. Kalau Anda melihat kode yang menyaring salah satu berdasarkan yang lain, itu bug.

Dulu keduanya tersusun sebagai rantai `group → kategori → jenis`. Susunan itu sudah dibongkar mengikuti model Dynamics 365 F&O; sekarang keduanya ditunjuk langsung dari aset secara datar dan sejajar.

---

## Perjalanan hidup satu aset

Kolomnya `lifecycle_state`. Tiga nilai yang hidup, dan hanya kode tertentu yang boleh mengubahnya:

```mermaid
stateDiagram-v2
    [*] --> received: POST /penerimaan-aset/{id}/selesaikan
    received --> decommissioned: Persetujuan Workflow Core (core.workflow.decision.v2)
    decommissioned --> disposed: Dokumen Penjualan / Pemusnahan
    disposed --> [*]
```

| Status | Artinya | Diubah oleh |
| --- | --- | --- |
| `received` | Sudah tercatat sebagai aset | Otomatis saat aset dibuat |
| `decommissioned` | Disetujui untuk dihentikan pemakaiannya | Keputusan workflow dari Core |
| `disposed` | Sudah dijual atau dimusnahkan | Dokumen penjualan / pemusnahan |

::: warning `in_use` tidak lagi ditulis
Sampai 17 September 2026 ada nilai keempat, `in_use`, dan diagram di halaman ini menggambarkan `in_use --> decommissioned` seolah aset harus dipakai dulu sebelum boleh didekomisioning. **Itu tidak pernah benar.** Tidak satu pun pemeriksaan di kode menyebut `in_use`; ketujuh pembaca `lifecycle_state` hanya menanyakan `decommissioned` atau `disposed`, dan aset `received` selalu bisa langsung didekomisioning.

Yang menulis `in_use` hanya `POST /aset/{id}/penempatan`, sehingga nilainya juga terbalik dari namanya: aset yang dipakai harian tetapi tidak pernah dimutasi selamanya `received`, sedangkan aset yang dimutasi ke gudang penyimpanan berlabel "Digunakan". Endpoint itu dan penulisan `in_use` sama-sama dibuang.

Pertanyaan "aset ini sudah dipakai atau belum" dijawab `placed_in_service_on`, yang memang dibaca — ia menentukan `depreciation_start_on` tiap buku. Baris lama yang terlanjur bernilai `in_use` dibiarkan apa adanya dan tetap punya labelnya di layar.
:::

Arahnya satu jalan. Yang perlu diingat saat menulis kode baru:
- Aset `decommissioned` atau `disposed` **tidak bisa dimutasi** lagi.
- Aset `disposed` **tidak bisa diubah** sama sekali.
- Aset baru bisa dijual atau dimusnahkan **setelah** statusnya `decommissioned`. Persetujuan tidak bisa dilangkahi.

Status `decommissioned` tidak diputuskan app ini. Ia datang dari keputusan workflow milik Core lewat event bertanda tangan `core.workflow.decision.v2`.

---

## Data yang disimpan

Tabel utamanya `aset_tr_aset`, dan model PHP-nya `Aset`. Sampai 18 September 2026 tabel itu bernama `aset_tr_penerimaan_aset`: namanya menyebut kejadian penerimaannya, bukan asetnya. Nama itu kini dipakai dokumen penerimaan yang memang berhak atasnya, dan registernya memakai nama bendanya.

Kolom yang perlu Anda kenali:

| Kolom | Isi |
| --- | --- |
| `kode` | Nomor aset. Diterbitkan Core, tidak pernah dibuat app ini |
| `nama` | Nama yang menjelaskan benda nyata, misalnya "Mesin Bubut CNC Lathe 2000". Wajib diisi saat penerimaan dan boleh dikoreksi |
| `legal_entity_id` | Badan hukum pemilik. Menentukan tahun buku dan penyusutan |
| `responsible_org_unit_id` | Unit kerja penanggung jawab sekarang. Ikut berubah saat mutasi |
| `financial_dimension_org_unit_id` | Unit yang menanggung biayanya. Diambil dari lokasi kalau lokasinya dipetakan, kalau tidak ikut unit pemakai |
| `kelompok_harta_fiskal_id` | Kelompok pajak. **Disalin** dari group saat penerimaan |
| `parent_asset_id` | Induk, kalau aset ini komponen dari aset lain |
| `acquired_on` | Tanggal diterima |
| `placed_in_service_on` | Tanggal mulai dipakai. Ini yang jadi dasar hitungan penyusutan |
| `acquisition_value` | Nilai perolehan |

Tabel pendukung:

| Tabel | Isi |
| --- | --- |
| `aset_tr_penempatan_aset` | Riwayat penempatan. Satu baris per perpindahan, tidak pernah ditimpa |
| `aset_tr_aset_atribut` | Nilai atribut teknis dinamis milik aset ini |
| `aset_tr_buku_aset` | Buku penyusutan yang dibentuk otomatis saat aset dibuat |

---

## Endpoint

Semuanya di bawah `/api/v1`:

| Endpoint | Gunanya | Permission |
| --- | --- | --- |
| `GET /aset` | Daftar aset, mendukung `?q=` (kode, nama, serial), filter status | `aset.read` |
| `POST /penerimaan-aset` | Draf dokumen penerimaan (wajib `Idempotency-Key`) | `penerimaan-aset.create` |
| `POST /penerimaan-aset/{id}/selesaikan` | Melahirkan asetnya; satu unit satu aset bernomor | `aset.create` |
| `GET /penerimaan-aset/{id}/ringkasan` | Berapa aset yang akan lahir, dan mana yang tak akan disusutkan | `penerimaan-aset.read` |
| `GET /penerimaan-aset/{id}/pratinjau-posting` | Jurnal perolehan yang akan terbit, masalahnya, dan hal yang menolak penyelesaian | `penerimaan-aset.read` |
| `GET /penerimaan-aset/vendor?legal_entity_id=` | Vendor aktif entitas legal itu, untuk pemilih vendor | `penerimaan-aset.read` |
| `GET /penerimaan-aset/buku?group_aset_id=` | Buku yang akan lahir untuk aset group itu, buku yang di-post lebih dulu, untuk isian saldo awal per buku | `penerimaan-aset.read` |
| `POST /penerimaan-aset/impor-saldo-awal` | Impor saldo awal dari CSV: pratinjau, atau draf saldo awal dengan `apply=1` | `penerimaan-aset.create` |
| `GET /penerimaan-aset/impor-saldo-awal/templat` | Baris judul templat CSV impor saldo awal | `penerimaan-aset.create` |
| `PUT /penerimaan-aset/{id}/aset` | Mengisi nomor seri seluruh aset dokumen sekaligus | `aset.update` |
| `GET /aset/{id}` | Detail aset lengkap dengan nilai atribut dan bukunya | `aset.read` |
| `PATCH /aset/{id}` | Koreksi data aset; koreksi nilai perolehan juga menerbitkan jurnal koreksinya | `aset.update` |
| `GET /aset/{id}/pratinjau-koreksi` | Selisih dan jurnal koreksi nilai perolehan yang akan terbit, beserta yang menahannya | `aset.update` |
| `GET /aset/{id}/history` | Riwayat penempatan dan mutasi | `aset.read` |
| `POST /mutasi-aset/{id}/selesaikan` | Memindahkan aset ke lokasi atau unit lain | `aset.mutate` |

---

## Contoh Permintaan dan Respons

### 1. Menerima Aset: Satu Dokumen, Dua Puluh Kursi

Dua langkah, seperti mutasi: susun dokumennya, lalu selesaikan. Draf belum melahirkan aset
apa pun, dan itulah kesempatan terakhir memperbaikinya — nomor aset tidak dapat ditarik
kembali setelah terbit.

Nilai diisi **per unit**, bukan total. Ambang kapitalisasi dibandingkan terhadap nilai satu
aset: dua puluh kursi lima ratus ribu tidak melewati ambang sepuluh juta hanya karena datang
bersamaan.

```http
POST /api/modules/management-aset/v1/penerimaan-aset HTTP/1.1
Host: localhost:8000
Idempotency-Key: f47ac10b-58cc-4372-a567-0e02b2c3d479
Content-Type: application/json

{
  "legal_entity_id": "01JMB8LE0001",
  "responsible_org_unit_id": "01JMB8W8K2L3M4N5P6Q7R8S9T0",
  "tanggal": "2026-03-01",
  "tanggal_siap_pakai": "2026-03-15",
  "lokasi_aset_id": "01JMB8W9A1B2C3D4E5F6G7H8J9",
  "currency_code": "IDR",
  "details": [
    {
      "nama": "Kursi tunggu tiga dudukan",
      "group_aset_id": "01JMB8W3Z9E4T0K1M9P5A2Q3R1",
      "jenis_aset_id": "01JMB8W4A1B2C3D4E5F6G7H8J9",
      "jumlah": 20,
      "nilai_per_unit": 500000.00,
      "residu_per_unit": 0
    },
    {
      "nama": "Generator Diesel 50kVA Cummins",
      "group_aset_id": "01JMB8W3Z9E4T0K1M9P5A2Q3R1",
      "jenis_aset_id": "01JMB8W4A1B2C3D4E5F6G7H8J9",
      "pabrikan_aset_id": "01JMB8W6M1N2P3Q4R5S6T7U8V9",
      "model_aset_id": "01JMB8W7A9B8C7D6E5F4G3H2J1",
      "jumlah": 1,
      "nilai_per_unit": 150000000.00,
      "residu_per_unit": 15000000.00,
      "atribut": [
        { "tipe_atribut_id": "01JMB8ATRIB001", "nilai": 50.0 },
        { "tipe_atribut_id": "01JMB8ATRIB002", "nilai": "Solar / HSD" }
      ]
    }
  ]
}
```

Lalu diselesaikan. Dua puluh satu aset lahir, masing-masing dengan kodenya sendiri dari
number sequence `management-aset.aset` — bukan diturunkan dari nomor dokumen, karena kode
aset adalah kunci alami yang dipakai seumur hidup aset dan tidak boleh bergantung pada
dokumen yang masih dapat dikoreksi.

```http
POST /api/modules/management-aset/v1/penerimaan-aset/01JMB8PNR0001/selesaikan HTTP/1.1
Content-Type: application/json

{ "version": 1 }
```

Nomor seri sengaja kosong saat penerimaan — kardusnya belum dibuka. Ia diisi sesudahnya,
sekaligus untuk seluruh dokumen:

```http
PUT /api/modules/management-aset/v1/penerimaan-aset/01JMB8PNR0001/aset HTTP/1.1
Content-Type: application/json

{
  "serial": [
    { "aset_id": "01JMB8AST0001", "serial_number": "CUM-2026-99182" },
    { "aset_id": "01JMB8AST0002", "serial_number": null }
  ]
}
```

### 2. Memindahkan / Mutasi Aset

Dua langkah: susun berita acaranya, lalu selesaikan serah terimanya. Draf belum memindahkan apa pun.

```http
POST /api/modules/management-aset/v1/mutasi-aset HTTP/1.1
Host: localhost:8000
Content-Type: application/json
Idempotency-Key: 6f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8

{
  "legal_entity_id": "01JMB8LE_METTA",
  "responsible_org_unit_id": "01JMB8ORG_ENGINEER",
  "tanggal": "2026-06-01",
  "tujuan_lokasi_id": "01JMB8LOC_GEDUNG_B",
  "tujuan_org_unit_id": "01JMB8ORG_MAINTENANCE",
  "diserahkan_oleh_user_id": "01JMB8USR_EVA",
  "diterima_oleh_user_id": "01JMB8USR_DIVA",
  "alasan": "Relokasi ke Gedung Workshop B",
  "details": [
    { "asset_id": "01JMB8W9A1B2C3D4E5F6G7H8J9" }
  ]
}
```

```http
POST /api/modules/management-aset/v1/mutasi-aset/01JMB8MUT0001/selesaikan HTTP/1.1
Host: localhost:8000
Content-Type: application/json

{ "version": 1 }
```

Lokasi asal tidak dikirim: ia dibaca dari asetnya dan dibekukan pada baris dokumen saat serah terima diselesaikan.

---

## Layar dan Struktur Form (`AssetPage.tsx`)

Layar utama menampilkan tabel daftar aset dengan pencarian cepat dan Sheet formulir yang memiliki seksi ber-accordion:

```mermaid
graph TD
    SHEET["Sheet Panel Inventarisasi Aset"]
    SHEET --> S1["1. Identitas & Klasifikasi: Nama, Kode (Auto), Group (Finansial), Jenis (Teknis), Kondisi"]
    SHEET --> S2["2. Pabrikan & Model: Pabrikan, Model, Serial Number, Nomor Model"]
    SHEET --> S3["3. Finansial & Tanggal: Nilai Perolehan, Residual, Tgl Perolehan, Tgl Mulai Dipakai"]
    SHEET --> S4["4. Lokasi & Organisasi: Lokasi Fisik, Unit Penerima, Unit Pemakai, Dimensi Biaya Otomatis"]
    SHEET --> S5["5. Atribut Teknis Dinamis: Field Teks/Angka/Tanggal yang dirender sesuai Jenis Aset"]
    SHEET --> S6["6. Riwayat Penempatan: Tab history perpindahan unit dan lokasi"]
    SHEET --> S7["7. Komponen: Penunjukan aset induk (parent_asset_id)"]
```

---

## Hak akses dan Batas Tanggung Jawab

| Permission | Untuk |
| --- | --- |
| `management-aset.aset.read` | Melihat daftar dan detail |
| `management-aset.aset.create` | Menerima aset baru |
| `management-aset.aset.update` | Mengoreksi data |
| `management-aset.aset.mutate` | Memindahkan ke unit atau lokasi lain |

Punya permission belum cukup. Setiap pembacaan dan penulisan aset masih disaring lagi lewat `OrganizationScope`, memakai kebijakan `management-aset.asset-responsibility`.

Core menyusun daftar badan hukum dan unit kerja yang boleh diakses pengguna, dan modul membacanya lewat kontrak `RequestContext`. Kueri disaring berdasarkan daftar itu. Dua orang dengan permission yang sama persis tetap melihat daftar aset yang berbeda sesuai unit kerja mereka. **Jangan pernah mempercayai id organisasi yang dikirim dari browser.**

---

## Jurnal perolehan

Menyelesaikan penerimaan juga menerbitkan jurnal perolehan `asset.acquisition` ke [feed posting finance](/dev/34-feed-posting-finance), **di transaksi yang sama** dengan asetnya (`Services/AcquisitionPosting`, TODO 9.4). Penerimaan yang gagal tidak meninggalkan posting, dan penerimaan yang selesai pasti punya posting. `posting_id`-nya `AST-ACQ-<id penerimaan>`, jadi percobaan ulang tidak menerbitkan posting kedua.

| Baris | Akun dari posting group | Nilai |
| --- | --- | --- |
| Debit, per group dan unit dimensi | Harga perolehan | Jumlah nilai baris penerimaan |
| Debit, per group dan unit dimensi, bila ada PPN | PPN Masukan | Jumlah PPN baris penerimaan |
| Kredit, per group dan unit dimensi | Lawan hutang (`direct_payable`), perantara (`clearing`), atau lawan hibah (`hibah`) | Nilai + PPN |

Kepala dokumen membawa **cara perolehan** (`pembelian` bawaan, atau `hibah`), **vendor** milik Core, **nomor dan tanggal faktur vendor**; baris membawa **PPN per unit**. `posting_date` adalah tanggal terima, `document_date` tanggal faktur bila diisi, `occurred_at` jam penyelesaian.

**Pembulatan di sumber, dan register sama persis dengan jurnal** (K-20). Harga satuan dan PPN per unit boleh memakai presisi harga satuan mata uangnya (IDR bawaan 3 desimal). Nilai baris = bulat(harga satuan × jumlah) ke presisi nilai (IDR bawaan 2 desimal), dan nilai tiap aset adalah pembagian nilai yang sudah bulat itu: sisa pembulatannya dibagikan satu sen ke aset pertama. Tiga kursi × 333.333,333 menjadi 1.000.000,00 di jurnal dan 333.333,34 + 333.333,33 + 333.333,33 di register. Tanpa pembagian itu, register menjumlah 999.999,99 sementara hutangnya 1.000.000,00, dan selisih satu sen itu tidak pernah hilang.

**Yang menolak penyelesaian**, diperiksa sebelum nomor aset terbit dan ditampilkan lebih dulu di pratinjau:

- **Pembelian tanpa vendor** pada entitas legal bermode `direct_payable`, mode bawaan entitas yang belum disetel (TODO 9.2.1). Pada mode itu posting inilah hutangnya, dan hutang tanpa pemasok tidak dapat dibayar.
- **Group tanpa buku yang di-post ke finance**: semua buku di matriks group × buku memorandum (`posting_layer = none`), atau matriksnya kosong. Mengikuti Dynamics 365 (keputusan pemilik produk, 24 September 2026, K-26): F&O hanya menerima buku berlapisan Current pada purchase order dan vendor invoice dan menghentikan posting bila tidak ada, BC menolak faktur aset yang depreciation book-nya tidak terintegrasi ke G/L. Jurnal perolehan dibuat **sekali per aset**, lewat satu buku yang di-post (`current` lebih dulu), bukan sekali per buku.
- **Mata uang** yang presisinya belum disetel, atau presisi nilainya lebih halus dari dua desimal register aset.

**Yang tidak menolak**: pemetaan akun yang kosong atau nonaktif, dan unit tanpa nomor. Postingnya terbit sebagai `held` dan penerimaannya tetap selesai (K-18); setelah pemetaannya dibenahi, Validasi ulang melepasnya. Penerimaan bernilai nol tidak menerbitkan posting.

`InvalidPosting` dari Core adalah bug penerbit (K-22): dilaporkan ke pemantauan kesalahan, transaksinya dibatalkan, dan layar menerima 500 `posting_failed` dengan pesan yang dapat dibaca.

## Saldo awal aset lama

Aset yang sudah berjalan di sistem lama masuk lewat penerimaan ber-cara perolehan **saldo awal** (area 10). Tanggal terimanya diisi tanggal perolehan asli, paling lambat cutover entitas legal; vendor, faktur, dan PPN tidak berlaku. Tiap baris membawa **akumulasi per unit** dan **periode berjalan** — jumlah periode yang sudah disusutkan sampai cutover — untuk buku yang di-post ke finance. Angka itu juga bawaan buku lain; buku yang angkanya berbeda, lazimnya buku fiskal, diisi tersendiri di bagian *Saldo awal per buku* (K-28, mengikuti transaksi aset per buku di F&O dan BC).

Menyelesaikannya menerbitkan `asset.opening_balance` (`AST-OPB-<id penerimaan>`) **bertanggal cutover**, dengan tanggal perolehan asli sebagai tanggal dokumennya (K-27): posting bertanggal sebelum cutover akan berstatus `manual` dan tidak pernah sampai ke finance.

| Baris | Akun dari posting group | Nilai |
| --- | --- | --- |
| Debit, per group dan unit dimensi | Harga perolehan | Jumlah nilai baris |
| Kredit, per group dan unit dimensi | Akumulasi penyusutan | Akumulasi buku yang di-post × jumlah |
| Kredit, per group dan unit dimensi | Penyeimbang saldo awal | Nilai bukunya: nilai − akumulasi |

Setiap buku aset lahir dengan akumulasinya sendiri (`accumulated_depreciation` = `opening_accumulated_depreciation`), nilai buku = perolehan − akumulasi, dan `elapsed_periods_offset` = periode berjalannya. Penyusutan berikutnya tidak dapat diusulkan untuk periode sebelum cutover, dan periode pertama sesudahnya dihitung sebagai periode ke-(offset + 1): garis lurus sisa umur membagi nilai buku sisanya ke sisa masa manfaat.

Selain aturan penerimaan biasa, yang menolak penyelesaian saldo awal: entitas legal yang **belum punya cutover**, dan **tanggal perolehan sesudah cutover** — aset itu dicatat sebagai pembelian atau hibah. Saat disimpan, akumulasi ditambah residu tidak boleh melebihi nilai per unit, dan periode berjalan tidak boleh melebihi masa manfaat buku yang memakainya.

### Impor dari CSV

Untuk memindahkan banyak aset sekaligus, **Impor saldo awal** di daftar penerimaan membaca berkas CSV (kolom `tanggal`, `tanggal_siap_pakai`, `lokasi`, `nama`, `group`, `jenis`, `kondisi`, `jumlah`, `nilai_per_unit`, `residu_per_unit`, `akumulasi_per_unit`, `periode_berjalan`, `keterangan`, ditambah `akumulasi_per_unit:<KODE BUKU>` dan `periode_berjalan:<KODE BUKU>` untuk buku yang berbeda). Master ditulis dengan kodenya. Berkas bertitik koma dibaca seperti Excel berbahasa Indonesia: titik pemisah ribuan, koma pemisah desimal.

Berkas diperiksa lebih dulu. Pratinjaunya menyebut draf yang akan lahir — satu per tanggal perolehan, tanggal siap pakai, dan lokasi — atau baris yang ditolak beserta nomor baris dan alasannya; setiap draf melewati aturan yang sama persis dengan layar. Draf baru dibuat setelah pratinjaunya bersih, semuanya atau tidak sama sekali, dan tetap draf: jurnal saldo awalnya terbit saat tiap draf diselesaikan.

## Koreksi nilai perolehan

Nilai perolehan aset yang belum disusutkan dapat dikoreksi dari layar detail aset, misalnya karena fakturnya ternyata 510 juta padahal tercatat 500 juta. Menyimpannya menerbitkan jurnal koreksi `asset.acquisition_adjustment` ke [feed posting finance](/dev/34-feed-posting-finance) **di transaksi yang sama** (`Services/AcquisitionAdjustment`, TODO 12): nilai yang gagal dijurnal tidak berubah, dan nilai yang berubah pasti membawa jurnalnya — atau sebab kenapa tidak ada.

| Baris | Akun dari posting group | Nilai naik | Nilai turun |
| --- | --- | --- | --- |
| Harga perolehan | Harga perolehan | Debit selisih | Kredit selisih |
| Lawan jurnal asal | Lawan hutang atau perantara menurut mode jurnal perolehannya, lawan hibah, atau penyeimbang saldo awal | Kredit selisih | Debit selisih |

- **Akun lawannya mengikuti jurnal perolehan asalnya** (K-33), dan untuk pembelian modenya juga. Mode dibaca dari posting asal, bukan dari setelan hari ini: aset yang dibeli saat entitasnya `direct_payable` tetap dikoreksi ke hutang walaupun entitas itu kini `clearing` (K-10). Koreksi pembelian `direct_payable` membawa vendor jurnal asalnya: nilai naik berarti tagihan tambahan, nilai turun nota kredit.
- **Bertanggal hari koreksi**, bukan tanggal perolehan (K-34): koreksi masuk ke periode yang masih terbuka. Layar mengirim tanggal lokal penggunanya, dan server hanya menerima hari ini plus-minus satu hari.
- **Satu posting per koreksi**, `AST-ADJ-<id aset>-<nomor urut koreksi>`, dengan `adjusts_posting_id` menunjuk `AST-ACQ-…` atau `AST-OPB-…` dan dimensi aset itu saat dikoreksi. Baris asetnya dikunci selama koreksi, jadi dua koreksi serentak tidak pernah memakai nomor urut yang sama, dan yang kedua menghitung selisihnya dari nilai yang sudah dikoreksi yang pertama.
- **Tanpa posting, register tetap berubah** (K-35), bila jurnal perolehannya dicatat manual — bertanggal sebelum cutover atau terbit saat feed mati — atau aset itu tidak punya jurnal perolehan sama sekali. Layar menyebut sebabnya.

Sebelum disimpan, layar menampilkan jurnal koreksinya beserta masalahnya (`GET /aset/{id}/pratinjau-koreksi`, K-36), dan **alasan koreksi wajib**: alasannya ikut ke keterangan jurnal (`source_document.description` dan `details.reason`). Yang menolak koreksi: aset yang sudah punya periode penyusutan (409, seperti sebelumnya), aset yang sudah dilepas, alasan kosong, tanggal selain hari ini, nilai dengan lebih dari dua desimal, dan selisih yang lebih halus dari presisi mata uangnya. Pemetaan akun yang kosong tidak menolak: jurnalnya terbit `held` dan koreksinya tetap tersimpan (K-18).

## Label aset berkode QR

Label yang ditempel pada barang, lalu dipindai saat stock opname. Padanannya laporan **Fixed asset bar codes** (`AssetBarcode`) di Dynamics 365 Finance — *Fixed assets > Reports > Base data > Fixed asset bar codes* — yang dicetak dari field barcode aset ([Microsoft Learn](https://learn.microsoft.com/en-us/dynamicsax-2012/appuser-itpro/fixed-asset-bar-codes-report-assetbarcode)). Business Central tidak punya laporan label aset tetap; yang dimilikinya hanya modul Barcode di System Application untuk menyandikan teks menjadi gambar QR di dalam laporan.

**Cara mencetak.** Di daftar Inventarisasi aset, centang asetnya lalu pilih **Cetak label**; tanpa centang, yang dicetak semua aset yang sedang tampil sesuai pencarian. Dari rincian satu aset, **Cetak label** mencetak label aset itu saja. Lembarnya terbuka di tab baru dan dicetak dari dialog cetak peramban dengan skala 100%.

**Isi QR adalah kode aset, bukan alamat layar.** Ini setelan F&O *Bar code equals fixed asset number* tanpa field barcode tersendiri. Kode aset tidak pernah berganti, terbaca pemindai mana pun tanpa jaringan, dan hasil pindaian dari pemindai bergaya keyboard langsung masuk ke kotak cari register, yang memang mencari menurut kode. Alamat layar ikut berubah bila domain atau rute berubah, dan label yang sudah tertempel di ratusan barang tidak dapat ditarik untuk dicetak ulang. Bila kelak tenant butuh barcode yang berbeda dari nomor aset (misalnya label lama dari sistem sebelumnya), barulah field barcode tersendiri seperti F&O ditambahkan.

**Lembarnya.** Kertas label A4 3 × 8 (24 label, 63,5 × 33,9 mm per label, margin atas 12,9 mm, margin samping 7,2 mm). Setiap label memuat QR dengan koreksi kesalahan tingkat M (tetap terbaca bila sekitar 15% tergores), kode aset, nama, lokasi, dan unit kerja penanggung jawab. QR selebar 25 mm, dan teks memakai sisa tinggi label: nama sampai empat baris, lokasi dan unit masing-masing sampai dua baris, baru dipotong dengan elipsis bila masih lebih panjang. Kode aset tidak pernah dipotong. Lokasi dan unit kerja adalah keadaan saat dicetak; setelah mutasi, cetak ulang labelnya bila keduanya perlu terbaca di barang.

**Kenapa halaman cetak, bukan mesin laporan Core.** Mesin laporan mengisi layout Word/Excel dengan baris tabel yang diulang ke bawah, dan gambar hanya dikenalnya sebagai logo kop. Label adalah kisi tiga kolom dengan satu gambar QR per sel, dan itu tidak dapat diungkapkan layout tanpa mengubah renderer Core. Lembarnya karena itu halaman HTML berdiri sendiri, tanpa shell, dengan ukuran milimeter tetap; QR dibuat di server dengan `bacon/bacon-qr-code` yang sudah terpasang di Core.

| Hal | Aturannya |
| --- | --- |
| Alamat | `GET /management-aset/label-aset?ids=<id>,<id>` untuk aset terpilih, atau `?q=` untuk hasil pencarian; tanpa keduanya semua aset |
| Hak | `management-aset.aset.read`, sama dengan register. Tidak ada permission baru |
| Cakupan | Kebijakan data tanggung jawab aset seperti `GET /aset`; aset di luar unit kerja atau milik tenant lain tidak dicetak dan tidak disebut |
| Batas | 240 label (10 lembar) sekali cetak; lebih dari itu ditolak dengan pesan, juga di layar sebelum tab terbuka |
| `ids` tanpa id sah | Tidak pernah jatuh menjadi "semua aset" |

## Lampiran aset

Lampiran adalah berkas pendukung satu record aset, seperti foto kondisi atau dokumen pembelian.
Galeri foto untuk mengenali barang terpisah dari daftar lampiran. **Satu aset dapat memiliki beberapa
gambar**, dan setiap upload menambah foto tanpa menimpa foto sebelumnya. Polanya mengadaptasi
[MediaSet pada record Business Central](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-working-with-media-on-records).

Halaman rincian memasok isi tab **Detail** melalui slot `details` pada `RecordFactBox`. Untuk aset,
isinya komponen `AssetPicture`, yang menampilkan galeri lewat `RecordPictures` Core.
Halaman lain bebas memasok isi yang berbeda; FactBox SDK tidak mengandung aturan aset, vendor,
atau isi bisnis lain. SDK mengatur tab Detail/Lampiran, collapse–expand, dan layout pendamping.
Lebar panel dapat diubah melalui pembatas pada desktop, dengan pointer maupun tombol panah;
form utama tetap terpasang agar perubahan ukuran tidak membuang isian. Tombol perlebar memakai
ruang yang tersedia tanpa menutupi form utama. Pada layar sempit panel ditumpuk di bawah form.
Pembatas tampil sebagai garis satu piksel dengan area tarik transparan. Fokus pointer memakai
`preventScroll`, sebab pembatas setinggi form dapat menggulir browser ke tengah form bila menerima
fokus biasa. Perubahan lebar, collapse, dan expand tidak memasang ulang form utama.

Daftar menu mengikuti `app.yaml` yang didaftarkan ke katalog Core. Menu transaksi yang belum
dipakai disembunyikan dengan mengomentari entri navigasinya; form, route, dan permission tetap
tersedia. Setelah rilis, manifest wajib didaftarkan ulang agar menu server sesuai source.

Tab **Lampiran** memakai panel `RecordAttachments` milik Core, dengan jenis record `aset_tr_aset`.
Panel memakai endpoint sesi Core, bukan endpoint baru di module. Daftar dan batas upload dibaca
dari respons layanan; hak membaca dan mengubah tetap diperiksa `AssetAttachments`, termasuk
kebijakan organisasi record induk. Upload dan arsip dapat dilakukan dari mode baca halaman
bila pengguna punya hak mengubah aset. Pengarsipan membawa versi lampiran yang sedang dibuka.

Gambar JPEG/PNG dibuka dari endpoint download yang sama, sehingga pemeriksaan hak dan
hash berkas tetap berlaku. Preview memakai URL blob sementara yang dilepas saat dialog ditutup;
PDF, Word, dan Excel diunduh untuk dibuka di perangkat pengguna. Kegagalan upload, preview, download,
atau arsip tetap terlihat. Catatan teks langsung belum menjadi bagian panel ini.

Galeri memakai `GET` dan `POST /api/v1/records/{tabel}/{id}/pictures`. Berkasnya tetap disimpan
layanan Core pada `document_attachments`, dengan `kind = picture`; daftar lampiran hanya membaca
`kind = document`. Hak dan klasifikasi mengikuti record yang sama, tanpa permission baru. Tidak
ada batas satu foto per record: migration melepas indeks unik tunggal dari rilis 0.15.0 tanpa
mengubah atau menghapus foto yang sudah tersimpan. Upload yang bersamaan menambah baris terpisah
dan tidak mengarsipkan foto lainnya. Galeri diurutkan menurut waktu upload lalu id. Pengarsipan
memakai endpoint arsip berkas yang sama dan membawa id serta versi foto yang dipilih; foto lain
tetap aktif. Foto yang sudah diarsipkan tidak dipulihkan otomatis.

Foto hanya menerima JPG/JPEG/PNG, dengan batas ukuran dari konfigurasi lampiran Core. Foto lama
beserta berkasnya tetap tersimpan. Foto tidak mempunyai nomor baris dokumen dan tidak
menambah jumlah pada tab Lampiran. Metadata lampiran dimuat ketika panel terbuka agar angka di
tab sesuai daftar; isi berkas baru diambil saat preview atau download.

Foto dan dokumen memakai `RecordUploadDialog` Core yang sama, dengan drag-and-drop atau pemilih
berkas lokal. Keduanya menerima beberapa berkas sekaligus lalu mengunggahnya satu per satu.
Ekstensi dan ukuran ditampilkan pada daftar, galeri, dan preview. Batas ukuran dan jenis berkas
tetap berasal dari metadata endpoint, dan server tetap memvalidasi isi berkas.

`apiUpload` memakai XHR supaya progres berasal dari transfer multipart sebenarnya, dengan sesi,
CSRF, dan `CoreApiError` yang sama seperti klien fetch. Progres transfer dibedakan dari keberhasilan
penyimpanan: berkas baru dihitung selesai setelah server menjawab sukses. Menghentikan antrean
menyelesaikan permintaan aktif lalu melewati sisanya, sehingga tidak ada jawaban upload yang
dibuang hanya karena pengguna menekan berhenti. Jika upload gagal di tengah, berkas yang sudah
berhasil tetap tampil dan pesan menyebut jumlahnya; sisanya dapat dipilih kembali. Preview foto
dapat berpindah ke foto sebelumnya atau berikutnya. Pemeriksaan klien upload ada pada
`apps/core/scripts/test-core-api.mjs` dan berjalan dalam CI.

## Aturan yang dijaga, dan alasannya

**Group tidak bisa diganti setelah aset dibuat.** Buku penyusutan sudah terbentuk dari matriks group × buku saat penerimaan. Mengganti group berarti bukunya salah tanpa ada yang menyadari. Permintaan yang mencoba mengubahnya ditolak dengan pesan yang menjelaskan alasannya.

**Nama aset wajib, sedangkan kode aset adalah identitas sistem.** Kode diterbitkan Core dan stabil sebagai referensi dokumen. Nama menjelaskan benda yang dilihat petugas di lapangan, sehingga daftar aset dan pencarian tidak memaksa pengguna menghafal kode atau nomor seri.

**Nilai perolehan tidak bisa diubah setelah ada periode penyusutan.** Periode yang sudah jalan dihitung dari nilai itu. Kalau memang harus diubah, periodenya dibalik dulu di modul penyusutan. Sebelum itu, mengubahnya menerbitkan jurnal koreksi (lihat [Koreksi nilai perolehan](#koreksi-nilai-perolehan)).

**Tanggal mulai dipakai hanya bisa digeser kalau belum ada penyusutan.** Alasannya sama.

**Mengganti jenis aset menghapus semua nilai atributnya.** Atribut milik jenis lama tidak berlaku untuk jenis baru, jadi nilainya wajib dikirim ulang. Kalau tidak dikirim, atributnya kosong — itu disengaja, bukan kehilangan data.

**Aset tidak bisa jadi induk dirinya sendiri.** Diperiksa langsung untuk mencegah circular relationship.

**Model harus cocok dengan jenis dan pabrikannya.** Kalau sebuah jenis aset sudah punya daftar model, hanya model dari daftar itu yang boleh dipilih. Pabrikan pada model harus sama dengan pabrikan pada aset.

**Aset tidak bisa ditempatkan kalau buku penyusutannya belum lengkap.** Saat mutasi pertama, kode memeriksa apakah matriks group × buku sudah terisi dan profil tiap buku yang menghitung bisa dipakai. Kalau belum, mutasi ditolak. Ini sengaja: aset yang sudah `in_use` tetapi bukunya belum benar akan menghasilkan penyusutan yang salah diam-diam.

**Koreksi mengunci baris asetnya.** Satu aset bisa dikoreksi dari beberapa instance API sekaligus; tanpa kunci, penggantian baris atribut bisa saling menyelip di antara hapus dan sisip.

---

## Atribut per jenis aset

Kolom aset sudah tetap, tapi tiap perusahaan punya data tambahan yang berbeda. Itu ditampung lewat atribut empat tabel:
1. `aset_m_tipe_atribut`: Definisi nama, tipe data, dan satuan Core.
2. `aset_m_tipe_atribut_nilai`: Daftar pilihan untuk tipe dropdown.
3. `aset_m_jenis_aset_atribut`: Matriks atribut apa yang berlaku untuk jenis apa, dan mana yang `wajib`.
4. `aset_tr_aset_atribut`: Nilai sebenarnya milik aset, disimpan pada kolom tipe data aslinya (`nilai_text`, `nilai_number`, `nilai_boolean`, `nilai_date`, `tipe_atribut_nilai_id`).

Nilai divalidasi oleh `AssetAttributeValidator`.

---

## Yang datang dari Core

| Hal | Dari mana | Catatan |
| --- | --- | --- |
| Nomor aset (`kode`) | Number Sequence Core | Diminta dengan `legal_entity_id`, karena penomorannya bisa direset per tahun buku |
| Tahun buku | Fiscal calendar Core | Dipakai untuk menentukan periode penyusutan |
| Satuan ukur atribut | Unit of Measure Core | Memastikan standar satuan seragam lintas modul |
| Hak akses dan batas organisasi | Kontrak `TenantContext` dan `RequestContext` | Tidak pernah dibaca dari tabel Core langsung, walau berada di database yang sama |

---

## Editor rincian penerimaan

Baris penerimaan memakai `DocumentLines` SDK dengan kontrol sel rapat dan mode fokus.
Editor yang sama dipakai saat mode fokus dibuka atau ditutup; draft dan state kontrol
tetap ada. Pemilih banyak baris permintaan tetap mengikuti sisa yang dapat diterima.
Pemilih jenis aset bersama modul dapat menambah baris langsung tanpa rujukan permintaan,
tanpa mengubah baris yang sudah diisi atau menebak satuan dan nilai.

Footer merangkum jumlah aset serta perkiraan nilai dari isian baris. Perkiraan ini
belum menerapkan pembulatan mata uang per baris pada posting; pratinjau jurnal tetap
menjadi sumber nilai yang akan dibukukan. Tabel nomor seri aset hasil penerimaan tetap
memakai `DataTable` karena ia mengelola aset yang telah terbentuk.

## Di mana kodenya

| Berkas | Isinya |
| --- | --- |
| `src/Http/Controllers/transaksi/InventarisasiAset/AsetController.php` | Register aset, koreksi, pratinjau koreksi nilai, dan history |
| `src/Services/AcquisitionAdjustment.php` | Jurnal koreksi nilai perolehan |
| `src/Http/Controllers/transaksi/InventarisasiAset/AssetLabelController.php` | Lembar label aset berkode QR |
| `resources/views/asset-labels.blade.php` | Tata letak lembar label A4 |
| `ui/transactions/inventarisasi-aset/labels.ts` | Tombol Cetak label di daftar dan rincian aset |
| `ui/transactions/inventarisasi-aset/AcquisitionAdjustmentPreview.tsx` | Pratinjau dan alasan koreksi nilai di detail aset |
| `ui/transactions/inventarisasi-aset/AsetDetailPage.tsx` | Rincian aset dan pemasangan FactBox Core |
| `ui/transactions/inventarisasi-aset/AssetPicture.tsx` | Isi tab Detail yang ditentukan halaman aset |
| `packages/ui/src/components/fact-box.tsx` (dari akar repo) | Wadah, tab, collapse–expand, dan layout bersama |
| `apps/core/resources/js/components/record-fact-box.tsx` (dari akar repo) | Penghubung FactBox dengan lampiran Core |
| `apps/core/resources/js/components/record-pictures.tsx` (dari akar repo) | Upload beberapa foto, galeri, preview, dan arsip per foto |
| `apps/core/resources/js/components/record-attachments.tsx` (dari akar repo) | Panel lampiran bersama, preview, download, dan arsip |
| `src/Http/Controllers/transaksi/MutasiAset/MutasiAsetController.php` | Dokumen mutasi dan penyelesaian serah terima |
| `src/Models/transaksi/InventarisasiAset/Aset.php` | Model `Aset` (tabel `aset_tr_aset`) |
| `src/Support/OrganizationScope.php` | Penyaringan berdasarkan tanggung jawab organisasi |
| `src/Support/AssetAttributeValidator.php` | Validasi nilai atribut |
| `src/Services/AssetNumberSequenceIssuer.php` | Permintaan nomor ke Core |
| `ui/transactions/inventarisasi-aset/AssetPage.tsx` | Layar register aset, tabel, dan Sheet detail |
| `database/migrations/2026_07_28_090000_create_asset_register_and_depreciation_tables.php` | Tabel aset dan penyusutan |
| `database/migrations/2026_08_07_130000_create_asset_attribute_tables.php` | Tabel atribut dinamis |
| `contracts/src/paths/aset.yaml` | Kontrak OpenAPI endpoint aset |

---

## Bukti perolehan dan nomor PO

`purchase_order_reference` pada Penerimaan adalah nomor PO manual opsional, maksimal 80 karakter.
Nilai kosong menjadi null. Field ini hanya dapat diubah bersama draf Penerimaan; ia tidak
menerbitkan nomor baru dan tidak menganggap nomor permintaan pembelian sebagai nomor PO.

Dokumen pendukung pada Penerimaan tersimpan memakai layanan lampiran Core untuk record
`aset_tr_penerimaan_aset`, mengikuti hak baca/ubah dan lingkup organisasi Penerimaan. Panel
ini mengunggah lampiran header yang berlaku pada seluruh aset hasil dokumen; jenis dan batas
berkas mengikuti konfigurasi Core. Detail aset menyediakan tautan ke Penerimaan asal bila
pengguna mempunyai hak baca Penerimaan. Berkas tidak disalin per aset atau periode penyusutan.
Panel belum menyediakan upload khusus baris, karena penyimpanan draf Penerimaan saat ini
mengganti seluruh baris dan hubungan bukti harus diamankan sebelum kemampuan itu ditambahkan.

Posting perolehan menyertakan `details.receipt`; setiap aset pada posting penyusutan membawa
`details.assets[].receipt` bila asal Penerimaan masih tersedia dalam tenant dan entitas yang
sama. Referensi berisi ID/nomor Penerimaan, nomor PO atau null, dan jenis record lampiran.
Aset tanpa asal Penerimaan membawa null. Data ini snapshot saat posting terbit, sehingga
penambahan metadata tidak mengubah payload lama atau akun, nominal, dimensi, serta aturan ack.
Metadata tersebut belum memberi klien BO akses unduh; contract dan otorisasi akses dokumen
eksternal merupakan pekerjaan lanjutan.

Regression terkait ada pada `PenerimaanAsetTest`, `AcquisitionPostingTest`, dan
`DepreciationPostingTest`: panjang/pelepasan nomor PO, snapshot PO pada perolehan, dan
penelusuran dokumen asal pada penyusutan. Penerapan runtime bergantung pada migration
`2026_10_14_100000_add_purchase_order_reference_to_asset_receipts` setelah persetujuan database.

## Referensi terkait

- [Management Aset](/apps/management-aset/) — gambaran modul dan cara menjalankannya
- [Penempatan dan mutasi](/apps/management-aset/transaction/penempatan/) — proses perpindahan aset
- [Penyusutan: profil, buku, dan matriks](/apps/management-aset/master/depresiasi/) — pembentukan buku aset
- [Standar module](/dev/02-module-standard) — kontrak yang harus dipenuhi setiap app
- [Identity dan access](/dev/09-identity-and-access) — permission, duty, dan scope organisasi
- [Number sequence](/dev/14-number-sequences) — cara nomor diterbitkan
