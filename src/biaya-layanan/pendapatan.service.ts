import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { SetoranStatus } from '@App/enum/setoran-status.enum';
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
   * Dasar waktunya `fee_charged_at`: saat pesanan DITERIMA tengkulak dan tagihan
   * prabayarnya lahir. Bukan `created_at`, karena pendapatan baru timbul setelah
   * tengkulak menerima pesanannya.
   *
   * **Status pesanan sengaja TIDAK difilter.** Dulu, saat tagihan lahir di
   * `complete()`, `status = 'selesai'` dan `fee_charged_at IS NOT NULL` adalah hal
   * yang sama. Sejak prabayar keduanya berpisah, dan memfilter status merusak laporan
   * dua arah: pesanan yang diterima akhir Oktober lalu selesai awal November akan
   * MUNCUL BELAKANGAN di laporan Oktober yang sudah ditutup, dan pesanan yang dibayar
   * tapi mandek di `dikirim` tidak akan pernah terhitung meski dapurnya sudah ditagih.
   *
   * `fee_charged_at IS NOT NULL` -- yang sudah tersirat oleh filter rentang tanggal --
   * adalah predikat yang benar: ia berarti tepat "biaya layanannya sudah ditagihkan".
   * Pesanan `ditolak` tidak pernah punya nilai itu, karena penolakan hanya mungkin
   * dari `menunggu`, sebelum biaya dibebankan.
   */
  async ringkasan(query: PendapatanQueryDto) {
    const period = resolvePeriod(query);

    const [perDapur, perPeriode, realisasi, setoran] = await Promise.all([
      this.perDapur(period, query.kitchenId),
      this.perPeriode(period, query.kitchenId),
      this.realisasiGateway(period, query.kitchenId),
      this.setoranTengkulak(period, query.kitchenId),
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
        // Pesanan yang biaya layanannya ditagihkan di periode ini -- yaitu yang
        // DITERIMA tengkulak di periode ini, berapa pun status pesanannya sekarang.
        orderCount: total.orderCount,
        nilaiBarang: Math.round(total.nilaiBarang * 100) / 100,
        // Biaya layanan yang DITAGIHKAN ke dapur di periode ini. Mengikuti nilai akhir
        // pesanan, jadi masih bisa turun kalau barangnya diterima kurang atau sengketa
        // mengoreksinya -- tanpa pindah periode, karena fee_charged_at tidak digeser.
        // Angka yang BEKU di tagihan ada di `realisasi`.
        biayaLayanan: Math.round(total.biayaLayanan * 100) / 100,
      },
      // Angka yang sudah TEREALISASI: hanya dari tagihan yang benar-benar lunas,
      // jadi selalu lebih kecil atau sama dengan yang ditagihkan di atas. Dipisah
      // karena `gateway_fee` baru terisi setelah pembayaran masuk.
      realisasi,
      setoranTengkulak: setoran,
      perDapur,
      perPeriode,
    };
  }

  /**
   * Pendapatan yang sudah benar-benar diterima, dari tagihan yang lunas.
   *
   * Gateway memungut biayanya sendiri (QRIS 0,7% + Rp 300), jadi `biayaLayanan`
   * yang ditagihkan BUKAN pendapatan platform. Margin sebenarnya adalah biaya
   * layanan dikurangi biaya gateway. Angka `gateway_fee` dan `net_amount` disimpan
   * apa adanya dari Sumopod, tidak dihitung ulang.
   */
  private async realisasiGateway(period: DashboardPeriod, kitchenId?: string) {
    const rows = await this.query<{
      invoiceCount: Numeric;
      biayaLayanan: Numeric;
      biayaGateway: Numeric;
      diterimaDariGateway: Numeric;
    }>(
      `SELECT COUNT(*) AS invoiceCount,
              COALESCE(SUM(oi.fee_amount), 0) AS biayaLayanan,
              COALESCE(SUM(oi.gateway_fee), 0) AS biayaGateway,
              COALESCE(SUM(oi.net_amount), 0) AS diterimaDariGateway
         FROM order_invoice oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.status = ?
          AND oi.paid_at >= ?
          AND oi.paid_at < ?
          ${kitchenId ? 'AND oi.kitchen_id = ?' : ''}`,
      [
        InvoiceStatus.LUNAS,
        period.from,
        period.to,
        ...(kitchenId ? [kitchenId] : []),
      ],
    );

    const row = rows[0];
    const biayaLayanan = Number(row?.biayaLayanan ?? 0);
    const biayaGateway = Number(row?.biayaGateway ?? 0);
    return {
      invoiceCount: Number(row?.invoiceCount ?? 0),
      biayaLayanan,
      biayaGateway,
      diterimaDariGateway: Number(row?.diterimaDariGateway ?? 0),
      // Yang benar-benar tinggal di platform setelah gateway memungut bagiannya.
      marginPlatform: Math.round((biayaLayanan - biayaGateway) * 100) / 100,
    };
  }

  /**
   * Kewajiban meneruskan nilai barang ke tengkulak, dipisah antara yang masih
   * menunggu dan yang sudah ditransfer Superadmin.
   */
  private async setoranTengkulak(period: DashboardPeriod, kitchenId?: string) {
    const rows = await this.query<{ status: string; jumlah: Numeric }>(
      `SELECT st.status, COALESCE(SUM(st.amount), 0) AS jumlah
         FROM setoran_tengkulak st
         JOIN order_invoice oi ON oi.id = st.invoice_id
        WHERE st.created_at >= ?
          AND st.created_at < ?
          ${kitchenId ? 'AND oi.kitchen_id = ?' : ''}
        GROUP BY st.status`,
      [period.from, period.to, ...(kitchenId ? [kitchenId] : [])],
    );

    const perStatus = new Map(rows.map((r) => [r.status, Number(r.jumlah)]));
    return {
      terutang: perStatus.get(SetoranStatus.MENUNGGU) ?? 0,
      sudahDitransfer: perStatus.get(SetoranStatus.SUDAH_DITRANSFER) ?? 0,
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
        WHERE o.fee_charged_at >= ?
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
        WHERE o.fee_charged_at >= ?
          AND o.fee_charged_at < ?
          ${kitchenId ? 'AND o.kitchen_id = ?' : ''}
        GROUP BY bucket`,
      [BUCKET_FORMAT[period.granularity], ...this.params(period, kitchenId)],
    );

    const byBucket = new Map(rows.map((row) => [row.bucket, row]));
    // Periode tanpa pesanan yang ditagihkan tetap muncul sebagai 0 supaya grafik tidak bolong.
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
    const params: unknown[] = [period.from, period.to];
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
