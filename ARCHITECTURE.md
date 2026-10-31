# Arsitektur PanenHub Backend

Gambaran besar sistem: siapa aktornya, bagaimana pesanan bergerak, bagaimana uang dihitung, dan pola apa yang berulang di seluruh kode. Untuk perintah dan jebakan praktis, lihat `CLAUDE.md`.

Monolit NestJS 11 + MikroORM 7 + MySQL. Satu proses, satu database, tanpa queue dan tanpa scheduler. Modul flat di `src/<nama>/`, alias impor `@App/*` → `src/*`.

---

## 1. Aktor dan model data inti

PanenHub menjembatani **dapur** (dapur umum / program MBG) yang butuh bahan pangan dengan **tengkulak** yang menyediakannya.

```
                    Superadmin (UserRole.ADMIN)
                 kelola master data, aturan biaya,
                  putusan sengketa, laporan platform
                              │
        ┌─────────────────────┴─────────────────────┐
        │                                           │
  ╔═════╧═════╗                              ╔══════╧══════╗
  ║  Kitchen  ║◄──── tengkulak_kitchens ────►║  Tengkulak  ║
  ║  (dapur)  ║         (m:n, perlu              (penyedia) ║
  ╚═══════════╝       persetujuan tengkulak)   ╚═════════════╝
   kepalaDapur 1:1 User                         user 1:1 User (nullable)
   akuntanDapur m:n User                        Product 1:n
   (pivot kitchen_akuntan)
```

**Empat peran** (`src/enum/role.enum.ts`), disimpan sebagai entity `Role` m:n ke `User`:

| Peran | Lingkup |
|---|---|
| `ADMIN` | **Ini Superadmin.** Master data, aturan biaya layanan, putusan sengketa eskalasi, laporan pendapatan. Tidak punya akses pesanan. |
| `TENGKULAK` | Produk & stok miliknya, pesanan masuk untuknya, menawar permintaan terbuka |
| `AKUNTAN_DAPUR` | Membuat pesanan, konfirmasi penerimaan, membuat permintaan tender |
| `KEPALA_DAPUR` | Melihat pesanan & laporan dapurnya (tidak membuat pesanan) |

`Tengkulak` bisa ada **tanpa akun login** (`user` nullable) — profil dibuat Superadmin, akunnya menyusul. Karena itu `tengkulakUserIds()` di `NotificationsService` bisa mengembalikan array kosong, dan kode yang menargetkan tengkulak harus tahan terhadap itu.

Relasi dapur–tengkulak **tidak sepihak**: dapur mengajukan `TengkulakLinkRequest`, tengkulak menyetujui, baru pivot `tengkulak_kitchens` terisi. Pivot itulah satu-satunya sumber kebenaran untuk "tengkulak ini melayani dapur mana".

Seorang `User` bisa jadi `kepalaDapur` dari satu `Kitchen` (1:1) **atau** salah satu `akuntanDapur` dari beberapa (m:n). `requireCallerKitchen()` memeriksa kedua jalur itu, dalam urutan itu.

---

## 2. Dua jalur pengadaan

Dapur bisa mendapatkan bahan lewat dua jalur yang menghasilkan entity `Order` yang sama tapi berperilaku berbeda:

### Jalur A — katalog (langsung)

```
Tengkulak pasang Product (price, stock, catalogStock, isVisible)
        │
        ▼
Dapur buka GET /catalog, pilih produk, POST /orders
        │
        ▼  createInTransaction():
        │   lock baris Product (PESSIMISTIC_WRITE)
        │   cek availableStock → kurangi stock & catalogStock
        │   snapshot harga & tarif biaya ke Order
        │   catat StockMovement, kirim notifikasi
        ▼
     Order (permintaan = null)
```

Stok **dipotong saat pesanan dibuat**, dan dikembalikan kalau tengkulak menolak. `catalogStock` memisahkan "stok yang ditawarkan di katalog" dari "stok total" — tengkulak boleh menyimpan sebagian. `availableStock()` (`src/products/available-stock.util.ts`) menghitung yang benar-benar bisa dipesan. Dua check constraint di level DB mencegah stok negatif dan `catalogStock > stock`.

