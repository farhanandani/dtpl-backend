# Tagihan QRIS, Webhook Sumopod, dan Setoran Tengkulak — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menagih biaya layanan platform lewat QRIS Sumopod per pesanan selesai, memblokir dapur yang menunggak, dan mencatat kewajiban setoran ke tengkulak yang ditransfer manual Superadmin.

**Architecture:** Fase 1 (aturan biaya + perhitungan + laporan) sudah selesai dan sudah di-merge; pesanan sekarang menyimpan tarif beku (`feeType`, `feeValue`, `feeMinimum`) dan biaya terhitung (`feeAmount`, `feeChargedAt`). Fase 2 menambah modul `src/payments/` berisi tabel tagihan per pesanan, klien Sumopod, dan satu endpoint webhook publik. Tagihan lahir di transaksi yang sama dengan transisi pesanan ke `selesai` (murni DB, tanpa I/O), lalu link QRIS diterbitkan lewat permintaan terpisah di luar transaksi. Fase 3 menambah tabel setoran yang lahir saat tagihan lunas, plus dua endpoint Superadmin untuk menandainya sudah ditransfer.

**Tech Stack:** NestJS 11, MikroORM 7 (`defineEntity`, pure ESM), MySQL, `fetch` native (Node v24 — tanpa dependency HTTP baru), jest + ts-jest.

**Spec:** `/Users/farhan/.claude/plans/biaya-layanan-platform-platform-groovy-plum.md` (berisi konteks kartu Trello, keputusan produk, temuan eksplorasi, dan koreksi setelah membaca dokumentasi Sumopod). Baca bagian "Status: Fase 1 SELESAI", "Fase 2", dan "Fase 3".

---

## Global Constraints

- **Bahasa:** semua komentar kode, pesan error, nama tes, dan teks yang terlihat pengguna dalam **bahasa Indonesia**. Nama fungsi dan variabel dalam bahasa Inggris atau Indonesia mengikuti berkas sekitarnya.
- **Entity:** MikroORM 7 `defineEntity` + `InferEntity` (bukan dekorator), `extends: BaseEntity` dari `src/common/base.entity.ts` (PK uuid v4 dari aplikasi + `createdAt`/`updatedAt`). Uang selalu `p.decimal('number').precision(15).scale(2)`; nilainya bisa kembali sebagai string dari MySQL, jadi selalu bungkus `Number(...)` saat dibaca.
- **Pembulatan:** `Math.round(x * 100) / 100` untuk rupiah-sen, `Math.round(x)` untuk rupiah bulat.
- **Tes hanya bisa jalan untuk fungsi murni.** MikroORM 7 adalah ESM murni (`"type":"module"`, tanpa build CJS) sementara jest di repo ini berjalan CommonJS, jadi **setiap spec yang import `@mikro-orm/core` (langsung atau transitif lewat entity/service) gagal parse**. Karena itu seluruh logika keputusan ditaruh di `*.util.ts` yang **tidak** mengimpor entity atau `@mikro-orm/core`, dan hanya itu yang di-TDD. Task service/controller diverifikasi dengan `pnpm build` + pemeriksaan manual yang disebut eksplisit.
- **Baseline tes sebelum mulai: `Test Suites: 17 failed, 8 passed, 25 total` / `Tests: 2 failed, 78 passed, 80 total`.** Jangan pernah mengklaim hijau; klaim yang benar adalah "spec baru lolos dan jumlah kegagalan tidak melebihi baseline".
- **`pnpm lint` adalah `eslint --fix` dan akan memformat ulang ~40 berkas yang tidak berkaitan.** JANGAN jalankan. Pakai `npx eslint <berkas-yang-kamu-ubah>` tanpa `--fix`. Error `no-unsafe-call`/`no-unsafe-member-access` di berkas `*.spec.ts` sudah ada di seluruh repo (jest globals tidak terbaca config type-aware) — abaikan, tapi berkas non-spec harus bersih.
- **JANGAN jalankan migration.** Tulis berkasnya saja, lalu minta pemilik repo menjalankan `pnpm migration:up` sendiri. `Migration.addSql()` di MikroORM 7 **hanya menerima satu argumen** — tidak ada parameter binding, nilai harus di-inline.
- **Guard endpoint:** `@ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)` di kelas, `@Roles(...)` per route. `UserRole.ADMIN` **adalah** Superadmin (tidak ada anggota `SUPERADMIN`). `AuthenticatedUser` wajib diimpor dengan `import type` kalau dipakai di signature yang didekorasi (`isolatedModules` + `emitDecoratorMetadata`).
- **Rute statis sebelum `:param`** di controller, kalau tidak `ParseUUIDPipe` akan menolaknya.
- **Nilai akhir pesanan** = `max(0, round2(totalPrice − correctionAmount))`, dipakai lewat `nilaiAkhirPesanan()` dari `src/orders/order-fee.util.ts`. Sejak Fase 1, `totalPrice` ditulis ulang ke `unitPrice × receivedQuantity` saat pesanan selesai, jadi definisi ini sudah mencerminkan jumlah yang benar-benar diterima.
- **Commit per task**, pesan `feat(payments): ...` / `fix(payments): ...` dalam bahasa Indonesia atau Inggris mengikuti riwayat repo (riwayat memakai Indonesia, mis. `feat(sengketa): sengketa pesanan dengan usulan, eskalasi, dan putusan Superadmin`).

---

## Koreksi desain yang WAJIB dipatuhi

Tiga hal ini mengoreksi rancangan awal. Mengabaikannya menghasilkan bug nyata:

1. **Status tagihan: `ditahan | menunggu_pembayaran | lunas | batal`. Tidak ada `kedaluwarsa`.** "Kedaluwarsa" terbaca sebagai "tidak lagi terutang", padahal sebaliknya. Link QRIS yang mati tidak mengubah status tagihan — hanya menghapus `paymentUrl`/`gatewayPaymentId` supaya link baru bisa diterbitkan.
2. **Yang membuat tagihan jadi payable adalah hilangnya sengketa, bukan penerbitan link.** `complete()` membuat tagihan `ditahan` kalau masih ada sengketa belum selesai, kalau tidak langsung `menunggu_pembayaran`. Saat sengketa terakhir selesai, `ditahan` otomatis jadi `menunggu_pembayaran`. Kalau penerbitan link yang dijadikan pemicu, dapur bisa menghindari blokir selamanya dengan tidak pernah meminta link.
3. **Titik pembekuan adalah `linkAttempt > 0`, dan hanya tagihan `menunggu_pembayaran` yang jatuh tempo yang memblokir.** Tagihan `ditahan` **tidak** memblokir — dapur tidak bisa membayarnya selama sengketa berjalan, jadi memblokir mereka karenanya tidak adil.

---

## Review Focus

Lima kelas masukan yang tersirat di spec tapi mudah terlewat. Masing-masing sudah diberi tes di task pemiliknya:

Karena hanya fungsi murni yang bisa diuji jest di repo ini (lihat Global Constraints), kolom terakhir menyebut **bagaimana** tiap hal diverifikasi — jangan mengklaim ada tes otomatis di tempat yang cuma diperiksa manual.

| | Kelas masukan | Perilaku yang diharapkan | Diverifikasi di |
|---|---|---|---|
| 1 | **`data.amount` ≠ `totalAmount`** pada `payment.completed` — dapur membayar QR basi setelah nilai tagihan berubah | Tetap `lunas`, tapi ditandai `needsReview`; tidak diterima diam-diam, tidak pula ditolak | **Tes** Task 4 |
| 2 | **Event datang tidak berurutan** — `payment.expired` tiba setelah `payment.completed` | Diabaikan dan dicatat; status `lunas` tidak pernah berbalik | **Tes** Task 4 |
| 3 | **Webhook untuk `order_id` yang tidak dikenal** — tagihan terhapus, atau kiriman dari project Sumopod lain | Dicatat dengan `error` terisi lalu dibalas 2xx; bukan 500 yang membuat Sumopod retry selamanya | **Manual** Task 12 Step 6 |
| 4 | **Dua kiriman `svix-id` sama hampir bersamaan** | Unique constraint membuat yang kedua jadi no-op; perubahan tidak diterapkan dua kali | **Manual** Task 12 Step 6 |
| 5 | **Tagihan bernilai 0** — pesanan diterima 0 unit, atau tanpa aturan biaya | Gateway tidak pernah dikirimi `amount: 0`; tidak ada baris setoran dibuat | **Tes** Task 5 (`bolehTagihkan`), **manual** Task 12 Step 6 |
| 6 | **Gateway balas 5xx atau timeout** saat penerbitan link | `linkAttempt` tidak naik dan tidak ada yang tersimpan, sehingga permintaan bisa langsung diulang | **Manual** Task 12 Step 6 |

---

# FASE 2 — Tagihan QRIS, webhook, dan blokir tunggakan

## Task 1: Enum status tagihan dan dua entity

**Files:**
- Create: `src/enum/invoice-status.enum.ts`
- Create: `src/payments/entities/order-invoice.entity.ts`
- Create: `src/payments/entities/payment-webhook-event.entity.ts`

**Interfaces:**
- Consumes: `BaseEntity` (`src/common/base.entity.ts`), `Order` (`src/orders/entities/order.entity.ts`), `Kitchen` (`src/kitchen/entities/kitchen.entity.ts`).
- Produces: `InvoiceStatus` dengan anggota `DITAHAN='ditahan'`, `MENUNGGU_PEMBAYARAN='menunggu_pembayaran'`, `LUNAS='lunas'`, `BATAL='batal'`. `OrderInvoice` (tabel `order_invoice`) dan `PaymentWebhookEvent` (tabel `payment_webhook_event`), keduanya const + type bernama sama lewat `InferEntity`.

