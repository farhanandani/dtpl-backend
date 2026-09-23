<p align="center">Boilerplate NestJS: MikroORM (MySQL) + Swagger + Winston + Users/Auth (JWT + refresh token). Dibuat untuk di-clone berulang kali sebagai starting point project baru.</p>

## Tech Stack

- [NestJS](https://nestjs.com) 11
- [MikroORM](https://mikro-orm.io) v7 (driver MySQL/MariaDB)
- [Swagger](https://docs.nestjs.com/openapi/introduction) (`@nestjs/swagger`) untuk dokumentasi API
- [Winston](https://github.com/winstonjs/winston) (via `nest-winston`) sebagai logger, termasuk request logging
- Auth: `@nestjs/passport` + `@nestjs/jwt`, access token (15 menit) + refresh token (7 hari, rotate & revocable)
- `class-validator` / `class-transformer` untuk validasi DTO

## Prerequisites

- Node.js >= 20
- [pnpm](https://pnpm.io)
- MySQL / MariaDB server (lokal atau remote) yang bisa diakses

## Getting Started

### 1. Clone repo

```bash
git clone https://github.com/farhanandani/template-backend-nestjs.git be-template
cd be-template
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Siapkan database

Bikin database kosong dulu (sesuaikan nama, contoh di bawah pakai `be_template`):

```bash
mysql -u root -p -e "CREATE DATABASE be_template;"
```

### 4. Konfigurasi environment variable

```bash
cp .env.example .env
```

Lalu isi `.env`:

```env
NODE_ENV=development
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=be_template

ACCESS_TOKEN_SECRET=ganti-dengan-random-string-minimal-16-karakter
ACCESS_TOKEN_EXPIRES_IN=15m

REFRESH_TOKEN_SECRET=ganti-dengan-random-string-lain-minimal-16-karakter
REFRESH_TOKEN_EXPIRES_IN=7d

LOG_LEVEL=debug
```

> `ACCESS_TOKEN_SECRET` dan `REFRESH_TOKEN_SECRET` **wajib beda satu sama lain** dan minimal 16 karakter — bisa generate cepat pakai `openssl rand -hex 32`. App akan gagal start dengan pesan jelas kalau ada env var yang kosong/format salah (divalidasi lewat `env.validation.ts`).

### 5. Jalankan migration

Generate migration awal dari schema entity yang ada (khusus dijalankan sekali di awal setup, kalau migration pertama belum pernah dibuat):

```bash
npx mikro-orm migration:create --name=first_migrations
```

Lalu apply migration yang belum di-`up`:

```bash
npx mikro-orm migration:up
```

Ini bakal bikin tabel `user` (dan tabel lain yang nanti ditambah) di database yang udah disiapkan di langkah 3.

### 6. Seed data contoh (opsional, tapi direkomendasikan)

```bash
npx mikro-orm seeder:run
```

Ini bikin satu user contoh yang bisa langsung dipakai buat coba login tanpa perlu register manual dulu:

```
email:    demo@example.com
password: password123
```

Aman dijalankan berkali-kali — seeder cek dulu apakah `demo@example.com` udah ada, kalau udah ada dia skip (nggak bikin duplikat/nggak error).

### 7. Jalankan aplikasi

```bash
# development (watch mode)
pnpm start:dev

# production
pnpm build
pnpm start:prod
```

Setelah jalan:

- API: `http://localhost:3000`
- Swagger docs: `http://localhost:3000/docs`

## Migration & Seeder (MikroORM CLI via `npx`)

```bash
# generate migration baru dari diff schema (dipakai tiap nambah/ubah entity)
npx mikro-orm migration:create --name=nama_migration

# jalankan migration yang belum di-apply
npx mikro-orm migration:up

# rollback migration terakhir
npx mikro-orm migration:down

# jalankan seeder (bikin data contoh, lihat `src/database/seeders/DatabaseSeeder.ts`)
npx mikro-orm seeder:run
```

> Kalau muncul warning `Neither oxc, swc, tsx, jiti nor tsimp found...`, install salah satunya (contoh: `pnpm add -D tsx`) — `@mikro-orm/cli` butuh salah satu TS loader itu buat baca `mikro-orm.config.ts`.

## Menambah Module Baru

Project ini generate module baru pakai `nest g resource <nama>` (flat di `src/<nama>/`, bukan `src/modules/<nama>/`). Setelah generate:

1. Sambungkan entity ke `BaseEntity` (`src/common/base.entity.ts`) lewat `extends`, biar otomatis dapat `id`/`createdAt`/`updatedAt`.
2. Sambungkan module ke MikroORM: tambahkan `MikroOrmModule.forFeature([Entity])` di `imports` module-nya.
3. Ubah DTO hasil generate jadi `class` + `class-validator` kalau nerima request HTTP langsung.
4. Generate migration: `npx mikro-orm migration:create --name=add_<nama>` lalu `npx mikro-orm migration:up`.

Detail lengkap & alasan tiap keputusan desain ada di `spec.md`.

## Testing

```bash
# unit test
pnpm test

# e2e test (butuh database jalan & sudah di-migrate)
pnpm test:e2e

# test coverage
pnpm test:cov
```

## Available Scripts

| Script | Keterangan |
| --- | --- |
| `pnpm start:dev` | Jalankan app mode watch (development) |
| `pnpm build` | Compile ke `dist/` |
| `pnpm start:prod` | Jalankan hasil build (`dist/main.js`) |
| `pnpm lint` | Lint + autofix |
| `pnpm format` | Format pakai Prettier |
| `pnpm test` / `test:watch` / `test:cov` | Unit test |
| `pnpm test:e2e` | E2E test |

## Struktur Project

```
src/
  config/       # ConfigModule + validasi env
  common/       # base entity, filter, interceptor, middleware, decorator, util bersama
  database/     # config MikroORM + migrations + seeders
  users/        # resource users (hasil nest g resource)
  auth/         # login, refresh token, logout
  logger/       # konfigurasi winston
  app.module.ts
  main.ts
```

Alias import: `@App/*` → `src/*` (lihat `tsconfig.json`).

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
