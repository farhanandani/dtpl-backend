# Prompt serah-terima untuk agent frontend

Backend branch `farhan/biaya-layanan-tagihan` menambah biaya layanan platform dan tagihan QRIS. Dokumen ini adalah prompt siap-pakai untuk agent yang bekerja di `dtpl-frontend`.

> **Status:** review akhir seluruh branch backend sudah selesai. Ia menemukan 2 Critical + 4 Important yang semuanya sudah diperbaiki (commit `13f8373`), dan **tidak ada** yang mengubah bentuk respons — jadi kontrak API di bawah masih berlaku. Tetap verifikasi ke Swagger `/docs` sebelum mulai; itu sumber kebenaran, bukan dokumen ini.
>
> **Prasyarat pemilik repo backend sebelum frontend bisa diuji end to end:**
> 1. Jalankan empat migration berurutan: `pnpm migration:up` di `../dtpl-backend`.
> 2. Isi env: `PAYMENT_BASE_URL`, `PAYMENT_API_KEY`, dan **tepat satu** dari `PAYMENT_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_TOKEN` — tanpa keduanya setiap webhook dibalas 401. Plus `PAYMENT_SUCCESS_URL` dan `PAYMENT_CANCEL_URL`.
> 3. Daftarkan `POST <base-url>/api/billing/webhook/sumopod` di dashboard Sumopod (tab Settings). Endpoint itu `@ApiExcludeEndpoint()`, jadi tidak muncul di Swagger. Catatan: ini satu-satunya route di backend yang berprefiks `/api` — semua endpoint lain ada di root.

---

## Prompt (salin dari sini ke bawah)

Kamu mengimplementasikan dukungan frontend untuk fitur **Biaya Layanan Platform dan Tagihan QRIS** yang baru selesai di backend PanenHub.

Work from: `/Users/farhan/farhan/Kuliah/semester-2/dtpl/dtpl-frontend`
Backend: `../dtpl-backend` (branch `farhan/biaya-layanan-tagihan`) — boleh kamu baca untuk memastikan bentuk respons.

### Baca dulu

1. `../dtpl-backend/ARCHITECTURE.md` bagian 4 (Model uang) — konteks kenapa ada biaya layanan, kenapa nilai pesanan berubah makna saat pesanan selesai, dan kenapa harga katalog sekarang bruto.
2. Swagger backend di `http://localhost:3000/docs` setelah backend jalan — **ini sumber kebenaran untuk bentuk respons**, bukan dokumen ini.
3. Pola repo frontend sendiri: satu domain = `src/service/<domain>/{index.ts,model.ts}` + `src/react-query/use<Domain>.ts` + `src/pages/<domain>/`. Tiru `src/service/order/` dan `src/react-query/useOrder.ts`.

### ⚠️ Hal paling penting: zod akan melempar

Setiap service memanggil `schema.parse(response.data.data)`. Backend sudah **mengubah bentuk respons endpoint yang sudah ada**, jadi kalau schema di `model.ts` tidak diperbarui, halaman yang tadinya jalan akan error saat runtime — bukan gagal diam-diam. Perbarui schema sebelum menyentuh komponen.

---

## BAGIAN 1 — Perubahan merusak pada endpoint yang sudah ada

### 1a. `GET /catalog` dan `GET /catalog/:productId`

**`price` sekarang HARGA BRUTO** (sudah termasuk biaya layanan), bukan harga jual tengkulak lagi. Dua field baru:

| Field | Tipe | Arti |
|---|---|---|
| `price` | number | **Berubah makna.** Harga per satuan yang sudah termasuk biaya layanan. Ini yang ditampilkan ke dapur. |
| `basePrice` | number | Harga jual tengkulak yang sebenarnya. **Tidak ditampilkan**, hanya untuk hitungan. |
| `tarifBiayaLayanan` | `{ type: "persentase" \| "tetap"; value: number; minimum: number } \| null` | Tarif yang berlaku untuk dapur ini. |

Dua field baru itu **hanya ada di `/catalog`**, tidak ada di `/products` (tampilan tengkulak tetap harga asli). Jadi kalau schema produk dipakai bersama, pisahkan atau buat field-nya opsional.

