import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import {
  DashboardPeriod,
  percentChange,
  periodBuckets,
  resolvePeriod,
} from './dashboard-period.util';
import { User } from '@App/users/entities/user.entity';
import { OrderStatus } from '@App/enum/order-status.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';

const TOP_LIMIT = 5;
const ACTIVE_STATUSES = [
  OrderStatus.MENUNGGU,
  OrderStatus.DIPROSES,
  OrderStatus.DIKIRIM,
];

// Dapur melihat pembelian (pesanan yang dibuat dapurnya), tengkulak melihat penjualan (pesanan masuk untuknya).
type Scope =
  | { perspective: 'pembelian'; column: 'kitchen_id'; id: string }
  | { perspective: 'penjualan'; column: 'tengkulak_id'; id: string };

type Numeric = number | string | null;

// created_at disimpan dalam UTC; grafik dikelompokkan per tanggal WIB.
const CREATED_AT_WIB = `CONVERT_TZ(o.created_at, '+00:00', '+07:00')`;
const BUCKET_FORMAT = { day: '%Y-%m-%d', month: '%Y-%m' } as const;

@Injectable()
export class DashboardService {
  constructor(private readonly em: EntityManager) {}

  // Semua angka dihitung dari pesanan yang dibuat dalam periode (tanggal pesanan, WIB).
  // Nilai transaksi hanya dari pesanan selesai; pesanan ditolak tidak dihitung sebagai nilai.
  async getDashboard(caller: AuthenticatedUser, query: DashboardQueryDto) {
    const period = resolvePeriod(query);
    const scope = await this.resolveScope(caller);

    const [current, previous, trend, topProducts, topPartners, stockAlerts] =
      await Promise.all([
        this.statusTotals(scope, period.from, period.to),
        this.statusTotals(scope, period.previous.from, period.previous.to),
        this.trend(scope, period),
        this.topProducts(scope, period),
        this.topPartners(scope, period),
        scope.perspective === 'penjualan' ? this.stockAlerts(scope.id) : null,
      ]);

    const currentSummary = summarize(current);
    const previousSummary = summarize(previous);

    return {
      perspective: scope.perspective,
      period: {
        startDate: period.startDate,
        endDate: period.endDate,
        days: period.days,
        granularity: period.granularity,
        previousStartDate: period.previous.startDate,
        previousEndDate: period.previous.endDate,
      },
      summary: {
        ...currentSummary,
        previous: {
          totalValue: previousSummary.totalValue,
          orderCount: previousSummary.orderCount,
          completedCount: previousSummary.completedCount,
        },
        totalValueChangePct: percentChange(
          currentSummary.totalValue,
          previousSummary.totalValue,
        ),
        orderCountChangePct: percentChange(
          currentSummary.orderCount,
          previousSummary.orderCount,
        ),
      },
      statusCounts: current.counts,
      trend,
      topProducts,
      // Untuk dapur: tengkulak pemasok teratas. Untuk tengkulak: dapur pembeli teratas.
      topPartners,
      // Hanya untuk tengkulak (stok produk miliknya saat ini, tidak tergantung periode).
      stockAlerts,
    };
  }

  // execute() mengembalikan any; tipe baris ditentukan pemanggil.
  private async query<T>(sql: string, params: unknown[]): Promise<T[]> {
    return (await this.em.getConnection().execute(sql, params)) as T[];
  }

