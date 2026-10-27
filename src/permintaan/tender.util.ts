import { BadRequestException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { PenawaranStatus } from '@App/enum/penawaran-status.enum';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';

// Tanggal hari ini di WIB, format YYYY-MM-DD.
export function todayInJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );
}

// Tanggal dibutuhkan dan batas waktu penawaran tidak boleh lewat, dan batas waktu tidak melewati tanggal dibutuhkan.
export function assertTenderDates(neededDate: string, offerDeadline: string) {
  const today = todayInJakarta();
  if (neededDate < today) {
    throw new BadRequestException(
      'Tanggal dibutuhkan tidak boleh sebelum hari ini',
    );
  }
  if (offerDeadline < today) {
    throw new BadRequestException(
      'Batas waktu penawaran tidak boleh sebelum hari ini',
    );
  }
  if (offerDeadline > neededDate) {
    throw new BadRequestException(
      'Batas waktu penawaran tidak boleh melewati tanggal dibutuhkan',
    );
  }
}

// Kolom date bisa terbaca sebagai string atau Date, tergantung driver.
export function dateOnly(value: unknown): string {
  return value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value);
}

// Permintaan terbuka yang batas waktu penawarannya sudah lewat menjadi kedaluwarsa, dan penawaran
// yang masih diajukan di dalamnya ikut ditolak. Dijalankan sebelum setiap baca/ubah permintaan
// atau penawaran, jadi statusnya selalu terkini tanpa perlu penjadwal terpisah.
export async function expireOverduePermintaan(em: EntityManager) {
  const today = todayInJakarta();
  const connection = em.getConnection();
  await connection.execute(
    `UPDATE penawaran pw JOIN permintaan pm ON pm.id = pw.permintaan_id
     SET pw.status = ?, pw.updated_at = UTC_TIMESTAMP()
     WHERE pw.status = ? AND pm.status = ? AND pm.offer_deadline < ?`,
    [
      PenawaranStatus.DITOLAK,
      PenawaranStatus.DIAJUKAN,
      PermintaanStatus.TERBUKA,
      today,
    ],
  );
  await connection.execute(
    `UPDATE permintaan SET status = ?, closed_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP()
     WHERE status = ? AND offer_deadline < ?`,
    [PermintaanStatus.KEDALUWARSA, PermintaanStatus.TERBUKA, today],
  );
}