**🔴 Perbaikan wajib di `src/pages/catalog/CatalogPage.tsx:299`.** Baris itu menghitung `quantity * selectedProduct.price`. Dengan `price` yang sudah bruto, hasilnya **salah** karena harga bruto dibulatkan per satuan sementara biaya sebenarnya dihitung sekali dari total. Contoh nyata: harga dasar Rp 17.500, pesan 20 → perhitungan lama memberi Rp 358.760, padahal tagihannya Rp 358.750. Selisih muncul di setiap pesanan berharga non-bulat.

Ganti dengan:

```ts
const nilaiBarang = quantity * selectedProduct.basePrice;
const tarif = selectedProduct.tarifBiayaLayanan;
const biaya = !tarif
  ? 0
  : Math.max(
      tarif.type === "persentase"
        ? Math.round((nilaiBarang * tarif.value) / 100)
        : Math.round(tarif.value),
      Math.round(tarif.minimum),
    );
const total = nilaiBarang + biaya;
```

Kartu katalog (`:57`) dan baris Harga di detail (`:226`) **tidak perlu diubah** — keduanya sudah membaca `price` yang kini bruto.

### 1b. Respons pesanan — untuk peran dapur saja

Field berikut muncul di `GET /orders`, `GET /orders/:id`, `POST /orders`, dan respons transisi status, **tapi hanya untuk `akuntan_dapur` dan `kepala_dapur`**. Untuk `tengkulak` key-nya **tidak ada sama sekali** (absent, bukan `null`) — jadi di zod buat `.optional()`, dan di komponen jangan bercabang pada `=== null`.

| Field | Tipe | Catatan |
|---|---|---|
| `orderedPrice` | number | **Baru.** Nilai seperti saat dipesan (`quantity × unitPrice`). |
| `totalPrice` | number | **Berubah makna.** Begitu pesanan `selesai`, nilainya ditulis ulang jadi `unitPrice × receivedQuantity`. Sebelum selesai masih nilai yang dipesan. |
| `finalPrice` | number | `max(0, totalPrice − correctionAmount)`. |
| `biayaLayanan` | number | Baru terisi setelah pesanan selesai; sebelum itu 0. |
| `tarifBiayaLayanan` | `{ type, value, minimum } \| null` | Tarif yang dibekukan pada pesanan ini. |
| `totalDibayar` | number | `finalPrice + biayaLayanan`. |

Konsekuensi untuk UI: kalau ada tempat yang menampilkan "nilai pesanan" dan mengandalkan `totalPrice`, untuk pesanan yang sudah selesai angka itu sekarang nilai yang **diterima**, bukan yang dipesan. Kalau perlu menampilkan keduanya, pakai `orderedPrice` vs `finalPrice`.

### 1c. `GET /orders/:orderId` — field `tagihan`

Hanya untuk peran dapur:

```ts
tagihan: {
  id: string;
  invoiceNumber: string;          // "INV-2610-001"
  status: "ditahan" | "menunggu_pembayaran" | "lunas" | "batal";
  totalAmount: number;
  dueAt: string;                 // ISO datetime
  paymentUrl: string | null;
  linkExpiresAt: string | null;
} | null
```

Notifikasi tagihan menaut ke halaman detail pesanan, jadi halaman ini harus menampilkan ringkasan tagihan dan tombol bayar — kalau tidak, notifikasinya menuntun ke halaman yang tidak menyebut tagihan.

### 1d. `GET /permintaan/:id/offers` (perbandingan penawaran dapur)

Tambahan di level atas: `tarifBiayaLayanan: { type, value, minimum } | null`.
Tambahan di setiap item (hanya kalau tarif ada): `biayaLayanan: number`, `totalDibayar: number`.

Ini "keranjang"-nya jalur tender — dapur harus tahu total yang akan dibayar sebelum memilih penawaran.

### 1e. Error 409 baru di tiga aksi

`POST /orders`, `POST /permintaan`, dan pemilihan penawaran sekarang bisa gagal dengan **409** dan pesan seperti:

> `Dapur Anda punya 2 tagihan jatuh tempo senilai Rp 1.050.000. Lunasi dulu sebelum membuat pesanan atau permintaan baru.`

Butuh penanganan UI: banner di halaman katalog dan form permintaan kalau dapur punya tagihan jatuh tempo, dengan tautan ke halaman tagihan. Pesan dari backend sudah siap ditampilkan apa adanya.

