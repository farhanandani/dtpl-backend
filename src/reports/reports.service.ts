import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import { Order } from '@App/orders/entities/order.entity';
import { User } from '@App/users/entities/user.entity';
import { OrderStatus } from '@App/enum/order-status.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';
import { ReportQueryDto } from './dto/report-query.dto';

const REPORT_POPULATE = [
  'kitchen',
  'tengkulak',
  'product',
  'product.satuan',
] as const;

interface ProductRow {
  productId: string;
  productName: string;
  satuanSymbol: string;
  tengkulakName: string;
  orderCount: number;
  quantity: number;
  totalValue: number;
}

// Awal hari YYYY-MM-DD di WIB.
function startOfDayInJakarta(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}

@Injectable()
export class ReportsService {
  constructor(private readonly em: EntityManager) {}

  // Dapur mendapat laporan pembelian dapurnya, tengkulak laporan penjualannya.
  // Transaksi dihitung dari pesanan berstatus selesai; status lain hanya muncul di statusCounts.
  async getReport(caller: AuthenticatedUser, dto: ReportQueryDto) {
    if (dto.startDate && dto.endDate && dto.startDate > dto.endDate) {
      throw new BadRequestException(
        'Tanggal mulai tidak boleh setelah tanggal akhir',
      );
    }

    let type: 'pembelian' | 'penjualan';
    const where: FilterQuery<Order> = {};
    if (
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR)
    ) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      type = 'pembelian';
      where.kitchen = kitchen.id;
    } else {
      const user = await this.em.findOneOrFail(User, { id: caller.userId });
      const tengkulak = await getOrCreateTengkulakProfile(this.em, user);
      await this.em.flush();
      type = 'penjualan';
      where.tengkulak = tengkulak.id;
    }

    if (dto.startDate || dto.endDate) {
      where.createdAt = {};
      if (dto.startDate) {
        where.createdAt.$gte = startOfDayInJakarta(dto.startDate);
      }
      if (dto.endDate) {
        // Batas atas eksklusif: awal hari setelah tanggal akhir.
        const end = startOfDayInJakarta(dto.endDate);
        end.setUTCDate(end.getUTCDate() + 1);
        where.createdAt.$lt = end;
      }
    }

    const orders = await this.em.find(Order, where, {
      populate: REPORT_POPULATE,
    });

    const statusCounts = Object.fromEntries(
      Object.values(OrderStatus).map((s) => [s, 0]),
    ) as Record<OrderStatus, number>;
    const products = new Map<string, ProductRow>();
    let transactionCount = 0;
    let totalQuantity = 0;
    let totalValue = 0;

    for (const order of orders) {
      statusCounts[order.status] += 1;
      if (order.status !== OrderStatus.SELESAI) {
        continue;
      }

      const product = order.product.getEntity();
      // Nilai akhir: totalPrice sudah mengikuti jumlah yang diterima begitu pesanan
      // selesai, lalu dikurangi koreksi dari sengketa.
      const value =
        Number(order.totalPrice) - Number(order.correctionAmount ?? 0);
      // Kuantitas memakai jumlah yang diterima supaya sejalan dengan nilainya.
      const quantity = order.receivedQuantity ?? order.quantity;
      transactionCount += 1;
      totalQuantity += quantity;
      totalValue += value;

      let row = products.get(product.id);
      if (!row) {
        row = {
          productId: product.id,
          productName: product.name,
          satuanSymbol: product.satuan.getEntity().symbol,
          tengkulakName: order.tengkulak.getEntity().name,
          orderCount: 0,
          quantity: 0,
          totalValue: 0,
        };
        products.set(product.id, row);
      }
      row.orderCount += 1;
      row.quantity += quantity;
      row.totalValue += value;
    }

    return {
      type,
      period: {
        startDate: dto.startDate ?? null,
        endDate: dto.endDate ?? null,
      },
      summary: {
        transactionCount,
        totalQuantity,
        totalValue,
        statusCounts,
      },
      // Produk dengan nilai transaksi terbesar dulu.
      products: [...products.values()].sort(
        (a, b) => b.totalValue - a.totalValue,
      ),
    };
  }
}