Kolom `OrderInvoice`: `order` m2o **unique** `deleteRule('cascade')` ref, `kitchen` m2o ref, `invoiceNumber` string unique, `goodsAmount`/`feeAmount`/`totalAmount` decimal(15,2), `status` enum default `DITAHAN` index, `dueAt` datetime, `paidAt` nullable, `paidAmount` decimal nullable, `gatewayFee` decimal nullable, `netAmount` decimal nullable, `settledAt` nullable, `needsReview` boolean default false, `gatewayPaymentId` nullable, `gatewayOrderId` nullable, `paymentUrl` text nullable, `paymentCode` nullable, `paymentCodeType` nullable, `paymentChannelUsed` nullable, `linkExpiresAt` nullable, `linkAttempt` integer default 0, `methodCode` string default `'QRIS'`, `overdueNotifiedAt` nullable, `lastEventAt` nullable, `cancelReason` text nullable. Index gabungan `['kitchen', 'status']` dan `['status', 'dueAt']`.

Kolom `PaymentWebhookEvent`: `externalId` string **unique**, `eventType` string, `payload` `p.json()`, `invoice` m2o nullable `deleteRule('set null')` ref, `processedAt` nullable, `error` text nullable.

Beri komentar pada `OrderInvoice` yang menyatakan invarian: *selama `linkAttempt === 0` nilai tagihan dihitung ulang dari pesanan setiap sengketa selesai; begitu `linkAttempt > 0` nilai tagihan dan `feeAmount`/`correctionAmount` pesanan dibekukan.* Dan pada `gatewayFee`/`netAmount`: *disimpan apa adanya dari Sumopod, jangan dihitung ulang.*

- [ ] **Step 1: Tulis `src/enum/invoice-status.enum.ts`** dengan 4 anggota di atas dan komentar satu baris yang menjelaskan kenapa tidak ada `kedaluwarsa`.

- [ ] **Step 2: Tulis kedua entity** mengikuti gaya `src/biaya-layanan/entities/biaya-layanan-rule.entity.ts`.

- [ ] **Step 3: Verifikasi tipe**

Run: `pnpm build`
Expected: selesai tanpa baris error.

- [ ] **Step 4: Verifikasi lint**

Run: `npx eslint src/enum/invoice-status.enum.ts src/payments/entities`
Expected: tanpa keluaran.

- [ ] **Step 5: Commit**

```bash
git add src/enum/invoice-status.enum.ts src/payments/entities
git commit -m "feat(payments): entity tagihan pesanan dan log event webhook"
```

---

## Task 2: Util nomor tagihan (fungsi murni)

**Files:**
- Create: `src/payments/invoice-number.util.ts`
- Test: `src/payments/invoice-number.util.spec.ts`

**Interfaces:**
- Consumes: tidak ada. **Jangan impor apa pun** — berkas ini harus bebas dari `@mikro-orm/core`.
- Produces: `nomorTagihanDariPesanan(orderNumber: string): string` dan `gatewayOrderId(invoiceNumber: string, linkAttempt: number): string`.

Nomor tagihan **diturunkan** dari nomor pesanan (`PO-2610-001` → `INV-2610-001`), bukan dari counter. Alasannya: `nextOrderNumber` hanya aman karena `create()` membungkusnya dalam retry 3x, sedangkan `complete()` lewat `transition()` yang **tidak punya retry** — bentrok unique di sana akan jadi 500 dan menghilangkan konfirmasi penerimaan. Tagihan 1:1 dengan pesanan, jadi penurunan ini unik tanpa counter.

- [ ] **Step 1: Tulis spec yang gagal**

```ts
describe('nomorTagihanDariPesanan', () => {
  it('menurunkan nomor tagihan dari nomor pesanan', () => {
    expect(nomorTagihanDariPesanan('PO-2610-001')).toBe('INV-2610-001');
    expect(nomorTagihanDariPesanan('PO-2701-042')).toBe('INV-2701-042');
  });

  it('menolak nomor pesanan yang tidak berpola PO-YYMM-NNN', () => {
    expect(() => nomorTagihanDariPesanan('INV-2610-001')).toThrow();
    expect(() => nomorTagihanDariPesanan('PO-2610')).toThrow();
    expect(() => nomorTagihanDariPesanan('')).toThrow();
  });
});

describe('gatewayOrderId', () => {
  it('menyertakan nomor percobaan supaya link bisa diterbitkan ulang', () => {
    expect(gatewayOrderId('INV-2610-001', 1)).toBe('INV-2610-001-1');
    expect(gatewayOrderId('INV-2610-001', 2)).toBe('INV-2610-001-2');
  });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `pnpm test src/payments/invoice-number.util.spec.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasi kedua fungsi.** `nomorTagihanDariPesanan` melempar `Error` berpesan Indonesia kalau pola `/^PO-\d{4}-\d{3}$/` tidak cocok. Beri komentar yang menjelaskan kenapa tidak memakai counter (alasan di atas), dan pada `gatewayOrderId` jelaskan kenapa `linkAttempt` disertakan: mengirim `order_id` yang sama dua kali akan ditolak gateway atau membangkitkan pembayaran lama.

- [ ] **Step 4: Jalankan untuk memastikan lolos**

Run: `pnpm test src/payments/invoice-number.util.spec.ts`
Expected: PASS, semua tes.

- [ ] **Step 5: Commit**

```bash
git add src/payments/invoice-number.util.ts src/payments/invoice-number.util.spec.ts
git commit -m "feat(payments): nomor tagihan diturunkan dari nomor pesanan"
```

---

## Task 3: Util verifikasi tanda tangan webhook (fungsi murni)

**Files:**
- Create: `src/common/utils/verify-webhook-signature.util.ts`
- Test: `src/common/utils/verify-webhook-signature.util.spec.ts`

**Interfaces:**
- Consumes: hanya `crypto` dari Node (`createHmac`, `timingSafeEqual`). **Jangan impor `@mikro-orm/core` atau `@nestjs/common`.**
- Produces:
  ```ts
  export type HeaderWebhook = {
    svixId?: string; svixTimestamp?: string; svixSignature?: string; webhookToken?: string;
  };
  export type RahasiaWebhook = { signingSecret?: string; staticToken?: string };
  export type HasilVerifikasi = { valid: true } | { valid: false; alasan: string };
  export function verifikasiWebhook(
    rawBody: string, headers: HeaderWebhook, rahasia: RahasiaWebhook, now?: Date,
  ): HasilVerifikasi;
  export const TOLERANSI_TIMESTAMP_DETIK = 300;
  ```

Algoritma Svix dari dokumentasi Sumopod: `secretBytes = Buffer.from(signingSecret.replace('whsec_',''), 'base64')`, `signedContent = ${svixId}.${svixTimestamp}.${rawBody}`, `expected = createHmac('sha256', secretBytes).update(signedContent).digest('base64')`. Header `svix-signature` dapat berisi beberapa nilai `v1,<sig>` dipisah spasi (terjadi ~24 jam setelah rotasi secret); cukup satu cocok.

Dua hal yang **tidak** ada di contoh dokumentasi tapi wajib ada di sini: perbandingan memakai `timingSafeEqual` (bukan `===`/`includes`), dan penolakan timestamp di luar toleransi ±300 detik — tanpa itu webhook lama bisa diputar ulang.

Pemilihan varian: kalau `signingSecret` terisi **dan** ketiga header svix ada → jalur HMAC. Kalau tidak dan `staticToken` terisi → bandingkan `webhookToken`. Kalau tidak ada rahasia yang terkonfigurasi → `{ valid: false, alasan: 'Verifikasi webhook belum dikonfigurasi' }`.

- [ ] **Step 1: Tulis spec yang gagal.** Hitung tanda tangan yang sah di dalam spec itu sendiri memakai `createHmac`, supaya tes tidak bergantung pada nilai yang di-hardcode.

```ts
const SECRET = 'whsec_' + Buffer.from('rahasia-uji-panenhub').toString('base64');
const BODY = '{"event_type":"payment.completed","data":{"order_id":"INV-2610-001"}}';
const NOW = new Date('2026-10-31T03:00:00Z');
const TS = String(Math.floor(NOW.getTime() / 1000));

function tandaTangan(body: string, id: string, ts: string, secret = SECRET): string {
  const bytes = Buffer.from(secret.replace('whsec_', ''), 'base64');
  return createHmac('sha256', bytes).update(`${id}.${ts}.${body}`).digest('base64');
}

describe('verifikasiWebhook jalur Svix HMAC', () => {
  it('menerima tanda tangan yang sah', () => { /* valid === true */ });
  it('menolak body yang diubah satu karakter', () => { /* valid === false */ });
  it('menerima kalau salah satu dari beberapa tanda tangan cocok (rotasi secret)', () => {
    // svixSignature: `v1,<salah> v1,<benar>`
  });
  it('menolak timestamp lebih dari 300 detik dari sekarang', () => {
    // ts = NOW - 301 detik, lalu ts = NOW + 301 detik
  });
  it('menerima timestamp tepat di batas toleransi', () => {
    // ts = NOW - 300 detik
  });
  it('menolak header svix-signature yang tidak berformat v1,<sig>', () => {});
});

describe('verifikasiWebhook jalur token statis', () => {
  it('menerima token yang sama', () => {});
  it('menolak token yang berbeda', () => {});
  it('menolak token dengan panjang berbeda tanpa melempar', () => {
    // timingSafeEqual melempar kalau panjang buffer beda — harus ditangani
  });
});

describe('verifikasiWebhook tanpa konfigurasi', () => {
  it('menolak kalau tidak ada rahasia yang terkonfigurasi', () => {
    // alasan menyebut "belum dikonfigurasi"
  });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `pnpm test src/common/utils/verify-webhook-signature.util.spec.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasi `verifikasiWebhook`.** Bungkus `timingSafeEqual` sehingga beda panjang buffer mengembalikan `false`, bukan melempar. Ikuti konvensi berkas util kripto repo (`src/common/utils/hash-token.util.ts`): import bernama dari `crypto`, satu tanggung jawab per berkas.

