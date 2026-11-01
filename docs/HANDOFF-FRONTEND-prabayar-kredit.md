# Kontrak API — pembayaran PRABAYAR dan saldo kredit dapur

Backend branch `farhan/prabayar-kredit-dapur`. Dokumen ini mendaftar **perubahan bentuk
respons** yang harus diikuti `dtpl-frontend`, terutama `src/service/order/model.ts` dan
`src/service/tagihan/model.ts`.

> **Swagger `/docs` adalah sumber kebenaran**, bukan dokumen ini. Tapi endpoint webhook
> `POST /api/billing/webhook/sumopod` ber-`@ApiExcludeEndpoint()` jadi tidak muncul di sana.
>
> **Prasyarat pemilik repo backend:** jalankan `pnpm migration:up`. Migrasi
> `Migration20261102090000_prabayar_kredit_dapur` menambah tabel `kitchen_credit_entry`,
> kolom `order_invoice.credit_applied`, kolom `setoran_tengkulak.needs_review`, dua jenis
> notifikasi, **dan membuatkan tagihan prabayar untuk pesanan yang sekarang berstatus
> `diproses`/`dikirim`** (tanpa itu pesanan tersebut macet: `ship()` menolaknya).

---

## 1. Apa yang berubah secara konseptual

Alurnya **dibalik** dari pascabayar jadi prabayar:

| | Sebelum | Sekarang |
|---|---|---|
| Tagihan lahir | saat pesanan `selesai` | saat tengkulak **menerima** pesanan (`menunggu → diproses`) |
| Nilai tagihan | nilai yang **diterima** | nilai yang **dipesan**, beku selamanya |
| Syarat kirim | tidak ada | tagihan harus `lunas` |
| Kekurangan barang | menurunkan tagihan | jadi **saldo kredit dapur** |
| Koreksi sengketa | menurunkan tagihan | jadi **saldo kredit dapur** |
| Setoran tengkulak lahir | saat tagihan lunas | saat pesanan **`selesai`**, sebesar nilai yang diterima |
| Sengketa setelah kode QRIS terbit | **ditolak** | **diizinkan** |

Konsekuensi untuk UI:

- Setelah tengkulak klik **Terima**, dapur langsung punya tagihan yang harus dibayar.
- Tombol **Kirim** milik tengkulak harus **disembunyikan/disabled** selama pembayaran
  belum masuk — kalau dipaksa, backend membalas 400 dengan teks yang bisa ditampilkan apa adanya.
- Kelebihan bayar **tidak di-refund**. Ia muncul sebagai saldo kredit yang otomatis
  memotong tagihan prabayar pesanan berikutnya.

---

## 2. `GET /orders` — ringkasan tagihan kini ada di DAFTAR

Dua field baru pada **setiap item** `GET /orders`, dan juga di `GET /orders/:id`,
`POST /orders`, serta semua respons transisi (`accept` / `reject` / `ship` / `complete`).

### 2a. `invoiceStatus` — untuk SEMUA peran

```ts
invoiceStatus: "ditahan" | "menunggu_pembayaran" | "lunas" | "batal" | null
```

Selalu ada (nullable, bukan optional). `null` berarti pesanan belum diterima tengkulak
sehingga belum punya tagihan — jadi untuk pesanan `menunggu` nilainya selalu `null`.

**Ini satu-satunya info pembayaran yang dikirim ke tengkulak.** Nominalnya tidak, karena
memuat biaya layanan yang tidak boleh dilihat tengkulak. Pakai ini untuk gerbang tombol
Kirim: aktif hanya kalau `invoiceStatus === "lunas"`.

`"ditahan"` hanya mungkin muncul pada tagihan warisan alur pascabayar. Tagihan prabayar
lahir langsung `menunggu_pembayaran` atau langsung `lunas`.

### 2b. `tagihan` — HANYA untuk peran dapur

Key `tagihan` **absent** (tidak ada sama sekali, bukan `null`) untuk peran `tengkulak` —
sama seperti `biayaLayanan` / `tarifBiayaLayanan` / `totalDibayar` yang sudah ada. Di zod
buat `.optional()`, dan di komponen jangan bercabang pada `=== null`.