### 1f. Laporan

`GET /reports` — `totalQuantity` dan `products[].quantity` sekarang menjumlahkan **jumlah yang diterima**, bukan jumlah yang dipesan, supaya sejalan dengan nilainya. Bentuk responsnya tidak berubah; hanya artinya.

---

## BAGIAN 2 — Endpoint baru

### 2a. Superadmin: halaman "Biaya layanan"

| Method & path | Keterangan |
|---|---|
| `GET /biaya-layanan?page&limit&scope&kitchenId&isActive` | Paginated |
| `POST /biaya-layanan` | |
| `GET /biaya-layanan/:ruleId` | |
| `PATCH /biaya-layanan/:ruleId` | |
| `PATCH /biaya-layanan/:ruleId/status` | body `{ isActive: boolean }` |
| `DELETE /biaya-layanan/:ruleId` | 409 kalau sudah dipakai pesanan |

Bentuk item:

```ts
{
  id: string; createdAt: string; updatedAt: string;
  name: string;
  scope: "semua_dapur" | "dapur_tertentu";
  kitchen: { id: string; name: string } | null;
  calculationType: "persentase" | "tetap";
  value: number;
  minimumFee: number;
  isActive: boolean;
  description: string | null;
  orderCount: number;
}
```

Catatan UI:
- Field `kitchenId` di form hanya muncul saat `scope === "dapur_tertentu"`; backend menolak kombinasi lain dengan 400.
- Suffix input `value`: `%` untuk persentase, `Rp` untuk tetap. Persentase dibatasi 0 < v ≤ 100.
- `minimumFee` adalah batas bawah biaya **per transaksi** dalam rupiah (bawaan Rp 500). Jelaskan di helper text: ini melindungi margin pada pesanan kecil, karena gateway memungut 0,7% + Rp 300.
- **`orderCount > 0` ⇒ sembunyikan atau matikan tombol Hapus** dan arahkan ke "Nonaktifkan". Backend akan menolak dengan 409 kalau tetap dicoba, tapi jangan biarkan pengguna menemukannya lewat error.

### 2b. Superadmin: ringkasan pendapatan

`GET /biaya-layanan/pendapatan?startDate&endDate&kitchenId`

```ts
{
  period: { startDate: string; endDate: string; days: number; granularity: "day" | "month" };
  // Yang DITAGIHKAN, dari pesanan yang selesai di periode ini.
  total: { orderCount: number; nilaiBarang: number; biayaLayanan: number };
  // Yang TEREALISASI, hanya dari tagihan yang benar-benar lunas.
  realisasi: {
    invoiceCount: number;
    biayaLayanan: number;
    biayaGateway: number;        // dipungut Sumopod, QRIS 0,7% + Rp 300
    diterimaDariGateway: number;
    marginPlatform: number;      // biayaLayanan - biayaGateway
  };
  setoranTengkulak: { terutang: number; sudahDitransfer: number };
  perDapur: { kitchenId: string; kitchenName: string; orderCount: number; nilaiBarang: number; biayaLayanan: number }[];
  perPeriode: { date: string; orderCount: number; nilaiBarang: number; biayaLayanan: number }[];
}
```

**Jangan tampilkan `total.biayaLayanan` sebagai "pendapatan platform"** — itu yang ditagihkan, bukan yang diterima. Pendapatan sebenarnya adalah `realisasi.marginPlatform`. Dua blok itu memang dua himpunan berbeda (pesanan selesai vs tagihan terbayar), jadi tampilkan terpisah dengan label yang jelas, bukan dijumlahkan.

### 2c. Dapur: tarif yang berlaku

`GET /biaya-layanan/berlaku` → `{ kitchenId, ruleId, calculationType, value, minimumFee }`, semuanya kecuali `kitchenId` bisa `null` kalau tidak ada aturan aktif.

Opsional: `/catalog` sudah membawa `tarifBiayaLayanan` per produk, jadi endpoint ini hanya perlu kalau kamu butuh tarif di luar konteks katalog.

### 2d. Tagihan

| Method & path | Peran |
|---|---|
| `GET /payments/tagihan?page&limit&status&kitchenId` | Dapur (hanya dapurnya) & Superadmin (semua) |
| `GET /payments/tagihan/:invoiceId` | sama |
| `POST /payments/tagihan/:invoiceId/link` | `akuntan_dapur` — terbitkan/perbarui kode QRIS |
| `PATCH /payments/tagihan/:invoiceId/batal` | Superadmin, body `{ reason? }` |

