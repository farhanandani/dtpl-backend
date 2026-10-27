import { Test } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/core';
import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { OrderStatus } from '@App/enum/order-status.enum';
import { NotificationType } from '@App/enum/notification-type.enum';
import { UserRole } from '@App/enum/role.enum';
import { ReceiptCondition } from '@App/enum/receipt-condition.enum';

const KEPALA_ID = 'kepala-1';
const AKUNTAN_ID = 'akuntan-1';
const TENGKULAK_USER_ID = 'tengkulak-user-1';

function makeOrderFixtures(
  overrides: { tengkulakUser?: { id: string } | null } = {},
) {
  const kitchen = {
    id: 'kitchen-1',
    name: 'Dapur Sehat',
    kepalaDapur: { id: KEPALA_ID },
    akuntanDapur: { getItems: () => [{ id: AKUNTAN_ID }] },
  };
  const tengkulak = {
    id: 'tengkulak-1',
    name: 'Pak Budi',
    user:
      overrides.tengkulakUser === undefined
        ? { id: TENGKULAK_USER_ID }
        : overrides.tengkulakUser,
  };
  const product = {
    id: 'product-1',
    name: 'Beras',
    stock: 4,
    lowStockThreshold: 5 as number | null,
    satuan: { getEntity: () => ({ symbol: 'kg' }) },
  };
  const order = {
    id: 'order-1',
    orderNumber: 'PO-2610-001',
    status: OrderStatus.MENUNGGU,
    quantity: 30,
    deliveryDate: '2026-10-30',
    rejectionReason: null as string | null,
    receivedQuantity: null as number | null,
    receiptCondition: null as ReceiptCondition | null,
    receiptNote: null as string | null,
    kitchen: { id: kitchen.id },
    tengkulak: { id: tengkulak.id },
    product: { id: product.id },
  };
  return { kitchen, tengkulak, product, order };
}

function makeTxEm(fixtures: ReturnType<typeof makeOrderFixtures>) {
  const created: any[] = [];
  const em = {
    findOneOrFail: jest.fn(
      (entity: { name?: string }, where: { id: string }) => {
        if (where.id === fixtures.kitchen.id) return fixtures.kitchen;
        if (where.id === fixtures.tengkulak.id) return fixtures.tengkulak;
        if (where.id === fixtures.product.id) return fixtures.product;
        throw new Error(`unexpected lookup ${entity?.name} ${where.id}`);
      },
    ),
    getReference: jest.fn((_entity, id: string) => ({ id })),
    create: jest.fn((_entity, data) => {
      created.push(data);
      return data;
    }),
    persist: jest.fn(),
  };
  return { em: em as unknown as EntityManager, created };
}

