# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Apa ini

Backend **PanenHub** — rantai pasok bahan pangan antara **dapur** (dapur umum / MBG) dan **tengkulak** (penyedia bahan). Proyek kuliah DTPL Tim 02, dikerjakan per sprint berdasarkan kartu Trello di board `2026-DTPL-A-Tim02-PanenHub`.

⚠️ **`README.md` adalah README boilerplate template asalnya, bukan dokumen PanenHub.** Beberapa bagiannya sudah tidak akurat: ia menyarankan `migration:create` untuk membuat migration (repo ini menulisnya manual), menyebut seeder membuat `demo@example.com` (sebenarnya `admin@mail.com` / `DtplBangetzz`), dan merujuk `spec.md` yang tidak ada. Pakai `ARCHITECTURE.md` untuk gambaran sistem.

Bahasa: **komentar kode, pesan error, nama tes, dan teks yang terlihat pengguna semuanya bahasa Indonesia.** Nama tabel dan kolom domain juga Indonesia (`permintaan`, `penawaran`, `order_dispute`, `biaya_layanan_rule`). Nama fungsi dan tipe bahasa Inggris. Ikuti berkas sekitarnya.

## Perintah

```bash
pnpm install
pnpm start:dev                  # watch mode, http://localhost:3000, Swagger di /docs
pnpm build                      # nest build — satu-satunya pemeriksaan tipe menyeluruh di repo ini
pnpm test                       # unit test (jest, rootDir=src, testRegex .*\.spec\.ts$)
pnpm test src/orders            # satu direktori
pnpm test src/orders/order-fee.util.spec.ts          # satu berkas
pnpm test -- -t "nama tes"      # satu tes berdasarkan namanya
pnpm test:e2e                   # butuh database jalan & ter-migrate
```

### Tiga perintah yang perlu kehati-hatian

**`pnpm lint` adalah `eslint --fix`.** Sekali jalan ia memformat ulang **~40 berkas yang tidak kamu sentuh** (repo punya ~1000 pelanggaran lama), mengotori diff. Jangan jalankan. Lint berkas yang kamu ubah saja:

```bash
npx eslint src/path/yang/kamu/ubah.ts        # tanpa --fix
```

**`pnpm migration:up` / `migration:create` — serahkan ke pemilik repo, jangan jalankan sendiri.** Tulis berkas migration-nya, lalu minta dia menjalankannya dan konfirmasi.

**`pnpm test` sudah merah sebelum perubahan apa pun.** Baseline per 2026-11-02: `Test Suites: 17 failed, 15 passed` / `Tests: 2 failed, 164 passed`. Jangan pernah mengklaim "semua tes hijau" — klaim yang benar adalah *"spec baru lolos dan jumlah kegagalan tidak melebihi baseline"*. Ukur ulang baseline-nya kalau ragu.

## Batasan yang membentuk cara kerja di repo ini

### Tes hanya mungkin untuk fungsi murni

MikroORM 7 adalah **ESM murni** (`"type": "module"`, tanpa build CJS) sementara jest berjalan CommonJS lewat ts-jest. Akibatnya **setiap spec yang mengimpor `@mikro-orm/core`, langsung maupun transitif lewat entity atau service, gagal parse** dengan `SyntaxError: Unexpected token 'export'`. Itulah 17 suite yang gagal di baseline.

Konsekuensi praktisnya: **taruh logika keputusan di `*.util.ts` yang tidak mengimpor entity atau `@mikro-orm/core`, dan uji di situ.** Semua suite yang lolos mengikuti pola ini — `src/dashboard/dashboard-period.util.spec.ts`, `src/products/low-stock.util.spec.ts`, `src/permintaan/tender.util.spec.ts`, `src/biaya-layanan/biaya-layanan.util.spec.ts`, `src/orders/order-fee.util.spec.ts`, `src/payments/kredit.util.spec.ts`, `src/payments/setoran-adjust.util.spec.ts`, plus spec validasi DTO.

Service dan controller diverifikasi dengan `pnpm build` + pemeriksaan manual lewat Swagger/curl. Util yang butuh `em` (mis. `requireCallerKitchen`, `resolveBiayaLayanan`) tetap boleh ada — hanya tidak bisa di-unit-test.

### Entity dan migration