- [ ] **Step 4: Jalankan untuk memastikan lolos**

Run: `pnpm test src/common/utils/verify-webhook-signature.util.spec.ts`
Expected: PASS, semua tes.

- [ ] **Step 5: Commit**

```bash
git add src/common/utils/verify-webhook-signature.util.ts src/common/utils/verify-webhook-signature.util.spec.ts
git commit -m "feat(payments): verifikasi tanda tangan webhook Svix dan token statis"
```

---

## Task 4: Util keputusan event webhook (fungsi murni)

**Files:**
- Create: `src/payments/webhook-event.util.ts`
- Test: `src/payments/webhook-event.util.spec.ts`

**Interfaces:**
- Consumes: `InvoiceStatus` dari Task 1 (enum biasa, aman diimpor — tidak menarik `@mikro-orm/core`).
- Produces:
  ```ts
  export type KeputusanEvent =
    | { aksi: 'abaikan'; alasan: string }
    | { aksi: 'lunasi'; perluTinjau: boolean }
    | { aksi: 'lepas_link' };
  export function putuskanEvent(input: {
    eventType: string;
    statusTagihan: InvoiceStatus;
    nominalDibayar: number | null;
    nominalTagihan: number;
    waktuEvent: Date | null;
    waktuEventTerakhir: Date | null;
  }): KeputusanEvent;
  export function kunciIdempotensi(
    svixId: string | undefined,
    data: { payment_id?: string; paid_at?: string },
    eventType: string,
  ): string;
  ```

Nama event dari dokumentasi Sumopod, persis: `payment.completed`, `payment.failed`, `payment.expired`, `payment.test`.

Aturan keputusan, diperiksa berurutan:
1. `eventType` di luar keempat nama itu → `abaikan`, alasan menyebut "tidak dikenal".
2. `payment.test` → `abaikan`, alasan menyebut "event uji".
3. `waktuEvent` dan `waktuEventTerakhir` keduanya ada dan `waktuEvent < waktuEventTerakhir` → `abaikan`, alasan menyebut "lebih lama".
4. `statusTagihan` sudah `LUNAS` atau `BATAL` → `abaikan`, alasan menyebut "sudah final". (Inilah yang membuat `payment.expired` yang datang belakangan setelah lunas tidak merusak apa pun.)
5. `payment.completed` → `lunasi`, dengan `perluTinjau = nominalDibayar !== nominalTagihan`.
6. `payment.failed` / `payment.expired` saat status `MENUNGGU_PEMBAYARAN` → `lepas_link` (link QRIS mati, tagihan tetap terutang sehingga link baru bisa diterbitkan).
7. Sisanya (mis. `payment.expired` saat `DITAHAN`) → `abaikan`.

`kunciIdempotensi` mengembalikan `svixId` kalau ada; kalau tidak, sha256 hex dari `${payment_id}:${eventType}:${paid_at}`. Menurut dokumentasi `svix-id` dikirim di **setiap** request termasuk saat memakai verifikasi token, jadi cabang kedua hanya jaring pengaman. Pakai ulang `hashToken` dari `src/common/utils/hash-token.util.ts`.

- [ ] **Step 1: Tulis spec yang gagal**

```ts
const dasar = {
  eventType: 'payment.completed',
  statusTagihan: InvoiceStatus.MENUNGGU_PEMBAYARAN,
  nominalDibayar: 1_025_000,
  nominalTagihan: 1_025_000,
  waktuEvent: new Date('2026-10-31T03:00:00Z'),
  waktuEventTerakhir: null,
};

describe('putuskanEvent', () => {
  it('payment.completed dengan nominal sama melunasi tanpa perlu ditinjau', () => {
    expect(putuskanEvent(dasar)).toEqual({ aksi: 'lunasi', perluTinjau: false });
  });

  it('payment.completed dengan nominal berbeda tetap melunasi tapi ditandai perlu tinjau', () => {
    // nominalDibayar: 1_000_000 — kasus QR basi
    expect(putuskanEvent({ ...dasar, nominalDibayar: 1_000_000 }))
      .toEqual({ aksi: 'lunasi', perluTinjau: true });
  });

  it('nominal dibayar yang tidak dilaporkan dianggap perlu ditinjau', () => {
    // nominalDibayar: null
  });

  it('payment.expired pada tagihan menunggu pembayaran melepas link, tagihan tetap terutang', () => {
    expect(putuskanEvent({ ...dasar, eventType: 'payment.expired' }))
      .toEqual({ aksi: 'lepas_link' });
  });

  it('payment.failed juga melepas link', () => {});

  it('event apa pun pada tagihan yang sudah lunas diabaikan', () => {
    // statusTagihan: LUNAS, eventType: 'payment.expired' → abaikan, alasan mengandung 'final'
    // statusTagihan: LUNAS, eventType: 'payment.completed' → abaikan
  });

  it('event pada tagihan batal diabaikan', () => {});

  it('payment.expired pada tagihan ditahan diabaikan', () => {});

  it('payment.test diabaikan tanpa menyentuh tagihan', () => {
    // alasan mengandung 'uji'
  });

  it('event yang tidak dikenal diabaikan', () => {
    // eventType: 'payment.refunded' → alasan mengandung 'tidak dikenal'
  });

  it('event yang lebih lama dari event terakhir diabaikan', () => {
    // waktuEventTerakhir lebih baru dari waktuEvent → alasan mengandung 'lebih lama'
  });

  it('event tanpa waktu tetap diproses', () => {
    // waktuEvent: null, waktuEventTerakhir: ada → tetap lunasi
  });
});

describe('kunciIdempotensi', () => {
  it('memakai svix-id kalau tersedia', () => {
    expect(kunciIdempotensi('msg_abc', { payment_id: 'p1' }, 'payment.completed')).toBe('msg_abc');
  });

  it('jatuh ke hash payload kalau svix-id tidak ada', () => {
    const a = kunciIdempotensi(undefined, { payment_id: 'p1', paid_at: 'x' }, 'payment.completed');
    const b = kunciIdempotensi(undefined, { payment_id: 'p1', paid_at: 'x' }, 'payment.completed');
    const c = kunciIdempotensi(undefined, { payment_id: 'p2', paid_at: 'x' }, 'payment.completed');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `pnpm test src/payments/webhook-event.util.spec.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasi `putuskanEvent` dan `kunciIdempotensi`** mengikuti urutan aturan di atas.

- [ ] **Step 4: Jalankan untuk memastikan lolos**

Run: `pnpm test src/payments/webhook-event.util.spec.ts`
Expected: PASS, semua tes.

- [ ] **Step 5: Commit**

```bash
git add src/payments/webhook-event.util.ts src/payments/webhook-event.util.spec.ts
git commit -m "feat(payments): keputusan event webhook yang monoton dan idempoten"
```

---

## Task 5: Util tunggakan (fungsi murni)

**Files:**
- Create: `src/payments/overdue.util.ts`
- Test: `src/payments/overdue.util.spec.ts`

**Interfaces:**
- Consumes: `InvoiceStatus` dari Task 1.
- Produces:
  ```ts
  export type TagihanRingkas = { id: string; status: InvoiceStatus; dueAt: Date };
  export function tagihanTertunggak<T extends TagihanRingkas>(tagihan: T[], now: Date): T[];
  export function bolehTerbitkanLink(status: InvoiceStatus): boolean;
  export function bolehTagihkan(status: InvoiceStatus, totalAmount: number): boolean;
  export function nilaiTagihanBeku(linkAttempt: number): boolean;
  ```

Tertunggak = `status === MENUNGGU_PEMBAYARAN && dueAt < now`. **Tagihan `DITAHAN` tidak pernah tertunggak** — dapur tidak bisa membayarnya selama sengketa berjalan, jadi memblokir mereka karenanya tidak adil. `bolehTerbitkanLink` hanya `true` untuk `MENUNGGU_PEMBAYARAN`. `bolehTagihkan` menambahkan syarat `totalAmount > 0` di atasnya — gateway tidak boleh pernah dikirimi nominal 0, dan tagihan bernilai 0 memang tidak perlu dibayar. `nilaiTagihanBeku(linkAttempt)` = `linkAttempt > 0`; begitu link pernah diterbitkan, nilainya tidak boleh berubah karena QRIS yang sudah terbit tidak bisa dicabut.

- [ ] **Step 1: Tulis spec yang gagal**