```ts
tagihan: {
  id: string;
  invoiceNumber: string;            // INV-YYMM-NNN
  status: InvoiceStatus;
  goodsAmount: number;              // nilai barang yang DIPESAN, beku
  feeAmount: number;                // biaya layanan atas goodsAmount, beku
  creditApplied: number;            // saldo kredit yang dipakai memotongnya
  totalAmount: number;              // goodsAmount + feeAmount - creditApplied
  dueAt: string;                    // ISO
  paidAt: string | null;
  paymentUrl: string | null;
  linkExpiresAt: string | null;
} | null
```

`null` kalau pesanan belum punya tagihan.

### 2c. `totalDibayar` berubah makna relatif ke `tagihan.totalAmount`

Keduanya sudah ada/baru dan **sengaja berbeda**:

| Field | Arti |
|---|---|
| `totalDibayar` | yang **seharusnya** ditanggung dapur berdasarkan nilai **akhir** (nilai diterima − koreksi sengketa) + biaya layanan terkini |
| `tagihan.totalAmount` | yang **benar-benar ditagihkan dan dibayar** di muka, beku di nilai pesanan |

Selisihnya = saldo kredit yang dikembalikan. Untuk pesanan yang diterima utuh keduanya sama.
Jangan tampilkan keduanya sebagai "total" tanpa label — yang relevan untuk "sudah bayar
berapa" adalah `tagihan.totalAmount`.

---

## 3. `GET /payments/tagihan` dan `GET /payments/tagihan/:id`

Satu field baru:

```ts
creditApplied: number;   // saldo kredit yang dipakai memotong tagihan ini
```

Invarian yang perlu dipakai UI: `totalAmount === goodsAmount + feeAmount - creditApplied`.

Tagihan yang tertutup penuh kredit (atau bernilai nol) langsung berstatus `lunas` dengan
`paidAmount: 0` dan `methodCode: "KREDIT"` (atau `"NIHIL"` kalau nilainya memang nol) —
tidak ada QRIS untuknya, dan `POST /payments/tagihan/:id/link` akan menolak dengan 409.
Jangan tampilkan tombol "Bayar" untuk tagihan `lunas`.

**`POST /payments/tagihan/:id/link` tidak lagi memblokir sengketa.** Deskripsi lamanya
("setelah kode diterbitkan, sengketa tidak bisa diajukan lagi") sudah dicabut. Kode bisa
diterbitkan ulang berkali-kali dan nominalnya tidak pernah berubah.

---

## 4. `GET /payments/kredit` — ENDPOINT BARU

Saldo dan riwayat kredit dapur. Role: `akuntan_dapur`, `kepala_dapur`, `admin`.

**Query:** `page`, `limit` (maks 100), `type?`, `kitchenId?` (hanya berpengaruh untuk Superadmin).

**Respons** (di dalam envelope `{ status, message, data }` seperti endpoint lain):

```ts
{
  // Jumlah SELURUH entri dapur itu, bukan halaman ini dan tidak terpengaruh filter type.
  // null untuk Superadmin yang tidak mengisi kitchenId: saldo lintas dapur tidak berarti.
  saldo: number | null;
  items: Array<{
    id: string;
    amount: number;          // BERTANDA: positif masuk, negatif terpakai
    type: "penerimaan_kurang" | "koreksi_sengketa" | "potong_tagihan";
    note: string | null;
    kitchenId: string;
    kitchenName: string;
    orderId: string | null;
    orderNumber: string | null;
    invoiceId: string | null;
    invoiceNumber: string | null;
    createdAt: string;       // ISO
  }>;
  meta: { total: number; page: number; limit: number; totalPages: number };
}
```

Catatan untuk UI: `type` menerangkan **sebab**, tanda `amount` menerangkan **arah**. Jadi
`potong_tagihan` bisa bernilai negatif (kredit dipakai memotong tagihan) **maupun** positif
(potongan dikembalikan karena tagihannya dibatalkan Superadmin). Jangan menurunkan arah
dari `type`; pakai tanda `amount`.

---

## 5. Pesan error yang ditampilkan apa adanya

Semua teks di bawah sudah bahasa Indonesia dan ditulis untuk dibaca pengguna akhir.