### Jalur B — open tender (permintaan → penawaran)

```
Dapur buat Permintaan (itemName bebas, quantity, minQuality,
         neededDate, offerDeadline) — status TERBUKA
        │
        ▼
Semua tengkulak boleh pasang Penawaran (product, quantity, unitPrice,
         estimatedDeliveryDate) — status DIAJUKAN
        │
        ▼
Dapur bandingkan di GET /permintaan/:id/offers, pilih satu
        │
        ▼  PenawaranService.select():
        │   penawaran terpilih → DIPILIH, sisanya → DITOLAK
        │   Permintaan → TERPENUHI, closedAt terisi
        ▼
     Order (permintaan terisi) — stok TIDAK dipotong
```

Pesanan dari tender **tidak memotong stok**, karena barangnya disiapkan khusus. Konsekuensinya `reject()` juga tidak mengembalikan stok untuk pesanan ini — dicek lewat `if (order.permintaan) return`.

`PermintaanStatus` punya `TERBUKA, TERPENUHI, DIBATALKAN, KEDALUWARSA`. **Kedaluwarsa tidak dijalankan scheduler** — `expireOverduePermintaan()` (`src/permintaan/tender.util.ts`) adalah *lazy sweep* yang dipanggil di awal setiap handler permintaan/penawaran, jadi statusnya selalu terkini tanpa cron.

---

## 3. Siklus hidup pesanan

`OrderStatus` (`src/enum/order-status.enum.ts`) hanya punya **lima** nilai:

```
                   ┌──────────────► ditolak  (tengkulak, + alasan, stok kembali)
                   │
  menunggu ────────┴──► diproses ──► dikirim ──► selesai
  (dibuat dapur)      (tengkulak    (tengkulak)  (dapur konfirmasi
                       terima)                    penerimaan)
```

**Tidak ada `dibatalkan` dan tidak ada `kedaluwarsa`.** Keduanya milik `PermintaanStatus`, bukan pesanan. Terminal state pesanan hanya `selesai` dan `ditolak`.

### `transition()` adalah satu-satunya pintu

Semua perubahan status lewat satu helper privat di `OrdersService`. Jangan pernah menulis `order.status = ...` di tempat lain.

```
transition(caller, orderId, { by, from, to, apply?, logNote? })
  │
  ├─ em.transactional
  ├─ findOne(Order, PESSIMISTIC_WRITE)      ← dua aksi bersamaan tidak sama-sama lolos
  ├─ assertActor(caller, order, by)          ← 'dapur' | 'tengkulak'
  ├─ cek order.status === from               ← pesan pakai STATUS_LABEL
  ├─ order.status = to
  ├─ await apply?.(order, em)                ← tempat efek samping spesifik aksi
  ├─ logStatus(...)                          ← baris order_status_log (tidak flush)
  └─ notifyOrderStatus(...)                  ← notifikasi (tidak flush)
```

Hook `apply` adalah titik sambung yang benar untuk logika per-transisi: `reject()` memakainya untuk mengembalikan stok, `complete()` untuk menulis data penerimaan, menghitung biaya layanan, dan menerbitkan tagihan. Semuanya sudah berada di dalam transaksi dengan lock baris, jadi **jangan lakukan I/O jaringan di dalam `apply`** — itu menahan lock selama berdetik-detik, dan kalau commit gagal setelah panggilan eksternal berhasil, sistem jadi tidak konsisten.

`transition()` **tidak punya retry loop** (berbeda dari `create()` yang mencoba ulang 3x untuk bentrok nomor pesanan). Apa pun di dalam `apply` yang bisa melanggar unique constraint akan muncul sebagai 500 dan menghilangkan transisi itu.

### Konfirmasi penerimaan