```ts
const NOW = new Date('2026-10-31T03:00:00Z');
const KEMARIN = new Date('2026-10-30T03:00:00Z');
const BESOK = new Date('2026-11-01T03:00:00Z');
const t = (status: InvoiceStatus, dueAt: Date, id = 'inv-1') => ({ id, status, dueAt });

describe('tagihanTertunggak', () => {
  it('tagihan menunggu pembayaran yang lewat jatuh tempo tertunggak', () => {
    expect(tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN)], NOW)).toHaveLength(1);
  });

  it('belum lewat jatuh tempo tidak tertunggak', () => {
    expect(tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, BESOK)], NOW)).toHaveLength(0);
  });

  it('jatuh tempo tepat sekarang belum tertunggak', () => {
    expect(tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, NOW)], NOW)).toHaveLength(0);
  });

  it('tagihan ditahan tidak pernah tertunggak walau lewat jatuh tempo', () => {
    // Dapur tidak bisa membayar selama sengketa berjalan.
    expect(tagihanTertunggak([t(InvoiceStatus.DITAHAN, KEMARIN)], NOW)).toHaveLength(0);
  });

  it('tagihan lunas dan batal tidak tertunggak', () => {});

  it('mengembalikan hanya yang tertunggak dari daftar campuran', () => {
    // 4 tagihan, hanya 1 yang memenuhi → cek id-nya
  });

  it('daftar kosong menghasilkan daftar kosong', () => {});
});

describe('bolehTerbitkanLink', () => {
  it('hanya tagihan menunggu pembayaran yang boleh diterbitkan link', () => {
    expect(bolehTerbitkanLink(InvoiceStatus.MENUNGGU_PEMBAYARAN)).toBe(true);
    expect(bolehTerbitkanLink(InvoiceStatus.DITAHAN)).toBe(false);
    expect(bolehTerbitkanLink(InvoiceStatus.LUNAS)).toBe(false);
    expect(bolehTerbitkanLink(InvoiceStatus.BATAL)).toBe(false);
  });
});

describe('bolehTagihkan', () => {
  it('tagihan bernilai nol tidak boleh ditagihkan ke gateway', () => {
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, 0)).toBe(false);
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, -1)).toBe(false);
  });

  it('tagihan bernilai positif dan menunggu pembayaran boleh ditagihkan', () => {
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, 1_025_000)).toBe(true);
  });

  it('status yang tidak boleh diterbitkan link juga tidak boleh ditagihkan', () => {
    expect(bolehTagihkan(InvoiceStatus.DITAHAN, 1_025_000)).toBe(false);
    expect(bolehTagihkan(InvoiceStatus.LUNAS, 1_025_000)).toBe(false);
  });
});

describe('nilaiTagihanBeku', () => {
  it('nilai beku begitu link pernah diterbitkan', () => {
    expect(nilaiTagihanBeku(0)).toBe(false);
    expect(nilaiTagihanBeku(1)).toBe(true);
  });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `pnpm test src/payments/overdue.util.spec.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasi keempat fungsi.**

- [ ] **Step 4: Jalankan untuk memastikan lolos**

Run: `pnpm test src/payments/overdue.util.spec.ts`
Expected: PASS, semua tes.

- [ ] **Step 5: Commit**

```bash
git add src/payments/overdue.util.ts src/payments/overdue.util.spec.ts
git commit -m "feat(payments): aturan tunggakan, penerbitan link, dan pembekuan nilai tagihan"
```

---

## Task 6: Config pembayaran dan raw body

**Files:**
- Modify: `src/config/configuration.ts` (tambah namespace setelah `rustFs`)
- Modify: `src/config/env.validation.ts` (tambah grup Joi sebelum penutup)
- Modify: `.env.example` (tambah blok di akhir)
- Modify: `src/main.ts:12`
- Create: `src/payments/payment-config.util.ts`
- Test: `src/payments/payment-config.util.spec.ts`

**Interfaces:**
- Produces: namespace config `payment` dengan kunci `baseUrl`, `apiKey`, `signingSecret`, `staticToken`, `expiresInHours`, `dueDays`, `successUrl`, `cancelUrl`. Dan `clampExpiresInHours(jam: number | undefined): number` dari `payment-config.util.ts`.

Variabel env: `PAYMENT_BASE_URL`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_TOKEN`, `PAYMENT_EXPIRES_IN_HOURS`, `PAYMENT_DUE_DAYS`, `PAYMENT_SUCCESS_URL`, `PAYMENT_CANCEL_URL`.

Semua Joi **opsional dengan default**, bukan `.required()` — `.env` tim yang sudah ada tidak boleh membuat aplikasi gagal boot. Service yang melempar error Indonesia jelas saat dipakai tapi belum terkonfigurasi (Task 7). Konsisten dengan `RUSTFS_*` dan `CORS_ORIGIN` yang juga tidak ada di skema Joi. Default: `PAYMENT_BASE_URL=https://api-pay-sandbox.sumopod.com`, `PAYMENT_EXPIRES_IN_HOURS=24`, `PAYMENT_DUE_DAYS=7`.

`.env.example` perlu komentar yang menyebut base URL sandbox **dan** live (`https://api-pay.sumopod.com`), karena keduanya berbeda.

- [ ] **Step 1: Tulis spec yang gagal**

```ts
describe('clampExpiresInHours', () => {
  it('batas maksimum gateway 24 jam dipaksakan', () => {
    expect(clampExpiresInHours(48)).toBe(24);
    expect(clampExpiresInHours(25)).toBe(24);
  });

  it('nilai di dalam rentang dibiarkan', () => {
    expect(clampExpiresInHours(1)).toBe(1);
    expect(clampExpiresInHours(24)).toBe(24);
    expect(clampExpiresInHours(6)).toBe(6);
  });

  it('nilai nol, negatif, bukan angka, atau tidak diisi jadi 24', () => {
    expect(clampExpiresInHours(0)).toBe(24);
    expect(clampExpiresInHours(-1)).toBe(24);
    expect(clampExpiresInHours(undefined)).toBe(24);
    expect(clampExpiresInHours(NaN)).toBe(24);
  });

  it('pecahan dibulatkan ke bawah', () => {
    expect(clampExpiresInHours(6.9)).toBe(6);
  });
});
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `pnpm test src/payments/payment-config.util.spec.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasi `clampExpiresInHours`** dengan komentar yang menyebut batas 24 jam berasal dari dokumentasi Sumopod.

- [ ] **Step 4: Jalankan untuk memastikan lolos**

Run: `pnpm test src/payments/payment-config.util.spec.ts`
Expected: PASS.

- [ ] **Step 5: Tambah namespace `payment` di `src/config/configuration.ts`** mengikuti gaya yang ada (`parseInt(process.env.X ?? 'default', 10)` untuk angka).

- [ ] **Step 6: Tambah grup Joi di `src/config/env.validation.ts`**, dipisah baris kosong seperti grup lain, semuanya `.optional()`/`.default(...)`.

- [ ] **Step 7: Tambah blok di `.env.example`.** Berkas saat ini berakhir tanpa baris baru setelah `MAIL_FROM=...` — tambahkan baris baru dulu.

- [ ] **Step 8: Aktifkan raw body di `src/main.ts:12`**

Ubah `NestFactory.create(AppModule, { bufferLogs: true })` menjadi `NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, rawBody: true })`, impor `NestExpressApplication` dari `@nestjs/platform-express`. Beri komentar bahwa ini dibutuhkan endpoint webhook pembayaran untuk memverifikasi tanda tangan dari byte asli.

- [ ] **Step 9: Verifikasi aplikasi tetap boot**

Run: `pnpm build`
Expected: selesai tanpa error.

- [ ] **Step 10: Commit**

```bash
git add src/config src/main.ts .env.example src/payments/payment-config.util.ts src/payments/payment-config.util.spec.ts
git commit -m "feat(payments): konfigurasi gateway dan raw body untuk webhook"
```

---

## Task 7: Klien Sumopod

**Files:**
- Create: `src/payments/sumopod.client.ts`

**Interfaces:**
- Consumes: `ConfigService` (`@nestjs/config`, global), `clampExpiresInHours` (Task 6).
- Produces:
  ```ts
  export type HasilBuatPembayaran = {
    paymentId: string; gatewayOrderId: string; amount: number;
    gatewayFee: number | null; netAmount: number | null;
    paymentUrl: string; paymentCode: string | null; paymentCodeType: string | null;
    paymentChannelUsed: string | null; expiresAt: Date | null;
  };
  @Injectable() export class SumopodClient {
    buatPembayaran(input: { orderId: string; amount: number }): Promise<HasilBuatPembayaran>;
  }
  ```

Request: `POST ${baseUrl}/api/v1/payments`, header `Content-Type: application/json` + `X-Api-Key`, body `{ order_id, amount, currency: 'IDR', expires_in_hours, success_return_url, cancel_return_url, payment_method_type_code: 'QRIS' }`.

Pemetaan respons: `payment_id` → `paymentId`, `payment_link_url` → `paymentUrl`, `expires_at` → `expiresAt`, `fee` → `gatewayFee`, `net_amount` → `netAmount`, plus `payment_code`, `payment_code_type`, `payment_channel_used`.

**Jangan hitung sendiri biaya gateway.** Contoh di dokumentasi tidak konsisten (`amount: 50000, fee: 750`, padahal tarif QRIS tertulis 0,7% + Rp 300 = 650, dan `payment_channel_used` di contoh itu `BRI.VA` bukan QRIS). Simpan apa adanya.

Pakai `fetch` native dengan `AbortSignal.timeout(15_000)` — jangan tambah dependency HTTP. Logger: `private readonly logger = new Logger(SumopodClient.name)` (repo tidak punya provider winston yang bisa di-inject).