describe('NotificationsService', () => {
  let service: NotificationsService;
  let rootEm: {
    findAndCount: jest.Mock;
    count: jest.Mock;
    findOne: jest.Mock;
    flush: jest.Mock;
    nativeUpdate: jest.Mock;
  };

  beforeEach(async () => {
    rootEm = {
      findAndCount: jest.fn(),
      count: jest.fn(),
      findOne: jest.fn(),
      flush: jest.fn(),
      nativeUpdate: jest.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: EntityManager, useValue: rootEm },
      ],
    }).compile();
    service = module.get(NotificationsService);
  });

  describe('notifyOrderStatus', () => {
    it('pesanan baru dikirim ke akun tengkulak', async () => {
      const fx = makeOrderFixtures();
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, AKUNTAN_ID);

      expect(created).toHaveLength(1);
      expect(created[0].recipient).toEqual({ id: TENGKULAK_USER_ID });
      expect(created[0].type).toBe(NotificationType.PESANAN_BARU);
      expect(created[0].message).toContain('Dapur Sehat memesan 30 kg Beras');
      expect(created[0].message).toContain('30/10/2026');
    });

    it('pesanan diproses dikirim ke kepala dan akuntan dapur', async () => {
      const fx = makeOrderFixtures();
      fx.order.status = OrderStatus.DIPROSES;
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, TENGKULAK_USER_ID);

      expect(created.map((n) => n.recipient.id).sort()).toEqual(
        [AKUNTAN_ID, KEPALA_ID].sort(),
      );
      expect(
        created.every((n) => n.type === NotificationType.PESANAN_DIPROSES),
      ).toBe(true);
    });

    it('pesanan ditolak menyertakan alasan penolakan', async () => {
      const fx = makeOrderFixtures();
      fx.order.status = OrderStatus.DITOLAK;
      fx.order.rejectionReason = 'Gagal panen';
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, TENGKULAK_USER_ID);

      expect(created[0].type).toBe(NotificationType.PESANAN_DITOLAK);
      expect(created[0].message).toContain('Alasan: Gagal panen');
    });

    it('pelaku aksi tidak menerima notifikasinya sendiri', async () => {
      const fx = makeOrderFixtures();
      fx.order.status = OrderStatus.SELESAI;
      // Kasus tepi: akun yang sama terdaftar sebagai tengkulak.
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, TENGKULAK_USER_ID);

      expect(created).toHaveLength(0);
    });

    it('pesanan selesai sesuai dikirim ke tengkulak', async () => {
      const fx = makeOrderFixtures();
      fx.order.status = OrderStatus.SELESAI;
      fx.order.receivedQuantity = 30;
      fx.order.receiptCondition = ReceiptCondition.SESUAI;
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, KEPALA_ID);

      expect(created).toHaveLength(1);
      expect(created[0].recipient).toEqual({ id: TENGKULAK_USER_ID });
      expect(created[0].message).toContain('sudah diterima sesuai pesanan');
    });

    it('pesanan selesai tidak sesuai menyertakan jumlah dan catatan', async () => {
      const fx = makeOrderFixtures();
      fx.order.status = OrderStatus.SELESAI;
      fx.order.receivedQuantity = 25;
      fx.order.receiptCondition = ReceiptCondition.TIDAK_SESUAI;
      fx.order.receiptNote = '5 kg busuk';
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, KEPALA_ID);

      expect(created[0].message).toContain('diterima 25 dari 30');
      expect(created[0].message).toContain('Catatan: 5 kg busuk');
    });

    it('tengkulak tanpa akun login tidak dibuatkan notifikasi', async () => {
      const fx = makeOrderFixtures({ tengkulakUser: null });
      const { em, created } = makeTxEm(fx);

      await service.notifyOrderStatus(em, fx.order as any, AKUNTAN_ID);

      expect(created).toHaveLength(0);
    });
  });

  it('notifyStockEmpty memberi tahu tengkulak pemilik produk', async () => {
    const fx = makeOrderFixtures();
    const { em, created } = makeTxEm(fx);

    await service.notifyStockEmpty(em, fx.order as any, AKUNTAN_ID);

    expect(created).toHaveLength(1);
    expect(created[0].type).toBe(NotificationType.STOK_HABIS);
    expect(created[0].recipient).toEqual({ id: TENGKULAK_USER_ID });
  });

  it('notifyStockLow menyebut sisa stok dan batas minimum', async () => {
    const fx = makeOrderFixtures();
    const { em, created } = makeTxEm(fx);

    await service.notifyStockLow(em, fx.order as any, AKUNTAN_ID);

    expect(created).toHaveLength(1);
    expect(created[0].type).toBe(NotificationType.STOK_MENIPIS);
    expect(created[0].recipient).toEqual({ id: TENGKULAK_USER_ID });
    expect(created[0].message).toContain('tinggal 4 kg');
    expect(created[0].message).toContain('batas minimum 5 kg');
  });

  describe('markAsRead', () => {
    const caller = { userId: 'u-1', roles: [UserRole.AKUNTAN_DAPUR] };

    it('melempar NotFound kalau notifikasi bukan milik pemanggil', async () => {
      rootEm.findOne.mockResolvedValue(null);
      await expect(service.markAsRead(caller, 'n-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(rootEm.findOne).toHaveBeenCalledWith(expect.anything(), {
        id: 'n-1',
        recipient: 'u-1',
      });
    });

    it('menandai notifikasi sebagai sudah dibaca', async () => {
      const notification = {
        id: 'n-1',
        isRead: false,
        readAt: null,
        order: { id: 'order-1' },
        product: null,
      };
      rootEm.findOne.mockResolvedValue(notification);

      const result = await service.markAsRead(caller, 'n-1');

      expect(result.isRead).toBe(true);
      expect(result.readAt).toBeInstanceOf(Date);
      expect(result.orderId).toBe('order-1');
      expect(rootEm.flush).toHaveBeenCalled();
    });
  });
});
