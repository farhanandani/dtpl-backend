import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityManager,
  FilterQuery,
  LockMode,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { Permintaan } from './entities/permintaan.entity';
import { Penawaran } from './entities/penawaran.entity';
import {
  CreatePenawaranDto,
  PenawaranQueryDto,
  UpdatePenawaranDto,
} from './dto/penawaran.dto';
import { serializePenawaran, serializePermintaan } from './tender.serializer';
import {
  dateOnly,
  expireOverduePermintaan,
  todayInJakarta,
} from './tender.util';
import {
  PERMINTAAN_POPULATE,
  PERMINTAAN_STATUS_LABEL,
  isOpen,
} from './permintaan.service';
import { Order } from '@App/orders/entities/order.entity';
import { OrderStatusLog } from '@App/orders/entities/order-status-log.entity';
import { nextOrderNumber } from '@App/orders/order-number.util';
import { resolveBiayaLayanan } from '@App/biaya-layanan/resolve-biaya-layanan.util';
import { assertTidakAdaTunggakan } from '@App/payments/assert-no-overdue-invoice.util';
import { Product } from '@App/products/entities/product.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { OrderStatus } from '@App/enum/order-status.enum';
import { PenawaranStatus } from '@App/enum/penawaran-status.enum';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { NotificationsService } from '@App/notifications/notifications.service';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';

const ORDER_NUMBER_ATTEMPTS = 3;

const PENAWARAN_STATUS_LABEL: Record<PenawaranStatus, string> = {
  [PenawaranStatus.DIAJUKAN]: 'Diajukan',
  [PenawaranStatus.DIPILIH]: 'Dipilih',
  [PenawaranStatus.DITOLAK]: 'Ditolak',
  [PenawaranStatus.DITARIK]: 'Ditarik',
};

function isSubmitted(penawaran: Penawaran) {
  return (penawaran.status as PenawaranStatus) === PenawaranStatus.DIAJUKAN;
}

function assertDeliveryDate(date: string) {
  if (date < todayInJakarta()) {
    throw new BadRequestException(
      'Estimasi tanggal pengiriman tidak boleh sebelum hari ini',
    );
  }
}

// Penawaran hanya boleh diajukan atau direvisi selama permintaan terbuka dan batas waktunya belum lewat.
function assertAcceptingOffers(permintaan: Permintaan) {
  if (!isOpen(permintaan)) {
    throw new BadRequestException(
      `Permintaan berstatus ${PERMINTAAN_STATUS_LABEL[permintaan.status]}, tidak menerima penawaran`,
    );
  }
  if (dateOnly(permintaan.offerDeadline) < todayInJakarta()) {
    throw new BadRequestException('Batas waktu penawaran sudah lewat');
  }
}

@Injectable()
export class PenawaranService {
  constructor(
    private readonly em: EntityManager,
    private readonly notificationsService: NotificationsService,
  ) {}

