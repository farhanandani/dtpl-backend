import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { OrderStatus } from '@App/enum/order-status.enum';
import {
  DashboardPeriod,
  periodBuckets,
  resolvePeriod,
} from '@App/dashboard/dashboard-period.util';
import { PendapatanQueryDto } from './dto/biaya-layanan-query.dto';

type Numeric = number | string | null;

// fee_charged_at disimpan dalam UTC; laporan dikelompokkan per tanggal WIB.
const CHARGED_AT_WIB = `CONVERT_TZ(o.fee_charged_at, '+00:00', '+07:00')`;
const BUCKET_FORMAT = { day: '%Y-%m-%d', month: '%Y-%m' } as const;

// Nilai akhir pesanan: total_price sudah mengikuti jumlah diterima begitu pesanan selesai,
// dikurangi koreksi dari sengketa. Definisi yang sama dipakai laporan dan dashboard.
const NILAI_AKHIR = `GREATEST(o.total_price - o.correction_amount, 0)`;

@Injectable()
export class PendapatanService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Ringkasan pendapatan platform untuk Superadmin: angka agregat per dapur dan per
   * periode, tanpa isi pesanan.
   *
   * Dasar waktunya fee_charged_at (saat pesanan selesai dan biaya dibebankan), bukan
   * created_at, karena pendapatan diperoleh saat pesanan selesai. Hanya pesanan selesai
   * yang dihitung; pesanan ditolak tidak pernah punya fee_charged_at.
   */
  async ringkasan(query: PendapatanQueryDto) {
    const period = resolvePeriod(query);

    const [perDapur, perPeriode] = await Promise.all([
      this.perDapur(period, query.kitchenId),
      this.perPeriode(period, query.kitchenId),
    ]);

    const total = perDapur.reduce(
      (acc, row) => ({
        orderCount: acc.orderCount + row.orderCount,
        nilaiBarang: acc.nilaiBarang + row.nilaiBarang,
        biayaLayanan: acc.biayaLayanan + row.biayaLayanan,
      }),
      { orderCount: 0, nilaiBarang: 0, biayaLayanan: 0 },
    );

    return {
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        days: period.days,
        granularity: period.granularity,
      },
      total: {
        orderCount: total.orderCount,
        nilaiBarang: Math.round(total.nilaiBarang * 100) / 100,
        biayaLayanan: Math.round(total.biayaLayanan * 100) / 100,
      },
      perDapur,
      perPeriode,
    };
  }

  private async perDapur(period: DashboardPeriod, kitchenId?: string) {
    const rows = await this.query<{
      kitchenId: string;
      kitchenName: string;
      orderCount: Numeric;
      nilaiBarang: Numeric;
      biayaLayanan: Numeric;
    }>(
      `SELECT o.kitchen_id AS kitchenId,
              k.name AS kitchenName,
              COUNT(*) AS orderCount,
              COALESCE(SUM(${NILAI_AKHIR}), 0) AS nilaiBarang,
              COALESCE(SUM(o.fee_amount), 0) AS biayaLayanan
         FROM orders o
         JOIN kitchen k ON k.id = o.kitchen_id
        WHERE o.status = ?
          AND o.fee_charged_at >= ?
          AND o.fee_charged_at < ?
          ${kitchenId ? 'AND o.kitchen_id = ?' : ''}
        GROUP BY o.kitchen_id, k.name
        ORDER BY biayaLayanan DESC`,
      this.params(period, kitchenId),
    );

    return rows.map((row) => ({
      kitchenId: row.kitchenId,
      kitchenName: row.kitchenName,
      orderCount: Number(row.orderCount),
      nilaiBarang: Number(row.nilaiBarang),
      biayaLayanan: Number(row.biayaLayanan),
    }));
  }

  private async perPeriode(period: DashboardPeriod, kitchenId?: string) {
    const rows = await this.query<{
      bucket: string;
      orderCount: Numeric;
      nilaiBarang: Numeric;
      biayaLayanan: Numeric;
    }>(
      `SELECT DATE_FORMAT(${CHARGED_AT_WIB}, ?) AS bucket,
              COUNT(*) AS orderCount,
              COALESCE(SUM(${NILAI_AKHIR}), 0) AS nilaiBarang,
              COALESCE(SUM(o.fee_amount), 0) AS biayaLayanan
         FROM orders o
        WHERE o.status = ?
          AND o.fee_charged_at >= ?
          AND o.fee_charged_at < ?
          ${kitchenId ? 'AND o.kitchen_id = ?' : ''}
        GROUP BY bucket`,
      [BUCKET_FORMAT[period.granularity], ...this.params(period, kitchenId)],
    );

    const byBucket = new Map(rows.map((row) => [row.bucket, row]));
    // Periode tanpa pesanan selesai tetap muncul sebagai 0 supaya grafik tidak bolong.
    return periodBuckets(period).map((bucket) => {
      const row = byBucket.get(bucket);
      return {
        date: bucket,
        orderCount: Number(row?.orderCount ?? 0),
        nilaiBarang: Number(row?.nilaiBarang ?? 0),
        biayaLayanan: Number(row?.biayaLayanan ?? 0),
      };
    });
  }

  private params(period: DashboardPeriod, kitchenId?: string): unknown[] {
    const params: unknown[] = [OrderStatus.SELESAI, period.from, period.to];
    if (kitchenId) {
      params.push(kitchenId);
    }
    return params;
  }

  // execute() mengembalikan any; tipe baris ditentukan pemanggil.
  private async query<T>(sql: string, params: unknown[]): Promise<T[]> {
    return (await this.em.getConnection().execute(sql, params)) as T[];
  }
}