Bentuk item (field utama; lihat Swagger untuk lengkapnya):

```ts
{
  id, invoiceNumber, status, orderId, orderNumber, kitchenId, kitchenName,
  goodsAmount, feeAmount, totalAmount,
  dueAt, paidAt, paidAmount,
  gatewayFee, netAmount, settledAt,
  needsReview,                   // true kalau nominal dibayar beda dari tagihan
  paymentUrl, paymentCode, paymentCodeType, paymentChannelUsed,
  linkExpiresAt, linkAttempt, methodCode, cancelReason,
  createdAt, updatedAt
}
```

Alur UI untuk dapur:
1. Status `ditahan` → **tidak ada tombol bayar.** Tampilkan "masih ada sengketa yang belum selesai". Backend menolak penerbitan link dengan 409.
2. Status `menunggu_pembayaran` → tombol **"Dapatkan kode pembayaran"** → `POST .../link` → arahkan ke `paymentUrl` (tab baru). Kalau `paymentUrl` sudah ada dan `linkExpiresAt` belum lewat, tampilkan tombol "Bayar" langsung; sediakan "Perbarui kode" untuk menerbitkan ulang.
3. Status `lunas` → tanda lunas, tanpa tombol.
4. `dueAt` sudah lewat dan status masih `menunggu_pembayaran` → tandai jatuh tempo dan ingatkan bahwa pesanan baru diblokir.

**Peringatkan sebelum meminta kode:** setelah kode pembayaran diterbitkan, **sengketa baru atas pesanan itu tidak bisa diajukan lagi** (QRIS yang sudah terbit tidak bisa dicabut). Tampilkan konfirmasi yang menyebut itu.

`POST .../link` bisa gagal **503** kalau gateway bermasalah. Itu aman diulang — tidak ada yang tersimpan saat gagal.

### 2e. Setoran tengkulak (Superadmin)

| Method & path | Keterangan |
|---|---|
| `GET /payments/setoran?page&limit&status&tengkulakId&startDate&endDate` | Paginated + `summary` |
| `PATCH /payments/setoran/:setoranId/tandai-transfer` | body `{ note? }`, 409 kalau sudah ditandai |

```ts
items: {
  id, status: "menunggu" | "sudah_ditransfer", amount,
  tengkulakId, tengkulakName, tengkulakPhone,
  invoiceId, invoiceNumber, orderNumber,
  invoicePaidAt, invoiceSettledAt,   // settledAt = dana cair di Sumopod (T+2)
  settledAt, settledByName, note, createdAt, updatedAt
}[]
meta: { total, page, limit, totalPages }
summary: { totalMenunggu: number; totalSudahDitransfer: number }
```

Ini daftar kerja Superadmin: dana ditarik manual dari dashboard Sumopod lalu ditransfer ke tengkulak, dan barisnya ditandai di sini. **Tampilkan `invoiceSettledAt`** — sebelum tanggal itu dana belum cair di Sumopod, jadi belum bisa ditransfer. Baris yang `invoiceSettledAt` masih null atau di masa depan sebaiknya ditandai "dana belum cair" dan tombolnya dinonaktifkan.

### 2f. Label status dan notifikasi baru

Di `src/lib/labels.ts`, tambahkan:

```ts
export type InvoiceStatus = "ditahan" | "menunggu_pembayaran" | "lunas" | "batal";
export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  ditahan: "Ditahan",
  menunggu_pembayaran: "Menunggu Pembayaran",
  lunas: "Lunas",
  batal: "Dibatalkan",
};

export type SetoranStatus = "menunggu" | "sudah_ditransfer";
```

Tiga `NotificationType` baru yang perlu ikon/label di `src/components/notification/`: `tagihan_diterbitkan`, `tagihan_lunas`, `tagihan_jatuh_tempo`. Semuanya menaut ke detail pesanan (entity notifikasi hanya punya slot relasi `order`).

---

## BAGIAN 3 — Keputusan tampilan yang WAJIB dipatuhi

**Biaya layanan TIDAK dirinci ke dapur.** Pemilik produk memilih ini secara eksplisit: dapur hanya melihat satu angka harga yang sudah termasuk biaya. Jadi:

- Kartu katalog dan detail produk: tampilkan `price` (bruto) saja. **Jangan** tampilkan `basePrice`, dan **jangan** tampilkan baris "Biaya layanan" di ringkasan pesanan.
- Ringkasan pesanan: satu baris **Total**, bukan rincian nilai barang + biaya + total.
- Backend tetap mengirim `biayaLayanan`, `tarifBiayaLayanan`, dan `totalDibayar` untuk peran dapur. Itu dipakai untuk **menghitung**, bukan untuk ditampilkan sebagai baris terpisah.
- Halaman tagihan boleh menampilkan `totalAmount`. Tidak perlu memecahnya ke `goodsAmount` + `feeAmount`.

Tengkulak tidak boleh melihat apa pun soal biaya layanan — backend sudah menghilangkan field-nya, jadi cukup jangan menambahkannya kembali dari sisi dapur.

---

## BAGIAN 4 — Konvensi repo yang harus diikuti

- Satu domain baru = `src/service/<domain>/index.ts` + `model.ts` (zod schema + tipe), lalu hook di `src/react-query/use<Domain>.ts` memakai `useApiQuery`/`useApiMutation` dari `useHook.ts`. Tiru `src/service/order/` dan `useOrder.ts` persis.
- Semua respons terbungkus `{ status, message, data }`; service membaca `response.data.data` lalu `schema.parse(...)`.
- Peran dibaca lewat `useRole()` (`isAdmin`, `isAkuntan`, `isKepala`, `isDapurRole`, `isTengkulak`). `kepala_dapur` hanya baca — **jangan beri tombol "Dapatkan kode pembayaran"** padanya, itu hak `akuntan_dapur`.
- Format uang lewat `formatRupiah` dari `src/lib/format.ts`; tanggal lewat `formatDate`.
- Route baru didaftarkan di `src/routes/router.tsx` mengikuti pengelompokan peran yang sudah ada di sana.
- Teks UI, label, dan pesan error dalam bahasa Indonesia.
- Mutasi yang mengubah tagihan harus meng-`invalidateQueries` key `["orders"]` juga, karena detail pesanan memuat ringkasan tagihan.

## BAGIAN 5 — Verifikasi

Backend harus jalan dan migration-nya sudah dijalankan pemilik repo (`pnpm migration:up` di `../dtpl-backend`) sebelum apa pun di sini bisa diuji end to end.

1. `yarn build` (atau `npm run build`) bersih, termasuk typecheck.
2. Lint berkas yang kamu ubah saja.
3. Alur manual, sebagai Akuntan Dapur: buka katalog → cek harga yang muncul sudah bruto → pesan sesuatu dengan harga dasar non-bulat (mis. Rp 17.500 × 20) dan **pastikan Total di UI sama persis dengan `totalDibayar` di respons `POST /orders`**. Ini pemeriksaan paling penting dari seluruh pekerjaan ini.
4. Selesaikan pesanan dengan jumlah diterima lebih kecil dari yang dipesan → buka detail pesanan → `tagihan` muncul, nilainya mengikuti jumlah yang diterima.
5. `POST /payments/tagihan/:id/link` → `paymentUrl` terbuka.
6. Sebagai Superadmin: halaman Biaya layanan (buat, ubah, nonaktifkan, dan pastikan Hapus terkunci saat `orderCount > 0`), ringkasan pendapatan (pastikan `marginPlatform` ditampilkan sebagai pendapatan, bukan `total.biayaLayanan`), dan daftar setoran (tandai transfer dua kali → yang kedua harus 409).
7. Sebagai Tengkulak: buka pesanan yang sama → pastikan tidak ada jejak biaya layanan sama sekali.

## BAGIAN 6 — Jangan lakukan

- Jangan mengubah backend. Kalau ada kontrak yang terasa salah, laporkan; jangan perbaiki dari sisi ini.
- Jangan menghitung total dari `price` (bruto). Selalu dari `basePrice`.
- Jangan menampilkan rincian biaya layanan ke dapur (lihat Bagian 3).
- Jangan menebak bentuk respons. Kalau dokumen ini dan Swagger berbeda, **Swagger yang benar** — dan beri tahu pemilik repo bahwa dokumen ini perlu diperbarui.