  // Penawaran milik tengkulak pemanggil beserta permintaannya. Penawaran tengkulak lain tidak pernah ikut.
  async findMine(caller: AuthenticatedUser, dto: PenawaranQueryDto) {
    await expireOverduePermintaan(this.em);
    const { page, limit, status } = dto;
    const tengkulak = await this.em.findOne(Tengkulak, {
      user: caller.userId,
    });
    if (!tengkulak) {
      return { items: [], meta: { total: 0, page, limit, totalPages: 0 } };
    }

    const where: FilterQuery<Penawaran> = { tengkulak: tengkulak.id };
    if (status) where.status = status;
    const [offers, total] = await this.em.findAndCount(Penawaran, where, {
      populate: [
        'tengkulak',
        'product',
        ...PERMINTAAN_POPULATE.map((p) => `permintaan.${p}` as const),
      ],
      orderBy: { updatedAt: 'desc' },
      limit,
      offset: (page - 1) * limit,
    });

    // Penawaran terpilih menampilkan pesanan yang terbentuk.
    const chosen = offers.filter(
      (o) => (o.status as PenawaranStatus) === PenawaranStatus.DIPILIH,
    );
    const orders = chosen.length
      ? await this.em.find(Order, {
          permintaan: { $in: chosen.map((o) => o.permintaan.id) },
        })
      : [];
    const orderByPermintaan = new Map(orders.map((o) => [o.permintaan!.id, o]));

    return {
      items: offers.map((o) => {
        const order = orderByPermintaan.get(o.permintaan.id);
        return {
          ...serializePenawaran(o),
          permintaan: serializePermintaan(o.permintaan.getEntity()),
          order:
            order && (o.status as PenawaranStatus) === PenawaranStatus.DIPILIH
              ? { id: order.id, orderNumber: order.orderNumber }
              : null,
        };
      }),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async create(caller: AuthenticatedUser, dto: CreatePenawaranDto) {
    assertDeliveryDate(dto.estimatedDeliveryDate);
    const user = await this.em.findOneOrFail(User, { id: caller.userId });
    const tengkulak = await getOrCreateTengkulakProfile(this.em, user);
    await this.em.flush();
    await expireOverduePermintaan(this.em);

    const id = await this.em.transactional(async (em) => {
      // Dikunci supaya satu tengkulak tidak bisa punya dua penawaran aktif lewat dua request bersamaan,
      // dan supaya dapur tidak mengubah permintaan saat penawaran masuk.
      const permintaan = await em.findOne(
        Permintaan,
        { id: dto.permintaanId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!permintaan) {
        throw new NotFoundException('Permintaan tidak ditemukan');
      }
      assertAcceptingOffers(permintaan);

      const active = await em.count(Penawaran, {
        permintaan: permintaan.id,
        tengkulak: tengkulak.id,
        status: PenawaranStatus.DIAJUKAN,
      });
      if (active > 0) {
        throw new BadRequestException(
          'Anda sudah punya penawaran aktif untuk permintaan ini. Revisi atau tarik penawaran tersebut',
        );
      }

      const product = await this.findOfferableProduct(
        em,
        dto.productId,
        tengkulak.id,
        permintaan,
      );
      this.assertQuantity(dto.quantity, permintaan);

      const penawaran = em.create(Penawaran, {
        permintaan,
        tengkulak: tengkulak.id,
        product,
        status: PenawaranStatus.DIAJUKAN,
        quantity: dto.quantity,
        unitPrice: dto.unitPrice,
        estimatedDeliveryDate: dto.estimatedDeliveryDate,
        note: dto.note || null,
      });
      em.persist(penawaran);
      await em.flush();
      return penawaran.id;
    });
    return serializePenawaran(await this.findOrFail(id));
  }

  update(caller: AuthenticatedUser, id: string, dto: UpdatePenawaranDto) {
    if (dto.estimatedDeliveryDate) {
      assertDeliveryDate(dto.estimatedDeliveryDate);
    }
    return this.mutateOwn(caller, id, async (penawaran, permintaan, em) => {
      if (dto.productId) {
        const product = await this.findOfferableProduct(
          em,
          dto.productId,
          penawaran.tengkulak.id,
          permintaan,
        );
        penawaran.product = em.getReference(Product, product.id, {
          wrapped: true,
        });
      }
      if (dto.quantity !== undefined) {
        this.assertQuantity(dto.quantity, permintaan);
        penawaran.quantity = dto.quantity;
      }
      if (dto.unitPrice !== undefined) penawaran.unitPrice = dto.unitPrice;
      if (dto.estimatedDeliveryDate !== undefined) {
        penawaran.estimatedDeliveryDate = dto.estimatedDeliveryDate;
      }
      if (dto.note !== undefined) penawaran.note = dto.note || null;
    });
  }

  // Setelah ditarik, tengkulak boleh mengajukan penawaran baru selama permintaan masih terbuka.
  withdraw(caller: AuthenticatedUser, id: string) {
    return this.mutateOwn(caller, id, (penawaran) => {
      penawaran.status = PenawaranStatus.DITARIK;
      return Promise.resolve();
    });
  }

  // Dapur memilih satu penawaran: penawaran lain ditolak, permintaan terpenuhi, dan pesanan terbentuk
  // dengan harga dan jumlah sesuai penawaran. Pesanan lalu mengikuti alur pesanan yang sudah ada,
  // mulai dari Menunggu Konfirmasi tengkulak. Stok produk tidak dipotong.
  async select(
    caller: AuthenticatedUser,
    permintaanId: string,
    penawaranId: string,
  ) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    await expireOverduePermintaan(this.em);
    // Memilih penawaran menciptakan pesanan, jadi gerbangnya sama dengan pembuatan
    // pesanan katalog. Diperiksa sebelum transaksi dimulai supaya dapur yang
    // menunggak tidak mengambil write lock pada baris permintaan hanya untuk ditolak.
    await assertTidakAdaTunggakan(this.em, kitchen.id);

    // Nomor pesanan bisa bentrok dengan pesanan katalog yang dibuat bersamaan, jadi dicoba ulang.
    for (let attempt = 1; ; attempt++) {
      try {
        const orderId = await this.em.transactional(async (em) => {
          const permintaan = await em.findOne(
            Permintaan,
            { id: permintaanId },
            { lockMode: LockMode.PESSIMISTIC_WRITE },
          );
          if (!permintaan || permintaan.kitchen.id !== kitchen.id) {
            throw new NotFoundException('Permintaan tidak ditemukan');
          }
          assertAcceptingOffers(permintaan);

          const offers = await em.find(Penawaran, {
            permintaan: permintaan.id,
            status: PenawaranStatus.DIAJUKAN,
          });
          const chosen = offers.find((o) => o.id === penawaranId);
          if (!chosen) {
            throw new BadRequestException(
              'Penawaran tidak ditemukan atau sudah tidak aktif',
            );
          }

          chosen.status = PenawaranStatus.DIPILIH;
          for (const other of offers) {
            if (other.id !== chosen.id) other.status = PenawaranStatus.DITOLAK;
          }
          permintaan.status = PermintaanStatus.TERPENUHI;
          permintaan.closedAt = new Date();

          // Tarif biaya layanan dibekukan sama seperti jalur katalog, supaya pesanan
          // dari penawaran terpilih juga ikut dikenai biaya.
          const biaya = await resolveBiayaLayanan(em, permintaan.kitchen.id);
          const order = em.create(Order, {
            orderNumber: await nextOrderNumber(em),
            status: OrderStatus.MENUNGGU,
            kitchen: permintaan.kitchen,
            tengkulak: chosen.tengkulak,
            product: chosen.product,
            quantity: chosen.quantity,
            unitPrice: chosen.unitPrice,
            totalPrice:
              Math.round(chosen.unitPrice * chosen.quantity * 100) / 100,
            deliveryDate: chosen.estimatedDeliveryDate,
            note: chosen.note ?? null,
            createdBy: em.getReference(User, caller.userId),
            permintaan,
            feeRule: biaya.feeRule,
            feeType: biaya.feeType,
            feeValue: biaya.feeValue,
            feeMinimum: biaya.feeMinimum,
          });
          em.persist(order);
          em.persist(
            em.create(OrderStatusLog, {
              order,
              status: OrderStatus.MENUNGGU,
              note: `Dari penawaran terpilih atas permintaan ${permintaan.requestNumber}`,
              changedBy: em.getReference(User, caller.userId),
            }),
          );
          // Sama seperti pesanan dari katalog: tengkulak diberi tahu ada pesanan baru.
          await this.notificationsService.notifyOrderStatus(
            em,
            order,
            caller.userId,
          );
          await em.flush();
          return order.id;
        });

        const order = await this.em.findOneOrFail(
          Order,
          { id: orderId },
          { refresh: true },
        );
        return {
          penawaran: serializePenawaran(await this.findOrFail(penawaranId)),
          order: {
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
          },
        };
      } catch (error) {
        if (
          error instanceof UniqueConstraintViolationException &&
          attempt < ORDER_NUMBER_ATTEMPTS
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  // Revisi atau tarik penawaran sendiri yang masih diajukan, selama permintaan masih menerima penawaran.
  private async mutateOwn(
    caller: AuthenticatedUser,
    id: string,
    apply: (
      penawaran: Penawaran,
      permintaan: Permintaan,
      em: EntityManager,
    ) => Promise<void>,
  ) {
    const tengkulak = await this.em.findOne(Tengkulak, {
      user: caller.userId,
    });
    await expireOverduePermintaan(this.em);

    await this.em.transactional(async (em) => {
      const penawaran = await em.findOne(Penawaran, { id });
      if (!penawaran || penawaran.tengkulak.id !== tengkulak?.id) {
        throw new NotFoundException('Penawaran tidak ditemukan');
      }
      // Kunci permintaan dulu (urutan kunci sama dengan saat dapur memilih), lalu baca ulang penawarannya.
      const permintaan = await em.findOneOrFail(
        Permintaan,
        { id: penawaran.permintaan.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      await em.refresh(penawaran);
      if (!isSubmitted(penawaran)) {
        throw new BadRequestException(
          `Penawaran berstatus ${PENAWARAN_STATUS_LABEL[penawaran.status]}, tidak bisa diubah`,
        );
      }
      assertAcceptingOffers(permintaan);
      await apply(penawaran, permintaan, em);
    });
    return serializePenawaran(await this.findOrFail(id));
  }

  // Produk harus milik tengkulak penawar dan satuannya sama dengan satuan permintaan,
  // supaya jumlah penawaran dan pesanan yang terbentuk bisa dibandingkan langsung.
  private async findOfferableProduct(
    em: EntityManager,
    productId: string,
    tengkulakId: string,
    permintaan: Permintaan,
  ) {
    const product = await em.findOne(
      Product,
      { id: productId },
      { populate: ['satuan'] },
    );
    if (!product || product.tengkulak.id !== tengkulakId) {
      throw new NotFoundException('Produk tidak ditemukan di katalog Anda');
    }
    if (product.satuan.id !== permintaan.satuan.id) {
      await em.populate(permintaan, ['satuan']);
      throw new BadRequestException(
        `Satuan produk (${product.satuan.getEntity().symbol}) harus sama dengan satuan permintaan (${permintaan.satuan.getEntity().symbol})`,
      );
    }
    return product;
  }

  private assertQuantity(quantity: number, permintaan: Permintaan) {
    if (quantity > permintaan.quantity) {
      throw new BadRequestException(
        `Jumlah penawaran tidak boleh melebihi jumlah permintaan (${permintaan.quantity})`,
      );
    }
  }

  private async findOrFail(id: string) {
    const penawaran = await this.em.findOne(
      Penawaran,
      { id },
      { populate: ['tengkulak', 'product'], refresh: true },
    );
    if (!penawaran) {
      throw new NotFoundException('Penawaran tidak ditemukan');
    }
    return penawaran;
  }
}