Kesalahan:
- Konfigurasi kosong (`baseUrl` atau `apiKey`) → `ServiceUnavailableException('Pembayaran belum dikonfigurasi. Hubungi Superadmin.')`
- `amount <= 0` → `BadRequestException('Nilai tagihan harus lebih dari 0')` — gateway tidak boleh pernah dikirimi nominal 0 (Review Focus #4).
- Status non-2xx atau timeout → log detailnya lalu `ServiceUnavailableException('Gagal membuat tagihan pembayaran. Coba lagi beberapa saat lagi.')`. Jangan telan diam-diam: pemanggil mengandalkan lemparan ini untuk **tidak** menaikkan `linkAttempt` (Review Focus #5).

- [ ] **Step 1: Implementasi `SumopodClient`.** Tanpa spec: kelas ini mengimpor `@nestjs/common` dan menyentuh jaringan, jadi tidak bisa diuji jest di repo ini (lihat Global Constraints).

- [ ] **Step 2: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/payments/sumopod.client.ts`
Expected: build selesai tanpa error, eslint tanpa keluaran.

- [ ] **Step 3: Commit**

```bash
git add src/payments/sumopod.client.ts
git commit -m "feat(payments): klien Sumopod untuk membuat pembayaran QRIS"
```

---

## Task 8: Tagihan lahir saat pesanan selesai

**Files:**
- Create: `src/payments/create-invoice.util.ts`
- Modify: `src/orders/orders.service.ts` (hook `apply` di `complete()`, sekitar baris 230-280)
- Modify: `src/orders/orders.module.ts` (tambah `OrderInvoice` ke `forFeature`)

**Interfaces:**
- Consumes: `OrderInvoice`/`InvoiceStatus` (Task 1), `nomorTagihanDariPesanan` (Task 2), `nilaiAkhirPesanan` (`src/orders/order-fee.util.ts`), `OrderDispute`/`DisputeStatus` (`src/disputes/`).
- Produces: `buatTagihanPesanan(em: EntityManager, order: Order, dueDays: number): Promise<OrderInvoice>`.

Berbentuk util yang menerima `em` (seperti `requireCallerKitchen`, `availableStock`, `recordStockMovement`) supaya `OrdersModule` tidak perlu mengimpor `PaymentsModule` dan sebaliknya.

Isi tagihan: `goodsAmount = nilaiAkhirPesanan(order)`, `feeAmount = Number(order.feeAmount)`, `totalAmount = goodsAmount + feeAmount`, `invoiceNumber = nomorTagihanDariPesanan(order.orderNumber)`, `kitchen = order.kitchen`, `dueAt = order.feeChargedAt + dueDays hari`, `linkAttempt = 0`.

Status awal: **`DITAHAN`** kalau `em.count(OrderDispute, { order: order.id, status: { $ne: DisputeStatus.SELESAI } }) > 0`, kalau tidak **`MENUNGGU_PEMBAYARAN`**. Lihat Koreksi Desain #2.

Dipanggil dari hook `apply` di `complete()`, setelah `terapkanBiayaLayanan(order)`. Murni DB — **tidak ada panggilan gateway di sini**: `transition()` memegang `PESSIMISTIC_WRITE` pada baris pesanan, dan satu round trip HTTP di sana mengunci baris selama berdetik-detik; kalau gateway berhasil tapi commit gagal, ada QRIS hidup untuk pesanan yang tidak selesai. Beri komentar yang menyatakan ini.

`dueDays` dibaca dari `ConfigService` di `OrdersService` lalu diteruskan sebagai argumen, supaya utilnya tetap tanpa ketergantungan Nest.

- [ ] **Step 1: Implementasi `buatTagihanPesanan`** dengan komentar invarian dan alasan "tanpa I/O di dalam transaksi".

- [ ] **Step 2: Panggil dari hook `apply` di `complete()`** setelah `terapkanBiayaLayanan(order)`, dan sebutkan nomor tagihan di `logNote` yang sudah ada.

- [ ] **Step 3: Tambah `OrderInvoice` ke `MikroOrmModule.forFeature` di `src/orders/orders.module.ts`** dan inject `ConfigService` di `OrdersService`.

- [ ] **Step 4: Verifikasi tipe, lint, dan baseline tes**

Run: `pnpm build && npx eslint src/payments/create-invoice.util.ts src/orders/orders.service.ts && pnpm test 2>&1 | grep -E "Test Suites|Tests:"`
Expected: build selesai, eslint tanpa keluaran, dan jumlah kegagalan tes tidak melebihi baseline (17 suite / 2 tes).

- [ ] **Step 5: Commit**

```bash
git add src/payments/create-invoice.util.ts src/orders/orders.service.ts src/orders/orders.module.ts
git commit -m "feat(payments): tagihan dibuat saat pesanan selesai"
```

---

## Task 9: Hitung ulang tagihan dan bekukan sengketa

**Files:**
- Create: `src/payments/sync-invoice.util.ts`
- Modify: `src/disputes/disputes.service.ts` (`resolve()` sekitar baris 570-590, dan `open()` sekitar baris 191-205)
- Modify: `src/disputes/disputes.module.ts` (tambah `OrderInvoice` ke `forFeature`)

**Interfaces:**
- Consumes: `OrderInvoice`/`InvoiceStatus` (Task 1), `nilaiTagihanBeku` (Task 5), `nilaiAkhirPesanan` (`src/orders/order-fee.util.ts`), `OrderDispute`/`DisputeStatus`.
- Produces:
  - `sinkronkanTagihan(em: EntityManager, order: Order): Promise<OrderInvoice | null>`
  - `assertSengketaMasihBoleh(em: EntityManager, orderId: string): Promise<void>`

`sinkronkanTagihan` dipanggil dari `resolve()` setelah `hitungUlangBiayaLayanan(ctx.order)` yang sudah ada. Perilakunya:
- Tidak ada tagihan → `null` (pesanan masih `dikirim`, belum pernah selesai).
- `nilaiTagihanBeku(invoice.linkAttempt)` → jangan ubah apa pun, kembalikan apa adanya.
- Selain itu → hitung ulang `goodsAmount`/`feeAmount`/`totalAmount`, dan kalau tidak ada lagi sengketa belum selesai, naikkan `DITAHAN` → `MENUNGGU_PEMBAYARAN`.

`assertSengketaMasihBoleh` dipanggil di `open()` setelah pemeriksaan `DISPUTABLE_ORDER_STATUSES` yang sudah ada. Melempar `BadRequestException` kalau tagihan pesanan itu sudah `linkAttempt > 0`, dengan pesan: `'Tagihan pesanan ini sudah diterbitkan, jadi sengketa tidak bisa diajukan lagi. Ajukan sengketa sebelum meminta kode pembayaran.'` Alasannya: QRIS yang sudah terbit tidak bisa dicabut, sehingga nilainya harus beku.

Keduanya berjalan di dalam `mutate()`/transaksi `open()` yang sudah memegang lock. **Urutan lock global wajib: sengketa → pesanan → tagihan.** Jangan sekali-kali mengunci tagihan sebelum pesanan, kalau tidak handler webhook (yang mengunci pesanan lalu tagihan) akan deadlock dengan penyelesaian sengketa.

- [ ] **Step 1: Implementasi kedua fungsi** dengan komentar yang menyebut urutan lock wajib dan alasan pembekuan.

- [ ] **Step 2: Sambungkan ke `resolve()` dan `open()`**, lalu tambah `OrderInvoice` ke `forFeature` di `disputes.module.ts`.

- [ ] **Step 3: Verifikasi tipe, lint, dan baseline tes**

Run: `pnpm build && npx eslint src/payments/sync-invoice.util.ts src/disputes/disputes.service.ts && pnpm test 2>&1 | grep -E "Test Suites|Tests:"`
Expected: build selesai, eslint tanpa keluaran, kegagalan tidak melebihi baseline.

- [ ] **Step 4: Commit**

```bash
git add src/payments/sync-invoice.util.ts src/disputes/disputes.service.ts src/disputes/disputes.module.ts
git commit -m "feat(payments): tagihan ikut putusan sengketa, dan beku setelah link terbit"
```

---

## Task 10: Blokir pesanan baru saat menunggak

**Files:**
- Create: `src/payments/assert-no-overdue-invoice.util.ts`
- Modify: `src/orders/orders.service.ts` (`createInTransaction`, **sebelum** `em.findOne(Product, ..., PESSIMISTIC_WRITE)` sekitar baris 262)
- Modify: `src/permintaan/penawaran.service.ts` (`select()`, sebelum lock permintaan)
- Modify: `src/permintaan/permintaan.service.ts` (`create()`, setelah `requireCallerKitchen`)
- Modify: `src/permintaan/permintaan.module.ts` (tambah `OrderInvoice` ke `forFeature`)

**Interfaces:**
- Consumes: `OrderInvoice`/`InvoiceStatus` (Task 1), `tagihanTertunggak` (Task 5).
- Produces: `assertTidakAdaTunggakan(em: EntityManager, kitchenId: string, now?: Date): Promise<void>`.

Melempar `ConflictException` yang menyebut jumlah tagihan tertunggak dan total nilainya, mis. `'Dapur Anda punya 2 tagihan jatuh tempo senilai Rp 1.050.000. Lunasi dulu sebelum membuat pesanan baru.'`

Dipasang di **tiga** gerbang:
1. `createInTransaction` — **sebelum** lock produk, supaya dapur terblokir tidak mengunci baris produk yang ramai.
2. `PenawaranService.select()`.
3. `PermintaanService.create()` — kalau terlewat, dapur terblokir masih bisa memasang tender, tengkulak membuang tenaga menawar, lalu pemilihan gagal di ujung.

**JANGAN** pasang di `complete()`, `disputes.open()`, atau transisi tengkulak mana pun — memblokir `complete()` membuat utang mustahil dilunasi, karena tagihan berikutnya baru ada setelah pesanan selesai. Tulis larangan ini sebagai komentar di `complete()`.

Pemeriksaan ini memakai `em.find` **tanpa lock**: satu race yang lolos tidak berbahaya, sedangkan mengambil lock di sini menambah urutan penguncian keempat dan berisiko deadlock. `ConflictException` lolos bersih melalui retry loop nomor pesanan karena bukan `UniqueConstraintViolationException`.

- [ ] **Step 1: Implementasi `assertTidakAdaTunggakan`** dengan komentar "tanpa lock, dan alasannya".

- [ ] **Step 2: Pasang di tiga gerbang**, plus komentar larangan di `complete()`.

- [ ] **Step 3: Verifikasi tipe, lint, dan baseline tes**

Run: `pnpm build && npx eslint src/payments/assert-no-overdue-invoice.util.ts src/orders/orders.service.ts src/permintaan && pnpm test 2>&1 | grep -E "Test Suites|Tests:"`
Expected: build selesai, eslint tanpa keluaran, kegagalan tidak melebihi baseline.

- [ ] **Step 4: Commit**

```bash
git add src/payments/assert-no-overdue-invoice.util.ts src/orders/orders.service.ts src/permintaan
git commit -m "feat(payments): blokir pesanan dan permintaan baru saat dapur menunggak"
```

---

## Task 11: Notifikasi tagihan

**Files:**
- Modify: `src/enum/notification-type.enum.ts` (tambah 3 anggota)
- Modify: `src/notifications/notifications.service.ts` (tambah satu metode di sebelah `notifyStockLow`)
- Create: `src/database/migrations/Migration20261101090000_notification_tagihan.ts`

**Interfaces:**
- Produces: `NotificationType.TAGIHAN_DITERBITKAN = 'tagihan_diterbitkan'`, `TAGIHAN_LUNAS = 'tagihan_lunas'`, `TAGIHAN_JATUH_TEMPO = 'tagihan_jatuh_tempo'`. Dan `notifyTagihan(em: EntityManager, order: Order, actorUserId: string, content: { type: NotificationType; title: string; message: string }): Promise<void>`.

Ikuti kontrak metode tulis yang sudah ada: `em` sebagai argumen pertama, **tidak flush** (pemanggil yang flush), penerima dari `kitchenUserIds(ctx.kitchen)` (Kepala Dapur + semua Akuntan Dapur). Pelaku aksi otomatis dikecualikan oleh `createFor`.

`Notification` hanya punya slot relasi `order` dan `product`, jadi notifikasi tagihan menggantung di `order` — detail pesanan karenanya harus memuat tagihannya untuk peran dapur (Task 12).

Migration melebarkan enum MySQL `notification.type`. Ikuti `Migration20261028120000_order_dispute.ts:27` **persis**: `up()` mendaftar ulang **semua** nilai (13 yang sudah ada + 3 baru), `down()` menghapus baris bertipe baru dulu (`delete from notification where type like 'tagihan_%'`) lalu menyempitkan enum kembali ke 13 nilai.

13 nilai yang sudah ada, berurutan: `pesanan_baru`, `pesanan_diproses`, `pesanan_ditolak`, `pesanan_dikirim`, `pesanan_selesai`, `stok_habis`, `stok_menipis`, `sengketa_dibuka`, `sengketa_pesan`, `sengketa_usulan`, `sengketa_usulan_ditolak`, `sengketa_eskalasi`, `sengketa_selesai`.

- [ ] **Step 1: Tambah 3 anggota enum.**

- [ ] **Step 2: Tambah `notifyTagihan`** di `notifications.service.ts`.

- [ ] **Step 3: Tulis migration pelebaran enum.** JANGAN jalankan.

- [ ] **Step 4: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/enum/notification-type.enum.ts src/notifications/notifications.service.ts src/database/migrations/Migration20261101090000_notification_tagihan.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 5: Commit**

```bash
git add src/enum/notification-type.enum.ts src/notifications/notifications.service.ts src/database/migrations/Migration20261101090000_notification_tagihan.ts
git commit -m "feat(payments): jenis notifikasi tagihan"
```

---

## Task 12: Service, controller, dan endpoint webhook

**Files:**
- Create: `src/payments/dto/payments.dto.ts`
- Create: `src/payments/payments.service.ts`
- Create: `src/payments/payments.controller.ts`
- Create: `src/payments/payments.module.ts`
- Modify: `src/app.module.ts` (impor relatif `./payments/payments.module`, tambah setelah `BiayaLayananModule`)

**Interfaces:**
- Consumes: semua util Task 2-5, `SumopodClient` (Task 7), `notifyTagihan` (Task 11), `OrderInvoice`/`PaymentWebhookEvent`/`InvoiceStatus` (Task 1), `requireCallerKitchen`, `paginate`, `PaginationDto`.
- Produces: `PaymentsService` dengan `findAll`, `findOne`, `terbitkanLink`, `batalkan`, `tanganiWebhook`. Diekspor dari modul (Task 15 memakainya).

**Endpoint:**

| Method & path | Peran | Keterangan |
|---|---|---|
| `POST /api/billing/webhook/sumopod` | publik | **tanpa** `JwtAuthGuard`; `@UseGuards(ThrottlerGuard)`. Prefix `api/billing` literal — aplikasi tidak memakai setGlobalPrefix. |
| `GET /payments/tagihan` | `AKUNTAN_DAPUR`, `KEPALA_DAPUR`, `ADMIN` | dapur dibatasi `requireCallerKitchen`; ADMIN melihat semua, filter `kitchenId`/`status` |
| `GET /payments/tagihan/:invoiceId` | sama | dengan cek kepemilikan; dapur yang bukan pemilik dapat `NotFoundException` |
| `POST /payments/tagihan/:invoiceId/link` | `AKUNTAN_DAPUR` | terbitkan/perbarui link QRIS |
| `PATCH /payments/tagihan/:invoiceId/batal` | `ADMIN` | |

Rute `webhook` dan `tagihan` statis, jadi tidak bentrok dengan `:invoiceId`. Tidak ada global prefix di aplikasi ini — path persis seperti tertulis.

**`terbitkanLink(caller, invoiceId)`** — urutannya penting:
1. Baca tagihan + cek kepemilikan dapur.
2. `bolehTerbitkanLink(invoice.status)` false → `ConflictException` dengan pesan sesuai statusnya (ditahan: masih ada sengketa; lunas: sudah dibayar; batal: sudah dibatalkan).
3. `invoice.totalAmount <= 0` → `ConflictException('Tagihan ini bernilai 0, tidak perlu dibayar')` (Review Focus #4).
4. Panggil `sumopodClient.buatPembayaran({ orderId: gatewayOrderId(invoice.invoiceNumber, invoice.linkAttempt + 1), amount: invoice.totalAmount })` — **di luar transaksi**.
5. Hanya setelah gateway berhasil: transaksi pendek yang menaikkan `linkAttempt` dan menyimpan `gatewayPaymentId`/`gatewayOrderId`/`paymentUrl`/`paymentCode`/`paymentCodeType`/`paymentChannelUsed`/`linkExpiresAt`/`gatewayFee`/`netAmount`, lalu `notifyTagihan` tipe `TAGIHAN_DITERBITKAN`.

Kalau gateway gagal, `linkAttempt` **tidak** naik dan tidak ada yang tersimpan, sehingga permintaan bisa langsung diulang (Review Focus #6). Pakai `bolehTagihkan(invoice.status, invoice.totalAmount)` dari Task 5 untuk langkah 2 dan 3 sekaligus.

**`batalkan(invoiceId, dto)`** — hanya `ADMIN`. Menyetel `status = BATAL` dan menyimpan `dto.reason` ke kolom `cancelReason`. Ditolak dengan `ConflictException` kalau tagihan sudah `LUNAS` (uang sudah masuk; pembatalan butuh refund yang di luar lingkup) atau sudah `BATAL`. Tagihan `BATAL` tidak pernah tertunggak, jadi endpoint ini sekaligus jalan keluar Superadmin untuk tagihan yang salah terbit.

**`tanganiWebhook(rawBody: Buffer, headers: Record<string, string | undefined>)`** — urutannya juga penting:
1. `verifikasiWebhook(rawBody.toString('utf8'), ...)` dari header mentah. Gagal → `UnauthorizedException`. **Jangan sisipkan baris event** untuk payload yang gagal verifikasi, kalau tidak tabelnya terisi sampah. 401 membuat Svix retry dengan backoff — itu perilaku yang benar untuk secret yang salah konfigurasi.
2. `JSON.parse` dari buffer, bukan dari DTO: `ValidationPipe({ whitelist: true })` global akan membuang field gateway yang tidak dideklarasikan.
3. Sisipkan `PaymentWebhookEvent` dengan `externalId = kunciIdempotensi(...)` lalu flush. `UniqueConstraintViolationException` → kiriman ganda, langsung balas sukses tanpa efek (Review Focus #3).
4. Cari tagihan via `data.order_id` — ⚠ **field pesanan ada di `data.order_id`, bukan di level atas**. `order_id` yang dikirim gateway berbentuk `INV-2610-001-1`, jadi cocokkan pada kolom `gatewayOrderId`, dengan fallback memotong sufiks `-N` untuk mencocokkan `invoiceNumber`. Tidak ketemu → catat `error` di baris event, balas **sukses** (Review Focus #1).
5. `putuskanEvent(...)` lalu terapkan di satu transaksi: urutan lock **pesanan dulu, lalu tagihan**.
   - `lunasi` → `status = LUNAS`, `paidAt = data.paid_at`, `paidAmount = data.amount`, `gatewayFee = data.fee`, `netAmount = data.net_amount`, `settledAt = data.settled_at`, `needsReview = perluTinjau`, `notifyTagihan` tipe `TAGIHAN_LUNAS`.
   - `lepas_link` → kosongkan `gatewayPaymentId`/`paymentUrl`/`linkExpiresAt`, status **tidak** berubah.
   - `abaikan` → simpan alasannya di baris event.
   - Selalu perbarui `lastEventAt` dan `processedAt`.
6. Balas `{ received: true }`.

**Batas waktu balasan 10 detik** menurut dokumentasi: handler harus ringan — satu verifikasi, satu insert, satu transaksi pendek, tanpa panggilan keluar. Pembungkus `ResponseInterceptor` global (`{status, message, data}`) **bukan masalah**: gateway hanya memeriksa kode 2xx.

Controller webhook membaca `@Req() req: RawBodyRequest<Request>` → `req.rawBody` (tersedia karena Task 6).

- [ ] **Step 1: Tulis DTO** — `ListTagihanQueryDto extends PaginationDto` dengan `status?` (`@IsEnum(InvoiceStatus)`) dan `kitchenId?` (`@IsUUID`), serta `BatalkanTagihanDto` dengan `reason?` string opsional.

- [ ] **Step 2: Implementasi `PaymentsService`** dengan mapper privat `toResponse()` yang mengembalikan field eksplisit (entity tidak pernah dikembalikan mentah), termasuk `orderId` dan `orderNumber`.

- [ ] **Step 3: Implementasi controller dan module**, lalu daftarkan di `src/app.module.ts`.

- [ ] **Step 4: Sertakan tagihan di detail pesanan untuk peran dapur.** `Notification` hanya punya slot relasi `order`, jadi notifikasi tagihan menaut ke detail pesanan — detail itu harus memuat tagihannya, kalau tidak notifikasinya menuntun ke halaman yang tidak menyebut tagihan sama sekali. Di `OrdersService.findOne`, saat `isDapur` bernilai true, tambahkan field `tagihan` berisi `{ id, invoiceNumber, status, totalAmount, dueAt, paymentUrl, linkExpiresAt }` atau `null`. `OrdersModule` sudah punya `OrderInvoice` di `forFeature` sejak Task 8, jadi baca langsung lewat `em` — jangan impor `PaymentsModule` (akan membuat siklus modul). Pastikan field ini **tidak** muncul untuk peran tengkulak, sama seperti field biaya layanan.

- [ ] **Step 5: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/payments/payments.service.ts src/payments/payments.controller.ts src/payments/payments.module.ts src/payments/dto src/app.module.ts src/orders/orders.service.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 6: Verifikasi perilaku tepi secara manual.** Butuh migration sudah dijalankan pemilik repo. Tulis skrip sekali pakai di direktori scratchpad (bukan di repo) yang menghitung tanda tangan Svix dari `PAYMENT_WEBHOOK_SECRET` lalu `POST` ke `http://localhost:3000/api/billing/webhook/sumopod`. Pastikan keempat hal ini:
  - tanda tangan salah → **401**
  - `svix-id` sama dikirim dua kali → **200** keduanya, tagihan hanya berubah sekali
  - `payment.expired` setelah `lunas` → **200**, status tetap `lunas`
  - `data.order_id` yang tidak dikenal → **200**, baris event tercatat dengan `error` terisi
  - `POST /payments/tagihan/:id/link` pada tagihan bernilai 0 → **409**, dan tidak ada permintaan yang dikirim ke gateway
  - matikan jaringan atau arahkan `PAYMENT_BASE_URL` ke host mati, lalu `POST .../link` → **503**, dan `linkAttempt` tetap 0 sehingga percobaan ulang berhasil setelah dipulihkan

- [ ] **Step 7: Commit**

```bash
git add src/payments src/app.module.ts
git commit -m "feat(payments): endpoint tagihan dan webhook pembayaran Sumopod"
```

---

## Task 13: Migration Fase 2

**Files:**
- Create: `src/database/migrations/Migration20261101100000_order_invoice.ts`

Buat tabel `order_invoice` dan `payment_webhook_event`. Ikuti bentuk `Migration20261028120000_order_dispute.ts`: urutan kolom `id varchar(36)`, `created_at datetime`, `updated_at datetime`, kolom bisnis, `primary key (id)`, `default character set utf8mb4 engine = InnoDB`; index dan foreign key sebagai pernyataan `alter table` terpisah. Uang `numeric(15,2)`.

Index: `order_invoice` unique pada `order_id` dan `invoice_number`, index pada `(kitchen_id, status)` dan `(status, due_at)`, index pada `gateway_order_id`. `payment_webhook_event` unique pada `external_id`, index pada `invoice_id`.

Foreign key: `order_invoice.order_id → orders(id) on delete cascade`, `order_invoice.kitchen_id → kitchen(id) on delete cascade`, `payment_webhook_event.invoice_id → order_invoice(id) on delete set null`.

`down()` membalik: drop foreign key, drop index, drop kedua tabel (`payment_webhook_event` dulu karena mereferensi `order_invoice`).

- [ ] **Step 1: Tulis migration.** Ingat `addSql()` hanya menerima satu argumen — tidak ada parameter binding.

- [ ] **Step 2: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/database/migrations/Migration20261101100000_order_invoice.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 3: Serahkan ke pemilik repo.** JANGAN jalankan `pnpm migration:up`. Laporkan bahwa dua migration menunggu dijalankan (`Migration20261101090000_notification_tagihan`, `Migration20261101100000_order_invoice`) dan alur manual tidak bisa diuji sebelum itu.

- [ ] **Step 4: Commit**

```bash
git add src/database/migrations/Migration20261101100000_order_invoice.ts
git commit -m "feat(payments): migration tabel tagihan dan log event webhook"
```

---

## Task 14: Notifikasi jatuh tempo (lazy sweep)

**Files:**
- Create: `src/payments/overdue-sweep.util.ts`
- Modify: `src/payments/payments.service.ts` (panggil di awal `findAll`)
- Modify: `src/orders/orders.service.ts` (panggil di awal `findAll`)

**Interfaces:**
- Consumes: `OrderInvoice`/`InvoiceStatus` (Task 1), `notifyTagihan` (Task 11).
- Produces: `sweepTagihanJatuhTempo(em: EntityManager, now?: Date): Promise<number>` — mengembalikan jumlah notifikasi yang dibuat.

Repo **tidak punya `@nestjs/schedule`** dan tidak ada cron. Satu-satunya pola waktu yang sudah mapan adalah lazy sweep `expireOverduePermintaan` (`src/permintaan/tender.util.ts:43-62`) yang dipanggil di awal 7 handler. Ikuti pola itu.

Cari tagihan `status = MENUNGGU_PEMBAYARAN AND due_at < now AND overdue_notified_at IS NULL`, kirim `notifyTagihan` tipe `TAGIHAN_JATUH_TEMPO`, lalu set `overdue_notified_at` supaya hanya terkirim sekali per tagihan. Status tagihan **tidak** berubah — jatuh tempo diturunkan, bukan disimpan (Koreksi Desain #1).

- [ ] **Step 1: Implementasi `sweepTagihanJatuhTempo`** dengan komentar yang menyebut kenapa lazy sweep dan bukan scheduler.

- [ ] **Step 2: Panggil di awal `PaymentsService.findAll` dan `OrdersService.findAll`.**

- [ ] **Step 3: Verifikasi tipe, lint, dan baseline tes**

Run: `pnpm build && npx eslint src/payments/overdue-sweep.util.ts src/payments/payments.service.ts src/orders/orders.service.ts && pnpm test 2>&1 | grep -E "Test Suites|Tests:"`
Expected: build selesai, eslint tanpa keluaran, kegagalan tidak melebihi baseline.

- [ ] **Step 4: Commit**

```bash
git add src/payments/overdue-sweep.util.ts src/payments/payments.service.ts src/orders/orders.service.ts
git commit -m "feat(payments): notifikasi tagihan jatuh tempo tanpa penjadwal"
```

---

# FASE 3 — Catatan setoran ke tengkulak (manual)

Hanya pembukuan. Tidak ada integrasi payout, tidak ada kolom rekening di `tengkulak`, tidak ada panggilan HTTP. Dokumentasi Sumopod memang tidak menyediakan endpoint disbursement; penarikan dana dilakukan Superadmin dari dashboard Sumopod, dan transfer ke tengkulak di luar sistem.

## Task 15: Entity setoran dan pembuatannya saat tagihan lunas

**Files:**
- Create: `src/enum/setoran-status.enum.ts`
- Create: `src/payments/entities/setoran-tengkulak.entity.ts`
- Create: `src/payments/create-setoran.util.ts`
- Modify: `src/payments/payments.service.ts` (`tanganiWebhook`, cabang `lunasi`)
- Modify: `src/payments/payments.module.ts` (tambah entity ke `forFeature`)
- Create: `src/database/migrations/Migration20261101110000_setoran_tengkulak.ts`

**Interfaces:**
- Produces: `SetoranStatus` dengan `MENUNGGU='menunggu'`, `SUDAH_DITRANSFER='sudah_ditransfer'`. `SetoranTengkulak` (tabel `setoran_tengkulak`). `catatSetoran(em: EntityManager, invoice: OrderInvoice, order: Order): Promise<SetoranTengkulak | null>`.

Kolom: `invoice` m2o **unique** `deleteRule('cascade')` ref, `tengkulak` m2o ref, `amount` decimal(15,2), `status` enum default `MENUNGGU`, `settledAt` nullable, `settledBy` m2o `User` nullable `deleteRule('set null')` ref, `note` text nullable. Index `['status', 'createdAt']` dan `['tengkulak', 'status']`.

`amount = invoice.goodsAmount` — nilai itu sudah beku sejak link diterbitkan, jadi kebal terhadap perubahan apa pun di hilir. Bukan `totalAmount`: biaya layanan milik platform, bukan tengkulak.

Dibuat **di transaksi yang sama** dengan penulisan `LUNAS`. Idempoten lewat unique `invoice_id`, jadi event yang entah bagaimana lolos dedupe tetap tidak bisa menyisipkan dua baris. **Lewati kalau `amount <= 0`** (kasus pesanan diterima 0 unit) — tidak ada yang perlu ditransfer (Review Focus #4).

Nama tabel `setoran_tengkulak` dipilih karena semua tabel bisnis lain di repo ini berbahasa Indonesia.

- [ ] **Step 1: Tulis enum dan entity.**

- [ ] **Step 2: Implementasi `catatSetoran`** dengan komentar kenapa `goodsAmount` dan kenapa dilewati saat 0.

- [ ] **Step 3: Panggil dari cabang `lunasi` di `tanganiWebhook`**, di dalam transaksi yang sama.

- [ ] **Step 4: Tulis migration.** JANGAN jalankan.

- [ ] **Step 5: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/enum/setoran-status.enum.ts src/payments/entities src/payments/create-setoran.util.ts src/payments/payments.service.ts src/database/migrations/Migration20261101110000_setoran_tengkulak.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 6: Commit**

```bash
git add src/enum/setoran-status.enum.ts src/payments/entities src/payments/create-setoran.util.ts src/payments/payments.service.ts src/payments/payments.module.ts src/database/migrations/Migration20261101110000_setoran_tengkulak.ts
git commit -m "feat(setoran): catatan kewajiban setoran ke tengkulak saat tagihan lunas"
```

---

## Task 16: Endpoint setoran Superadmin

**Files:**
- Create: `src/payments/setoran.service.ts`
- Create: `src/payments/dto/setoran.dto.ts`
- Modify: `src/payments/payments.controller.ts` (tambah dua route)
- Modify: `src/payments/payments.module.ts` (tambah provider)

**Interfaces:**
- Consumes: `SetoranTengkulak`/`SetoranStatus` (Task 15), `paginate`, `PaginationDto`.
- Produces: `SetoranService` dengan `findAll(query)` dan `tandaiTransfer(caller, setoranId, dto)`.

| Method & path | Peran |
|---|---|
| `GET /payments/setoran` | `ADMIN` |
| `PATCH /payments/setoran/:setoranId/tandai-transfer` | `ADMIN` |

`GET` paginated dengan filter `status?`, `tengkulakId?`, `startDate?`, `endDate?` (validasi format `@Matches(/^\d{4}-\d{2}-\d{2}$/)` + `@IsDateString()` seperti `src/dashboard/dto/dashboard-query.dto.ts`; perbandingan silang di service). Respons menyertakan ringkasan `{ totalMenunggu, totalSudahDitransfer }`.

`tandaiTransfer` menyetel `status = SUDAH_DITRANSFER`, `settledAt = new Date()`, `settledBy = caller.userId`, dan `note` kalau diisi. **Idempoten:** kalau sudah `SUDAH_DITRANSFER` → `ConflictException('Setoran ini sudah ditandai sudah ditransfer')`.

Rute `setoran` statis dan harus dideklarasikan sebelum route ber-`:param` apa pun yang bisa menangkapnya.

- [ ] **Step 1: Tulis DTO** — `ListSetoranQueryDto extends PaginationDto` dan `TandaiTransferDto` dengan `note?` (`@MaxLength(500)`).

- [ ] **Step 2: Implementasi `SetoranService`** dengan mapper privat `toResponse()` yang menyertakan `tengkulakName`, `invoiceNumber`, dan `orderNumber`.

- [ ] **Step 3: Tambah dua route di controller** dan provider di module.

- [ ] **Step 4: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/payments/setoran.service.ts src/payments/dto src/payments/payments.controller.ts src/payments/payments.module.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 5: Verifikasi manual.** Setelah migration dijalankan pemilik repo: `GET /payments/setoran` sebagai Superadmin, lalu `PATCH .../tandai-transfer` dua kali — yang kedua harus **409**.

- [ ] **Step 6: Commit**

```bash
git add src/payments
git commit -m "feat(setoran): endpoint Superadmin untuk menandai setoran sudah ditransfer"
```

---

## Task 17: Laporan pendapatan bruto, biaya gateway, dan neto

**Files:**
- Modify: `src/biaya-layanan/pendapatan.service.ts`
- Modify: `src/biaya-layanan/biaya-layanan.module.ts` (kalau butuh entity baru di `forFeature` — service ini memakai `EntityManager` + SQL mentah, jadi mungkin tidak perlu)

**Interfaces:**
- Consumes: tabel `order_invoice` dan `setoran_tengkulak` (SQL mentah, tanpa impor entity).
- Produces: respons `ringkasan()` bertambah `total.biayaGateway`, `total.marginPlatform`, `total.terutangKeTengkulak`, `total.sudahDitransfer`, dan field yang sama per dapur.

Tanpa ini Superadmin melihat `SUM(fee_amount)` sebagai pendapatan, padahal gateway memungut 0,7% + Rp 300 — melebih-lebihkan sekitar 30%. Pesanan Rp 1.000.000: biaya layanan 25.000, biaya gateway 7.475, margin sebenarnya **17.525**.

Dua agregat tambahan, keduanya dalam batas periode yang sama (`[period.from, period.to)`), dijalankan bersama yang sudah ada lewat `Promise.all`:
1. `order_invoice` di-join ke `orders`, dibatasi `oi.status = 'lunas'`, mengambil `SUM(oi.gateway_fee)` dan `SUM(oi.net_amount)`.
2. `setoran_tengkulak` di-join ke `order_invoice`, mengambil `SUM(amount)` dipisah per `status`.

⚠ `gateway_fee` hanya terisi untuk tagihan yang sudah lunas, jadi respons harus membedakan **"ditagih"** (`SUM(fee_amount)` dari pesanan selesai) dari **"terealisasi"** (`SUM(fee_amount) - SUM(gateway_fee)` dari tagihan lunas). Jangan campur keduanya dalam satu angka.

Ikuti gaya yang sudah ada di berkas ini: helper privat `query<T>(sql, params)` di atas `em.getConnection().execute()`, placeholder `?` untuk semua nilai, hanya identifier dari union tertutup yang diinterpolasi, `type Numeric = number | string | null` lalu `Number()` saat keluar, `CONVERT_TZ(..., '+00:00', '+07:00')` untuk WIB. Tetap agregat saja — tanpa identitas pesanan (AC #7).

- [ ] **Step 1: Tambah kedua agregat** dan satukan hasilnya ke respons.

- [ ] **Step 2: Verifikasi tipe dan lint**

Run: `pnpm build && npx eslint src/biaya-layanan/pendapatan.service.ts`
Expected: build selesai, eslint tanpa keluaran.

- [ ] **Step 3: Verifikasi manual.** `GET /biaya-layanan/pendapatan?startDate=...&endDate=...` sebagai Superadmin: pastikan `biayaGateway` dan `marginPlatform` muncul, `marginPlatform` < biaya layanan yang ditagih, dan tidak ada identitas pesanan di respons.

- [ ] **Step 4: Commit**

```bash
git add src/biaya-layanan/pendapatan.service.ts
git commit -m "feat(biaya-layanan): laporan pendapatan memisahkan bruto, biaya gateway, dan neto"
```

---

## Setelah semua task

1. **Minta pemilik repo menjalankan migration:** `pnpm migration:up`. Tiga migration menunggu: `Migration20261101090000_notification_tagihan`, `Migration20261101100000_order_invoice`, `Migration20261101110000_setoran_tengkulak`.
2. **Alur manual lengkap**, setelah migration jalan, sebagai Akuntan Dapur kecuali disebut lain:
   - Buat pesanan → terima (tengkulak) → kirim (tengkulak) → selesaikan dengan `receivedQuantity` kurang dari jumlah pesanan. Periksa tagihan lahir berstatus `menunggu_pembayaran`, `goodsAmount` = harga satuan × jumlah diterima, `feeAmount` sesuai tarif beku.
   - Ulangi, tapi buka sengketa sebelum menyelesaikan. Tagihan harus lahir `ditahan`. Selesaikan sengketa dengan koreksi nilai → tagihan ikut turun **dan** berubah jadi `menunggu_pembayaran`.
   - `POST /payments/tagihan/:id/link` → dapat `paymentUrl`. Coba buka sengketa baru pada pesanan itu → **400**.
   - Set `due_at` sebuah tagihan `menunggu_pembayaran` ke masa lalu lewat SQL, lalu coba `POST /orders`, pemilihan penawaran tender, **dan** `POST /permintaan` → ketiganya **409**. Lalu coba `PATCH /orders/:id/complete` pada pesanan lain → harus **tetap berhasil**.
   - Tagihan `ditahan` yang lewat jatuh tempo → **tidak** memblokir.
   - Sebagai Superadmin: `GET /biaya-layanan/pendapatan` menampilkan bruto/gateway/neto; `GET /payments/setoran` menampilkan kewajiban; `PATCH .../tandai-transfer` dua kali → yang kedua **409**.
3. **Laporkan jujur:** jumlah tes yang lolos dan gagal dibanding baseline (17 suite / 2 tes), berkas mana yang eslint-nya bersih, dan langkah manual mana yang **belum** dijalankan karena butuh kredensial Sumopod atau database.
4. **Kartu Trello** masih perlu direvisi oleh pemilik repo: AC #4 dan QA #3 menulis biaya harus "terlihat pada keranjang serta detail pesanan dapur", padahal keputusan yang dipilih adalah harga katalog bruto tanpa rincian.
