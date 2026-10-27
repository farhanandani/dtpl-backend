import { BadRequestException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { ReportsService } from './reports.service';
import { OrderStatus } from '@App/enum/order-status.enum';
import { UserRole } from '@App/enum/role.enum';

const ref = <T>(entity: T) => ({ getEntity: () => entity });

function order(
  status: OrderStatus,
  productId: string,
  quantity: number,
  totalPrice: number | string,
) {
  return {
    status,
    quantity,
    totalPrice,
    tengkulak: ref({ name: 'Pak Budi' }),
    product: ref({
      id: productId,
      name: `Produk ${productId}`,
      satuan: ref({ symbol: 'kg' }),
    }),
  };
}

describe('ReportsService', () => {
  let em: { findOne: jest.Mock; find: jest.Mock };
  let service: ReportsService;
  const dapur = { userId: 'u1', roles: [UserRole.AKUNTAN_DAPUR] } as never;

  beforeEach(() => {
    em = {
      findOne: jest.fn().mockResolvedValue({ id: 'k1', name: 'Dapur A' }),
      find: jest.fn().mockResolvedValue([]),
    };
    service = new ReportsService(em as unknown as EntityManager);
  });

  it('membatasi laporan dapur ke dapurnya dan memakai batas hari WIB', async () => {
    await service.getReport(dapur, {
      startDate: '2026-10-01',
      endDate: '2026-10-31',
    });

    const where = em.find.mock.calls[0][1];
    expect(where.kitchen).toBe('k1');
    expect(where.tengkulak).toBeUndefined();
    expect(where.createdAt.$gte.toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(where.createdAt.$lt.toISOString()).toBe('2026-10-31T17:00:00.000Z');
  });

  it('tanpa filter tanggal tidak membatasi createdAt', async () => {
    await service.getReport(dapur, {});
    expect(em.find.mock.calls[0][1].createdAt).toBeUndefined();
  });

  it('hanya menghitung pesanan selesai dan merinci per produk', async () => {
    em.find.mockResolvedValue([
      order(OrderStatus.SELESAI, 'p1', 10, '35000.00'),
      order(OrderStatus.SELESAI, 'p1', 5, 17500),
      order(OrderStatus.SELESAI, 'p2', 2, 100000),
      order(OrderStatus.DITOLAK, 'p1', 99, 999999),
      order(OrderStatus.DIPROSES, 'p2', 1, 50000),
    ]);

    const report = await service.getReport(dapur, {});

    expect(report.type).toBe('pembelian');
    expect(report.summary).toEqual({
      transactionCount: 3,
      totalQuantity: 17,
      totalValue: 152500,
      statusCounts: {
        menunggu: 0,
        diproses: 1,
        dikirim: 0,
        selesai: 3,
        ditolak: 1,
      },
    });
    expect(
      report.products.map((p) => [
        p.productId,
        p.orderCount,
        p.quantity,
        p.totalValue,
      ]),
    ).toEqual([
      ['p2', 1, 2, 100000],
      ['p1', 2, 15, 52500],
    ]);
  });

  it('rentang tanpa transaksi mengembalikan laporan kosong', async () => {
    const report = await service.getReport(dapur, {
      startDate: '2020-01-01',
      endDate: '2020-01-31',
    });
    expect(report.summary.transactionCount).toBe(0);
    expect(report.summary.totalValue).toBe(0);
    expect(report.products).toEqual([]);
  });

  it('menolak tanggal mulai setelah tanggal akhir', async () => {
    await expect(
      service.getReport(dapur, {
        startDate: '2026-11-01',
        endDate: '2026-10-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(em.find).not.toHaveBeenCalled();
  });
});