- **Entity pakai `defineEntity` + `InferEntity`, bukan dekorator.** Pola: `export const X = defineEntity({ name, tableName, extends: BaseEntity, properties: (p) => ({...}) })` lalu `export type X = InferEntity<typeof X>` — const dan type bernama sama.
- `BaseEntity` (`src/common/base.entity.ts`) memberi `id` uuid v4 (digenerate aplikasi, bukan DB), `createdAt`, `updatedAt`.
- **Penemuan entity lewat glob** `src/**/*.entity.ts` minus `src/common/**` (`src/database/mikro-orm.config.ts`) — berkas baru otomatis terdaftar. Tetap tambahkan ke `MikroOrmModule.forFeature([...])` kalau butuh `@InjectRepository`; lewati kalau hanya memakai `EntityManager`.
- **Uang selalu `p.decimal('number').precision(15).scale(2)`.** MySQL bisa mengembalikannya sebagai **string**, jadi selalu bungkus `Number(...)` saat dibaca. Pembulatan: `Math.round(x * 100) / 100`.
- **Migration ditulis manual**, bukan digenerate. Snapshot (`.snapshot-dtpl.json`) di-gitignore, jadi `migration:create` di clone baru akan mencoba memancarkan seluruh schema. Nama berkas `Migration<YYYYMMDDHHmmss>_<snake_case>.ts`, `override name`, `override up(): void | Promise<void>` dengan `this.addSql(\`raw SQL\`)`.
- ⚠️ **`addSql()` di MikroORM 7 hanya menerima satu argumen** — tidak ada parameter binding, nilai harus di-inline.
- Urutan kolom `create table`: `id varchar(36)`, `created_at datetime`, `updated_at datetime`, kolom bisnis, `primary key (id)`, `default character set utf8mb4 engine = InnoDB`. Index dan foreign key sebagai `alter table` terpisah.
- Menambah anggota enum yang dipakai kolom MySQL butuh migration `modify` yang **mendaftar ulang semua nilai**; `down()` menghapus baris bertipe baru dulu. Contoh: `Migration20261028120000_order_dispute.ts`.
- Properti nullable MikroORM bertipe `T | null | undefined` — tipe util yang menerimanya harus mengakomodasi `undefined`.

### Peran dan otorisasi

**`UserRole.ADMIN` adalah Superadmin.** Tidak ada anggota `SUPERADMIN` di `src/enum/role.enum.ts`. (Yang bernama `DisputeParty.SUPERADMIN` itu pihak sengketa, hal berbeda.) Empat peran: `ADMIN`, `TENGKULAK`, `AKUNTAN_DAPUR`, `KEPALA_DAPUR`.

Tidak ada global auth guard — endpoint publik secara bawaan. Pola per controller:

```ts
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)   // src/auth/guards, src/common/guards
@Roles(UserRole.ADMIN)                 // src/common/decorators/roles.decorator.ts
@Controller('nama-resource')
```

`@CurrentUser()` memberi `AuthenticatedUser { userId, roles }`. **Impor tipenya dengan `import type`** kalau dipakai di signature yang didekorasi — `isolatedModules` + `emitDecoratorMetadata` akan menolak impor biasa (TS1272).

Pembatasan data per peran memakai util, bukan diulang di tiap service:
- `requireCallerKitchen(em, userId)` — `src/common/utils/kitchen-scope.util.ts`
- `getOrCreateTengkulakProfile(em, user)` — `src/common/utils/tengkulak-profile.util.ts`, persist tanpa flush (pemanggil yang flush)
- `scope` bernilai `null` konvensinya berarti "Superadmin, lihat semua"

Ada berkas duplikat: `src/common/current-user.decorator.ts` identik dengan `src/common/decorators/current-user.decorator.ts`. **Pakai yang di `decorators/`** — itu yang diimpor semua kode.

### Yang berlaku global dari `main.ts`

- `ValidationPipe({ whitelist: true, transform: true })` — properti tak dideklarasikan **dibuang**. Untuk payload pihak ketiga (mis. webhook), baca dari body mentah, bukan DTO.
- `ResponseInterceptor` membungkus **semua** respons sukses jadi `{ status, message: 'Success', data }`.
- `GlobalExceptionFilter` → `{ status, message, error, timestamp, path }`.
- **Tidak ada global prefix dan tidak ada versioning** — `@Controller('orders')` berarti `/orders`.
- `ThrottlerModule` terdaftar tapi **bukan** `APP_GUARD`; dipakai manual via `@UseGuards(ThrottlerGuard)`.
- Logger: `private readonly logger = new Logger(X.name)` dari `@nestjs/common`. Tidak ada provider winston yang bisa di-inject (`WinstonModule.forRoot` tidak pernah dipanggil).

### Tidak ada scheduler

Tidak ada `@nestjs/schedule`, tidak ada cron. Pola untuk status berbasis waktu adalah **lazy sweep**: fungsi yang dipanggil di awal handler yang relevan. Contoh `expireOverduePermintaan` di `src/permintaan/tender.util.ts`, dipanggil di awal 7 handler.