`complete()` adalah transisi paling padat. Dapur mengirim `receivedQuantity` (boleh 0), `condition` (`sesuai` / `tidak_sesuai`), dan `note` (wajib kalau tidak sesuai). Validasinya: jumlah diterima tidak boleh melebihi jumlah pesanan, dan beda jumlah tidak boleh ditandai `sesuai`.

---

## 4. Model uang

Ini bagian yang paling mudah salah dipahami, karena definisinya berubah di sepanjang siklus hidup pesanan.

### Nilai barang

```
Saat dibuat:   totalPrice = unitPrice × quantity          ← nilai yang DIPESAN
                unitPrice dibekukan dari Product.price

Saat selesai:  totalPrice ditulis ulang
                         = unitPrice × receivedQuantity   ← nilai yang DITERIMA

Nilai akhir  = max(0, totalPrice − correctionAmount)
```

Penulisan ulang `totalPrice` saat selesai adalah keputusan sadar: ia membuat **semua** pembaca nilai (laporan, dashboard, ringkasan pesanan, batas koreksi sengketa, dasar biaya layanan) ikut benar tanpa rumus kedua. Nilai yang dipesan tetap bisa diturunkan dari `quantity × unitPrice` dan diekspos sebagai `orderedPrice`.

Satu definisi, satu tempat: **`src/orders/order-fee.util.ts`** (`nilaiPesanan`, `nilaiAkhirPesanan`, `terapkanPenerimaan`). Fungsi murni, tanpa impor MikroORM, jadi teruji penuh.

### Kekurangan barang diselesaikan lewat sengketa, bukan otomatis

Ini yang menjebak. `receivedQuantity` **tidak** otomatis mengurangi apa yang terutang sebelum Fase 1 — mekanisme resmi pengurangan nilai adalah **koreksi sengketa**:

```
Dapur buka OrderDispute (reason: jumlah_kurang | kualitas_buruk | barang_salah | lainnya)
   status TERBUKA → DITANGGAPI (lewat OrderDisputeEntry: pesan/usulan)
   │
   ├─ kedua pihak sepakat (approveProposal) ──┐
   └─ eskalasi → putusan Superadmin (decide) ─┤
                                              ▼
                              resolve(): order.correctionAmount += amount
                                         dispute → SELESAI
```

`remainingValue()` membatasi koreksi pada nilai yang masih tersisa, sehingga akumulasi koreksi bisa menihilkan pesanan tapi tidak membuatnya negatif. Sengketa **tidak pernah** mengubah status pesanan atau `receivedQuantity` — hanya `correctionAmount`.

Karena sengketa boleh dibuka pada pesanan berstatus `dikirim` **maupun** `selesai`, koreksi bisa diambil terhadap nilai yang dipesan lalu barangnya diterima kurang. `terapkanPenerimaan()` memangkas koreksi lama ke nilai yang benar-benar diterima, supaya kekurangan tidak terpotong dua kali — dan pemangkasannya dicatat di riwayat status.

### Biaya layanan platform

Pendapatan PanenHub: biaya **di atas** nilai barang, dibebankan ke dapur, tidak terlihat tengkulak.

```
BiayaLayananRule (dikelola Superadmin)
  scope: semua_dapur | dapur_tertentu    ← khusus mengalahkan umum
  calculationType: persentase | tetap
  value, minimumFee, isActive
        │
        │  resolveBiayaLayanan(em, kitchenId) — dipanggil TEPAT SEKALI,
        │  saat pesanan dibuat
        ▼
Order.feeRule / feeType / feeValue / feeMinimum   ← SNAPSHOT, dibekukan
        │
        │  saat pesanan selesai: hitungBiayaLayanan(nilaiAkhir, snapshot)
        ▼
Order.feeAmount, feeChargedAt
```

Dua invarian yang menjaga kebenaran historis:

1. **Tarif tidak pernah dicari ulang.** Perhitungan saat pesanan selesai dan perhitungan ulang setelah sengketa keduanya memakai kolom snapshot di baris pesanan. Mengubah aturan tidak mengubah pesanan yang sudah ada.
2. **Aturan yang sudah dipakai pesanan tidak bisa dihapus**, hanya dinonaktifkan — supaya pesanan lama tetap punya jejak tarifnya. Respons daftar aturan membawa `orderCount` agar UI bisa menonaktifkan tombol hapus.

