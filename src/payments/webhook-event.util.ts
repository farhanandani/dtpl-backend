import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { hashToken } from '@App/common/utils/hash-token.util';

// Berkas ini sengaja tidak mengimpor entity atau @mikro-orm/core supaya bisa diuji unit:
// MikroORM 7 berformat ESM murni, sementara jest di repo ini berjalan sebagai CommonJS.

// Nama event persis seperti yang dikirim Sumopod.
const EVENT_SELESAI = 'payment.completed';
const EVENT_GAGAL = 'payment.failed';
const EVENT_KEDALUWARSA = 'payment.expired';
const EVENT_UJI = 'payment.test';

const EVENT_DIKENAL: readonly string[] = [
  EVENT_SELESAI,
  EVENT_GAGAL,
  EVENT_KEDALUWARSA,
  EVENT_UJI,
];

// Status yang tidak boleh bergerak lagi: uang sudah masuk, atau tagihan sudah dibatalkan.
const STATUS_FINAL: readonly InvoiceStatus[] = [
  InvoiceStatus.LUNAS,
  InvoiceStatus.BATAL,
];

export type KeputusanEvent =
  | { aksi: 'abaikan'; alasan: string }
  | { aksi: 'lunasi'; perluTinjau: boolean }
  | { aksi: 'lepas_link' };

/**
 * Menentukan apa yang harus dilakukan atas satu kiriman webhook pembayaran.
 *
 * Mesinnya sengaja bergerak satu arah, bukan penugasan status langsung: Sumopod
 * tidak menjamin urutan kiriman, dan tanpa aturan ini sebuah `payment.expired`
 * yang tiba terlambat bisa membalikkan tagihan yang sudah lunas.
 *
 * Tidak menyentuh database dan tidak punya efek samping — pemanggil yang
 * menerapkan hasilnya di dalam transaksi.
 */
export function putuskanEvent(input: {
  eventType: string;
  statusTagihan: InvoiceStatus;
  nominalDibayar: number | null;
  nominalTagihan: number;
  waktuEvent: Date | null;
  waktuEventTerakhir: Date | null;
}): KeputusanEvent {
  if (!EVENT_DIKENAL.includes(input.eventType)) {
    return {
      aksi: 'abaikan',
      alasan: `Jenis event tidak dikenal: ${input.eventType}`,
    };
  }

  if (input.eventType === EVENT_UJI) {
    return {
      aksi: 'abaikan',
      alasan: 'Event uji dari halaman Settings, tidak mengubah tagihan',
    };
  }

  // Kiriman yang tertunda di jaringan bisa tiba setelah kiriman yang lebih baru.
  if (
    input.waktuEvent &&
    input.waktuEventTerakhir &&
    input.waktuEvent.getTime() < input.waktuEventTerakhir.getTime()
  ) {
    return {
      aksi: 'abaikan',
      alasan: 'Event lebih lama daripada event terakhir yang sudah diterapkan',
    };
  }

  if (STATUS_FINAL.includes(input.statusTagihan)) {
    return {
      aksi: 'abaikan',
      alasan: `Tagihan sudah final dengan status ${input.statusTagihan}`,
    };
  }

  if (input.eventType === EVENT_SELESAI) {
    // Nominal yang tidak dilaporkan tidak bisa dipastikan cocok, jadi ikut ditinjau.
    return {
      aksi: 'lunasi',
      perluTinjau: input.nominalDibayar !== input.nominalTagihan,
    };
  }

  // Link QRIS mati. Tagihan tetap terutang supaya dapur bisa meminta link baru.
  if (input.statusTagihan === InvoiceStatus.MENUNGGU_PEMBAYARAN) {
    return { aksi: 'lepas_link' };
  }

  return {
    aksi: 'abaikan',
    alasan: `Tagihan berstatus ${input.statusTagihan} belum punya link yang perlu dilepas`,
  };
}

/**
 * Kunci untuk menolak kiriman ganda. Disimpan unique di `payment_webhook_event`,
 * sehingga kiriman kedua gagal di constraint dan menjadi no-op.
 *
 * Menurut dokumentasi Sumopod, `svix-id` dikirim di setiap request — termasuk saat
 * verifikasi memakai token statis — jadi cabang hash hanyalah jaring pengaman
 * kalau header itu hilang.
 */
export function kunciIdempotensi(
  svixId: string | undefined,
  data: { payment_id?: string; paid_at?: string },
  eventType: string,
): string {
  if (svixId) {
    return svixId;
  }
  return hashToken(
    `${data.payment_id ?? ''}:${eventType}:${data.paid_at ?? ''}`,
  );
}