### Konvensi CRUD

Tiru `src/master-satuan/` untuk CRUD baru: `@InjectRepository` + `repo.getEntityManager().persist/flush`, mapper privat `toResponse()` (entity **tidak pernah** dikembalikan mentah), `ConflictException` untuk duplikat & "masih dipakai", `BadRequestException` untuk invarian, `normalizeWhitespace()` sebelum cek keunikan nama (dilakukan di JS, case-insensitive), paginasi via `PaginationDto` + `paginate()` dari `src/common/utils/paginate.util.ts`, `UpdateXDto extends PartialType(CreateXDto)` dari **`@nestjs/swagger`**.

Di controller, **deklarasikan rute statis sebelum rute ber-`:param`** — kalau tidak `ParseUUIDPipe` akan menolaknya. `@ApiTags` diimpor tapi tidak pernah dipakai di beberapa controller; jangan ikut menyalin impor mati itu.

### Notifikasi

Metode tulis di `NotificationsService` punya kontrak khusus: **`em` sebagai argumen pertama, dan tidak flush** — pemanggil yang flush, supaya notifikasi ikut commit/rollback bersama transaksi yang memicunya. `createFor()` mengecualikan pelaku aksi. "Memberi tahu dapur" berarti Kepala Dapur + semua Akuntan Dapur. Entity `Notification` hanya punya slot relasi `order` dan `product` — tidak ada kolom tautan generik.

### Agregat dan laporan

Dua gaya hidup berdampingan. Untuk agregat baru, tiru **`src/dashboard/dashboard.service.ts`**: helper privat `query<T>(sql, params)` di atas `em.getConnection().execute()`, SQL snake_case mentah, placeholder `?` untuk semua nilai, **hanya identifier dari union tertutup yang diinterpolasi**, `type Numeric = number | string | null` lalu `Number()` saat keluar, `CONVERT_TZ(..., '+00:00', '+07:00')` untuk WIB, `Promise.all` antar bagian.

Logika periode tanggal sudah ada dan teruji — **pakai ulang `resolvePeriod()` dan `periodBuckets()`** dari `src/dashboard/dashboard-period.util.ts` (default 30 hari, cap 366, batas setengah terbuka `[from, to)` dari tengah malam WIB, auto per-bulan kalau > 62 hari). DTO hanya memvalidasi format (`@Matches(/^\d{4}-\d{2}-\d{2}$/)` + `@IsDateString()`); perbandingan silang di service.

## Arsitektur

Lihat **`ARCHITECTURE.md`** untuk model domain, alur pesanan, model uang, dan peta modul. Hal yang paling sering salah dipahami dan dijelaskan di sana:

- `OrdersService.transition()` adalah **satu-satunya** pintu perubahan status pesanan (lock, cek aktor, cek prasyarat, hook `apply`, log, notifikasi).
- Status pesanan hanya `menunggu, diproses, dikirim, selesai, ditolak`. **Tidak ada `dibatalkan` atau `kedaluwarsa`** — keduanya milik `PermintaanStatus`.
- Nilai akhir pesanan punya satu definisi, lewat `src/orders/order-fee.util.ts`. Kekurangan barang diselesaikan lewat **koreksi sengketa**, dan `totalPrice` ditulis ulang ke jumlah yang benar-benar diterima saat pesanan selesai.
- Tidak ada keranjang, tidak ada baris item pesanan, tidak ada ongkos kirim.

## Rencana kerja yang sedang berjalan

`docs/superpowers/plans/` berisi implementation plan per task yang siap dieksekusi.

⚠️ **`2026-10-31-tagihan-qris-dan-setoran.md` sudah SEBAGIAN TIDAK BERLAKU.** Alur pembayaran sudah dibalik dari pascabayar jadi **prabayar**: tagihan lahir di `accept()` (bukan `complete()`), `ship()` menolak pesanan yang belum lunas, kelebihan bayar jadi saldo kredit dapur (`kitchen_credit_entry`), setoran tengkulak lahir saat pesanan `selesai`, dan pembatasan "sengketa hanya sebelum link terbit" sudah dicabut.

Sebelum menyentuh `src/payments/`, `src/orders/orders.service.ts`, atau `src/disputes/`, baca **`docs/HANDOFF-FRONTEND-prabayar-kredit.md`** dan bagian "Alur uang" di `ARCHITECTURE.md`.

## Frontend

Ada di `../dtpl-frontend` (repo terpisah, React + Vite + Ant Design). Saat mengubah bentuk respons API, periksa pemakaiannya di sana — terutama `src/pages/catalog/CatalogPage.tsx` dan `src/pages/order/`.