Biaya dibulatkan ke **rupiah bulat** (QRIS tidak menerima sen), diberi batas bawah `minimumFee`, dan di-cap pada nilai barangnya sendiri. Batas bawah itu ada karena gateway memungut 0,7% + Rp 300 yang diserap platform: tanpa minimum, pesanan di bawah ~Rp 16.830 bermargin negatif.

Katalog dapur menampilkan **harga bruto** (sudah termasuk biaya) lewat `hargaKatalogDenganBiaya()`, sementara `/products` untuk tengkulak tetap menampilkan harga jual aslinya — keduanya memakai `ProductsService.serialize()` yang sama dengan parameter `view`. Harga bruto per satuan **tidak boleh** dipakai menghitung total: ia sudah dibulatkan per satuan, sedangkan biaya sebenarnya dihitung sekali dari total. Karena itu respons katalog juga membawa `basePrice` dan `tarifBiayaLayanan`.

### Apa yang belum ada

Tidak ada keranjang, tidak ada baris item pesanan (satu pesanan = satu produk), tidak ada ongkos kirim. "Nilai barang di luar ongkos kirim" di spesifikasi karena itu sama dengan seluruh nilai pesanan. Pembayaran, tagihan, dan setoran ke tengkulak sedang dikerjakan — lihat `docs/superpowers/plans/`.

---

## 5. Peta modul

| Modul | Tanggung jawab |
|---|---|
| `auth` | Login, refresh token (rotate + revocable lewat `refreshTokenHash` + `tokenVersion`), lupa/reset password, aktivasi akun. Strategi JWT membaca ulang peran dari DB setiap request dan memverifikasi `status === AKTIF`. |
| `users`, `roles` | Akun dan peran. `User.status`: `menunggu_aktivasi | aktif | nonaktif`. |
| `kitchen`, `tengkulak` | Profil dapur & tengkulak, penugasan kepala/akuntan dapur, alur `TengkulakLinkRequest`. |
| `master-satuan`, `master-kategori`, `master-sub-kategori` | Master data Superadmin. **`master-satuan` adalah template CRUD kanonik repo ini.** |
| `products` | Produk tengkulak, stok, `StockMovement` (ledger append-only), peringatan stok menipis. Dua controller: `/products` (tengkulak) dan `/catalog` (dapur). |
| `orders` | Entity `Order`, state machine, `order_status_log`, nomor `PO-YYMM-NNN`, util nilai & biaya. |
| `permintaan` | Open tender: `Permintaan` + `Penawaran`, nomor `PR-YYMM-NNN`, lazy sweep kedaluwarsa. |
| `disputes` | Sengketa pesanan: percakapan, usulan, eskalasi, putusan Superadmin, koreksi nilai. |
| `biaya-layanan` | Aturan biaya layanan (CRUD Superadmin) + laporan pendapatan platform. |
| `notifications` | Notifikasi in-app. Entity hanya punya slot relasi `order` dan `product`. |
| `reports`, `dashboard` | Laporan per peran. **Superadmin tidak punya akses keduanya** — laporan platform ada di `biaya-layanan`. |
| `files`, `storage` | Upload ke S3-compatible (RustFS) + URL bertanda tangan. Foto produk m:n `fixedOrder` lewat pivot `product_photos`. |
| `email` | Nodemailer + template HTML untuk aktivasi dan reset password. |
| `common` | `BaseEntity`, guard, decorator, filter, interceptor, middleware, util bersama. **Dikecualikan dari penemuan entity.** |
| `config`, `database`, `logger` | Konfigurasi env (Joi), MikroORM + migration + seeder, Winston. |

### Arah ketergantungan

Modul **tidak** saling mengimpor untuk berbagi logika domain. Pola yang dipakai adalah **util yang menerima `em`**, sehingga tidak ada siklus modul:

```
requireCallerKitchen(em, userId)          getOrCreateTengkulakProfile(em, user)
recordStockMovement(em, product, ...)     expireOverduePermintaan(em)
resolveBiayaLayanan(em, kitchenId)        availableStock(product)
```

Satu-satunya modul yang diekspor dan di-inject lintas modul adalah `NotificationsModule`, `StorageModule`, `EmailModule`, `UsersModule`, dan `FilesModule`.

---

## 6. Pola lintas potong

**Pembatasan data per peran** terjadi di service, bukan di guard. Guard hanya menjawab "peran ini boleh memanggil endpoint ini"; service yang menentukan "baris mana yang boleh dilihat". Cabang kanoniknya ada di `src/reports/reports.service.ts`: peran dapur → `requireCallerKitchen` → filter `kitchen`; selain itu → profil tengkulak → filter `tengkulak`.

**Snapshot nilai historis.** Berulang di banyak tempat dan selalu dengan alasan yang sama: data lampau tidak boleh berubah saat referensinya diubah. `Order.unitPrice` dibekukan dari `Product.price`; `Order.feeType/feeValue/feeMinimum` dari aturan biaya; `Notification.title/message` dirender dan disimpan saat dibuat; `StockMovement.stockAfter` menyimpan saldo setelah perubahan.

**Transaksi membungkus efek samping.** Notifikasi dan baris log dibuat di dalam transaksi yang sama dengan perubahan yang memicunya, lewat metode yang menerima `em` dan **tidak flush**. Kalau perubahannya batal, notifikasinya ikut batal.

**Pessimistic locking pada baris yang diperebutkan.** Produk saat pembuatan pesanan, pesanan saat transisi status, sengketa + pesanan saat mutasi sengketa. Urutan penguncian harus konsisten di seluruh kode untuk menghindari deadlock — urutan yang berlaku: **sengketa → pesanan → tagihan**.

**Nomor berurutan per bulan** (`PO-YYMM-NNN` untuk pesanan, `PR-YYMM-NNN` untuk permintaan) dihitung dengan membaca nomor terakhir, jadi bisa bentrok. Pemanggilnya membungkus dalam retry 3x pada `UniqueConstraintViolationException`. Jangan pakai pola ini di jalur yang tidak punya retry.

---

## 7. Sudut yang masih kasar

Hal-hal ini sudah ada sebelum pekerjaan sekarang. Ketahui supaya tidak salah menduga sebagai regresi.

- **Setup jest rusak untuk apa pun yang menyentuh MikroORM.** 17 dari 25 suite gagal parse karena MikroORM 7 ESM murni vs jest CommonJS. Hanya spec fungsi murni yang jalan. Memperbaikinya butuh migrasi jest ke mode ESM — pekerjaan terpisah.
- **Beberapa spec hasil scaffold tidak menyediakan dependensi constructor** (`kitchen`, `master-*`, `email`, `storage`), jadi gagal di `.compile()`. Dua di antaranya menghasilkan tes gagal, sisanya gagal di tingkat suite.
- **`pnpm lint` adalah `eslint --fix`** dan akan memformat ulang ~40 berkas tak berkaitan. Repo punya ~1000 pelanggaran lama.
- `src/common/current-user.decorator.ts` adalah duplikat tak terpakai dari versi di `decorators/`.
- `@ApiTags` diimpor tapi tidak pernah dipakai di controller `master-*`.
- Dua migration memakai timestamp yang sama (`20261027090000`). Ditoleransi, tapi jangan diulang.
- Pembulatan `totalPrice` tidak konsisten antara dua jalur pembuatan pesanan: jalur katalog tidak membulatkan, jalur tender membulatkan ke 2 desimal.
- `.env` dan `.env.production` berisi kunci `RUSTFS_*` dan `CORS_ORIGIN` yang **tidak** ada di skema Joi `env.validation.ts`. Berfungsi karena `ConfigModule` mengizinkan kunci tak dikenal, tapi niat berkasnya jelas mendaftarkan semuanya.