| Aksi | Status | Teks |
|---|---|---|
| `PATCH /orders/:id/ship` sebelum lunas | 400 | `Dapur belum melunasi pembayaran, pesanan belum bisa dikirim.` |
| `POST /orders`, `POST /permintaan`, pilih penawaran — ada tunggakan | 409 | `Dapur Anda punya N tagihan jatuh tempo senilai Rp X. Lunasi dulu sebelum membuat pesanan atau permintaan baru.` |
| `PATCH /orders/:id/complete` pada pesanan tanpa tagihan | 400 | `Pesanan ini tidak punya tagihan prabayar, jadi penerimaannya tidak bisa dikonfirmasi. Hubungi Superadmin.` |
| `POST /payments/tagihan/:id/link` pada tagihan lunas | 409 | `Tagihan ini sudah dibayar.` |
| `POST /payments/tagihan/:id/link` pada tagihan bernilai 0 | 409 | `Tagihan ini bernilai 0, tidak perlu dibayar.` |

---

## 6. Dua jenis notifikasi baru

`GET /notifications` kini bisa mengembalikan dua `type` baru. Kalau schema zod memakai
enum tertutup, ia akan melempar sampai ditambahkan:

| `type` | Penerima | Isi |
|---|---|---|
| `tagihan_prabayar` | dapur (Kepala + Akuntan) | tagihan lahir, nominal, potongan kredit kalau ada, jatuh tempo |
| `pembayaran_diterima` | **tengkulak** | dapur sudah melunasi, barang sudah bisa dikirim — **tanpa nominal apa pun** |

`pembayaran_diterima` adalah notifikasi pertama yang pernah dikirim ke tengkulak soal
pembayaran. Ia sengaja tidak memuat angka: biaya layanan dan total yang dibayar dapur bukan
informasi tengkulak.

---

## 7. Perilaku yang bergeser (penting untuk QA, bukan untuk kode)

1. **Periode pengakuan pendapatan biaya layanan bergeser.** `Order.feeChargedAt` kini
   dicap saat pesanan **diterima tengkulak**, bukan saat **selesai**. Laporan
   `GET /biaya-layanan/pendapatan` mengelompokkan berdasarkan kolom itu, jadi pesanan yang
   diterima akhir bulan dan selesai awal bulan berikutnya kini tercatat di bulan
   penerimaan. Perhitungan ulang setelah penerimaan/sengketa **tidak** menggeser cap waktunya.

   Menyusul itu, **filter `status = 'selesai'` dicabut** dari `perDapur` dan `perPeriode`
   di `pendapatan.service.ts`. Dulu filter itu tidak berakibat apa-apa karena tagihan lahir
   di `complete()`, sehingga "sudah selesai" dan "biayanya sudah dibebankan" adalah hal
   yang sama. Sejak prabayar keduanya berpisah, dan membiarkannya merusak laporan dua arah:
   pesanan yang diterima akhir Oktober lalu selesai awal November akan **muncul belakangan
   di laporan Oktober yang sudah ditutup**, dan pesanan yang sudah dibayar tapi mandek di
   `dikirim` **tidak akan pernah terhitung** meski dapurnya sudah ditagih. Sekarang
   predikatnya `fee_charged_at` dalam rentang — yang persis berarti "sudah ditagihkan".

   Dampak ke UI laporan: `orderCount` dan `nilaiBarang` per periode kini mencakup pesanan
   yang **belum** selesai. Kalau ada label yang menyebut "pesanan selesai", ganti jadi
   "pesanan ditagihkan".
2. **Setoran tengkulak lahir lebih lambat.** Dulu saat tagihan lunas, sekarang saat pesanan
   `selesai`. Antara dua titik itu, `GET /payments/setoran` tidak menampilkan apa pun untuk
   pesanan yang sudah dibayar tapi belum dikonfirmasi penerimaannya. Itu disengaja — dana
   ditahan platform sampai barang diterima.
3. **Pembatasan pengajuan sengketa hilang.** Sengketa boleh diajukan untuk pesanan
   `dikirim` dan `selesai` tanpa memandang kode QRIS sudah terbit atau belum.
4. **Setoran bisa ditandai `needsReview: true`.** Terjadi kalau koreksi sengketa menurunkan
   nilai barang **setelah** dananya ditransfer ke tengkulak. Nominalnya tidak diturunkan
   (uangnya memang sudah keluar); `note` menjelaskan berapa kelebihannya. Superadmin
   menagihnya di luar sistem. Field baru di `GET /payments/setoran`: `needsReview: boolean`.
5. **Tidak ada auto-batal untuk prabayar yang lewat jatuh tempo.** Pesanan tetap di
   `diproses` selamanya; yang terjadi hanya notifikasi `tagihan_jatuh_tempo` dan blokir
   pengadaan baru. Dicatat sebagai follow-up, tidak dikerjakan di iterasi ini.