  private async resolveScope(caller: AuthenticatedUser): Promise<Scope> {
    if (
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR)
    ) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      return { perspective: 'pembelian', column: 'kitchen_id', id: kitchen.id };
    }

    const user = await this.em.findOneOrFail(User, { id: caller.userId });
    const tengkulak = await getOrCreateTengkulakProfile(this.em, user);
    await this.em.flush();
    return {
      perspective: 'penjualan',
      column: 'tengkulak_id',
      id: tengkulak.id,
    };
  }

  private async statusTotals(scope: Scope, from: Date, to: Date) {
    const rows = await this.query<{
      status: OrderStatus;
      count: Numeric;
      total: Numeric;
    }>(
      `SELECT o.status, COUNT(*) AS count, COALESCE(SUM(o.total_price - o.correction_amount), 0) AS total
         FROM orders o
         WHERE o.${scope.column} = ? AND o.created_at >= ? AND o.created_at < ?
         GROUP BY o.status`,
      [scope.id, from, to],
    );

    const counts = Object.fromEntries(
      Object.values(OrderStatus).map((s) => [s, 0]),
    ) as Record<OrderStatus, number>;
    const values = { ...counts };
    for (const row of rows) {
      counts[row.status] = Number(row.count);
      values[row.status] = Number(row.total);
    }
    return { counts, values };
  }

  private async trend(scope: Scope, period: DashboardPeriod) {
    const rows = await this.query<{
      bucket: string;
      orderCount: Numeric;
      totalValue: Numeric;
    }>(
      `SELECT DATE_FORMAT(${CREATED_AT_WIB}, ?) AS bucket,
                COUNT(*) AS orderCount,
                COALESCE(SUM(CASE WHEN o.status = ? THEN o.total_price - o.correction_amount ELSE 0 END), 0) AS totalValue
         FROM orders o
         WHERE o.${scope.column} = ? AND o.created_at >= ? AND o.created_at < ?
         GROUP BY bucket`,
      [
        BUCKET_FORMAT[period.granularity],
        OrderStatus.SELESAI,
        scope.id,
        period.from,
        period.to,
      ],
    );

    const byBucket = new Map(rows.map((row) => [row.bucket, row]));
    return periodBuckets(period).map((bucket) => {
      const row = byBucket.get(bucket);
      return {
        date: bucket,
        orderCount: Number(row?.orderCount ?? 0),
        totalValue: Number(row?.totalValue ?? 0),
      };
    });
  }

  // Produk dengan nilai pesanan selesai terbesar.
  private async topProducts(scope: Scope, period: DashboardPeriod) {
    const rows = await this.query<{
      productId: string;
      productName: string;
      satuanSymbol: string;
      quantity: Numeric;
      orderCount: Numeric;
      totalValue: Numeric;
    }>(
      `SELECT p.id AS productId, p.name AS productName, s.symbol AS satuanSymbol,
              SUM(o.quantity) AS quantity, COUNT(*) AS orderCount, SUM(o.total_price - o.correction_amount) AS totalValue
       FROM orders o
       JOIN product p ON p.id = o.product_id
       JOIN master_satuan s ON s.id = p.satuan_id
       WHERE o.${scope.column} = ? AND o.status = ? AND o.created_at >= ? AND o.created_at < ?
       GROUP BY p.id, p.name, s.symbol
       ORDER BY totalValue DESC, quantity DESC
       LIMIT ${TOP_LIMIT}`,
      [scope.id, OrderStatus.SELESAI, period.from, period.to],
    );

    return rows.map((row) => ({
      productId: row.productId,
      productName: row.productName,
      satuanSymbol: row.satuanSymbol,
      quantity: Number(row.quantity),
      orderCount: Number(row.orderCount),
      totalValue: Number(row.totalValue),
    }));
  }

  private async topPartners(scope: Scope, period: DashboardPeriod) {
    const partner =
      scope.perspective === 'pembelian'
        ? { table: 'tengkulak', column: 'tengkulak_id' }
        : { table: 'kitchen', column: 'kitchen_id' };

    const rows = await this.query<{
      id: string;
      name: string;
      orderCount: Numeric;
      totalValue: Numeric;
    }>(
      `SELECT x.id, x.name, COUNT(*) AS orderCount, SUM(o.total_price - o.correction_amount) AS totalValue
         FROM orders o
         JOIN ${partner.table} x ON x.id = o.${partner.column}
         WHERE o.${scope.column} = ? AND o.status = ? AND o.created_at >= ? AND o.created_at < ?
         GROUP BY x.id, x.name
         ORDER BY totalValue DESC, orderCount DESC
         LIMIT ${TOP_LIMIT}`,
      [scope.id, OrderStatus.SELESAI, period.from, period.to],
    );

    return rows.map((row) => ({
      type: partner.table,
      id: row.id,
      name: row.name,
      orderCount: Number(row.orderCount),
      totalValue: Number(row.totalValue),
    }));
  }

  // Sama dengan aturan di halaman produk: stok di bawah batas minimum, dan stok habis.
  private async stockAlerts(tengkulakId: string) {
    const [row] = await this.query<{
      productCount: Numeric;
      lowStockCount: Numeric;
      outOfStockCount: Numeric;
    }>(
      `SELECT COUNT(*) AS productCount,
                COALESCE(SUM(low_stock_threshold IS NOT NULL AND stock < low_stock_threshold), 0) AS lowStockCount,
                COALESCE(SUM(stock = 0), 0) AS outOfStockCount
         FROM product
         WHERE tengkulak_id = ?`,
      [tengkulakId],
    );
    return {
      productCount: Number(row?.productCount ?? 0),
      lowStockCount: Number(row?.lowStockCount ?? 0),
      outOfStockCount: Number(row?.outOfStockCount ?? 0),
    };
  }
}

function summarize({
  counts,
  values,
}: {
  counts: Record<OrderStatus, number>;
  values: Record<OrderStatus, number>;
}) {
  const orderCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const completedCount = counts[OrderStatus.SELESAI];
  const totalValue = values[OrderStatus.SELESAI];
  return {
    // Nilai pesanan selesai.
    totalValue,
    orderCount,
    completedCount,
    activeCount: ACTIVE_STATUSES.reduce((sum, s) => sum + counts[s], 0),
    // Nilai pesanan yang masih berjalan (menunggu, diproses, dikirim).
    activeValue: ACTIVE_STATUSES.reduce((sum, s) => sum + values[s], 0),
    rejectedCount: counts[OrderStatus.DITOLAK],
    averageOrderValue:
      completedCount === 0 ? 0 : Math.round(totalValue / completedCount),
    // Persentase pesanan selesai dari pesanan yang sudah tuntas (selesai + ditolak).
    completionRatePct:
      completedCount + counts[OrderStatus.DITOLAK] === 0
        ? null
        : Math.round(
            (completedCount / (completedCount + counts[OrderStatus.DITOLAK])) *
              1000,
          ) / 10,
  };
}
