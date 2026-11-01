import {
  BadRequestException,
  ForbiddenException,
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
  CancelPermintaanDto,
  CreatePermintaanDto,
  PermintaanQueryDto,
  UpdatePermintaanDto,
} from './dto/permintaan.dto';
import { serializePenawaran, serializePermintaan } from './tender.serializer';
import { resolveBiayaLayanan } from '@App/biaya-layanan/resolve-biaya-layanan.util';
import { assertTidakAdaTunggakan } from '@App/payments/assert-no-overdue-invoice.util';
import {
  assertTenderDates,
  dateOnly,
  expireOverduePermintaan,
  todayInJakarta,
} from './tender.util';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { MasterSatuan } from '@App/master-satuan/entities/master-satuan.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { PenawaranStatus } from '@App/enum/penawaran-status.enum';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';

export const PERMINTAAN_POPULATE = [
  'kitchen',
  'kategori',
  'satuan',
  'createdBy',
] as const;
const REQUEST_NUMBER_ATTEMPTS = 3;

export const PERMINTAAN_STATUS_LABEL: Record<PermintaanStatus, string> = {
  [PermintaanStatus.TERBUKA]: 'Terbuka',
  [PermintaanStatus.TERPENUHI]: 'Terpenuhi',
  [PermintaanStatus.DIBATALKAN]: 'Dibatalkan',
  [PermintaanStatus.KEDALUWARSA]: 'Kedaluwarsa',
};

export function isDapur(caller: AuthenticatedUser) {
  return (
    caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
    caller.roles.includes(UserRole.KEPALA_DAPUR)
  );
}

export function isOpen(permintaan: Permintaan) {
  return (permintaan.status as PermintaanStatus) === PermintaanStatus.TERBUKA;
}

function myOfferSummary(offer: Penawaran | undefined) {
  if (!offer) return null;
  return {
    id: offer.id,
    status: offer.status,
    quantity: offer.quantity,
    unitPrice: offer.unitPrice,
    estimatedDeliveryDate: dateOnly(offer.estimatedDeliveryDate),
  };
}

@Injectable()
export class PermintaanService {
  constructor(private readonly em: EntityManager) {}

  // Dapur melihat semua permintaan dapurnya beserta jumlah penawaran yang masuk. Tengkulak melihat
  // permintaan terbuka dari semua dapur (tidak harus dapur yang terhubung) beserta penawarannya sendiri.
  async findAll(caller: AuthenticatedUser, dto: PermintaanQueryDto) {
    await expireOverduePermintaan(this.em);
    const { page, limit, search, status, masterKategoriId, sort } = dto;
    const where: FilterQuery<Permintaan> = {};
    let kitchenId: string | null = null;

    if (isDapur(caller)) {
      kitchenId = (await requireCallerKitchen(this.em, caller.userId)).id;
      where.kitchen = kitchenId;
      if (status) where.status = status;
    } else {
      where.status = PermintaanStatus.TERBUKA;
    }

    if (masterKategoriId) {
      where.kategori = masterKategoriId;
    }
    if (search) {
      const pattern = `%${search}%`;
      where.$or = [
        { itemName: { $like: pattern } },
        { requestNumber: { $like: pattern } },
        { kitchen: { name: { $like: pattern } } },
      ];
    }

    const [items, total] = await this.em.findAndCount(Permintaan, where, {
      populate: PERMINTAAN_POPULATE,
      orderBy:
        sort === 'terbaru'
          ? { createdAt: 'desc' }
          : { offerDeadline: 'asc', createdAt: 'asc' },
      limit,
      offset: (page - 1) * limit,
    });
    const ids = items.map((p) => p.id);
    const meta = {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };

    if (kitchenId) {
      const [counts, summary] = await Promise.all([
        this.offerCounts(ids),
        this.summarize(kitchenId),
      ]);
      return {
        items: items.map((p) => ({
          ...serializePermintaan(p),
          offerCount: counts.get(p.id) ?? 0,
        })),
        meta,
        // Jumlah permintaan dapur per status.
        summary,
      };
    }

    const mine = await this.myOffers(caller.userId, ids);
    return {
      items: items.map((p) => ({
        ...serializePermintaan(p),
        myOffer: myOfferSummary(mine.get(p.id)),
      })),
      meta,
      summary: null,
    };
  }

  // Tengkulak boleh membuka permintaan yang masih terbuka, atau yang pernah ia tawar (untuk melihat hasilnya).
  async findOne(caller: AuthenticatedUser, id: string) {
    await expireOverduePermintaan(this.em);
    const permintaan = await this.findOrFail(id);

    if (isDapur(caller)) {
      await this.assertOwnKitchen(caller, permintaan);
      const counts = await this.offerCounts([permintaan.id]);
      return {
        ...serializePermintaan(permintaan),
        offerCount: counts.get(permintaan.id) ?? 0,
      };
    }

    const mine = (await this.myOffers(caller.userId, [permintaan.id])).get(
      permintaan.id,
    );
    if (!isOpen(permintaan) && !mine) {
      throw new NotFoundException('Permintaan tidak ditemukan');
    }
    return {
      ...serializePermintaan(permintaan),
      myOffer: myOfferSummary(mine),
    };
  }

  // Dapur membandingkan semua penawaran yang masuk (yang ditarik tidak ditampilkan), termurah dulu.
  async listOffers(caller: AuthenticatedUser, id: string) {
    await expireOverduePermintaan(this.em);
    const permintaan = await this.findOrFail(id);
    await this.assertOwnKitchen(caller, permintaan);

    const offers = await this.em.find(
      Penawaran,
      { permintaan: id, status: { $ne: PenawaranStatus.DITARIK } },
      {
        populate: ['tengkulak', 'product'],
        orderBy: { unitPrice: 'asc', createdAt: 'asc' },
      },
    );
    // Daftar penawaran adalah "keranjang" dapur, jadi biaya layanan ikut ditampilkan
    // supaya dapur tahu total yang akan dibayar sebelum memilih penawaran.
    const tarif = await resolveBiayaLayanan(this.em, permintaan.kitchen.id);
    return {
      permintaan: serializePermintaan(permintaan),
      tarifBiayaLayanan: tarif.feeType
        ? {
            type: tarif.feeType,
            value: tarif.feeValue,
            minimum: tarif.feeMinimum ?? 0,
          }
        : null,
      items: offers.map((o) => ({
        ...serializePenawaran(o, tarif),
        // Penawaran boleh sebagian; ini menandai yang sanggup memenuhi seluruh jumlah.
        coversFullQuantity: o.quantity >= permintaan.quantity,
      })),
    };
  }

  async create(caller: AuthenticatedUser, dto: CreatePermintaanDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    // Tender ikut diblokir supaya tengkulak tidak membuang tenaga menawar pada
    // dapur yang pemilihan penawarannya pasti gagal di ujung.
    await assertTidakAdaTunggakan(this.em, kitchen.id);
    assertTenderDates(dto.neededDate, dto.offerDeadline);
    await this.assertMastersExist(dto.masterKategoriId, dto.masterSatuanId);

    // Nomor permintaan bisa bentrok kalau dua permintaan dibuat bersamaan, jadi dicoba ulang.
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.em.transactional(async (em) => {
          const permintaan = em.create(Permintaan, {
            requestNumber: await this.nextRequestNumber(em),
            status: PermintaanStatus.TERBUKA,
            kitchen: kitchen.id,
            itemName: dto.itemName,
            kategori: em.getReference(MasterKategori, dto.masterKategoriId),
            satuan: em.getReference(MasterSatuan, dto.masterSatuanId),
            quantity: dto.quantity,
            minQuality: dto.minQuality,
            neededDate: dto.neededDate,
            offerDeadline: dto.offerDeadline,
            note: dto.note || null,
            createdBy: em.getReference(User, caller.userId),
          });
          em.persist(permintaan);
          await em.flush();
          return permintaan.id;
        });
        return serializePermintaan(await this.findOrFail(id));
      } catch (error) {
        if (
          error instanceof UniqueConstraintViolationException &&
          attempt < REQUEST_NUMBER_ATTEMPTS
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  async update(
    caller: AuthenticatedUser,
    id: string,
    dto: UpdatePermintaanDto,
  ) {
    await this.assertMastersExist(dto.masterKategoriId, dto.masterSatuanId);

    return this.mutateBeforeOffers(caller, id, (permintaan, em) => {
      assertTenderDates(
        dto.neededDate ?? dateOnly(permintaan.neededDate),
        dto.offerDeadline ?? dateOnly(permintaan.offerDeadline),
      );
      if (dto.itemName !== undefined) permintaan.itemName = dto.itemName;
      if (dto.masterKategoriId) {
        permintaan.kategori = em.getReference(
          MasterKategori,
          dto.masterKategoriId,
          { wrapped: true },
        );
      }
      if (dto.masterSatuanId) {
        permintaan.satuan = em.getReference(MasterSatuan, dto.masterSatuanId, {
          wrapped: true,
        });
      }
      if (dto.quantity !== undefined) permintaan.quantity = dto.quantity;
      if (dto.minQuality !== undefined) permintaan.minQuality = dto.minQuality;
      if (dto.neededDate !== undefined) permintaan.neededDate = dto.neededDate;
      if (dto.offerDeadline !== undefined) {
        permintaan.offerDeadline = dto.offerDeadline;
      }
      if (dto.note !== undefined) permintaan.note = dto.note || null;
    });
  }

  cancel(caller: AuthenticatedUser, id: string, dto: CancelPermintaanDto) {
    return this.mutateBeforeOffers(caller, id, (permintaan) => {
      permintaan.status = PermintaanStatus.DIBATALKAN;
      permintaan.cancellationReason = dto.reason;
      permintaan.closedAt = new Date();
    });
  }

  // Ubah atau batalkan hanya selama permintaan terbuka dan belum ada penawaran yang masuk.
  // Baris permintaan dikunci; tengkulak yang menawar mengunci baris yang sama, jadi keduanya tidak bisa balapan.
  private async mutateBeforeOffers(
    caller: AuthenticatedUser,
    id: string,
    apply: (permintaan: Permintaan, em: EntityManager) => void,
  ) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    await expireOverduePermintaan(this.em);
    await this.em.transactional(async (em) => {
      const permintaan = await em.findOne(
        Permintaan,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!permintaan) {
        throw new NotFoundException('Permintaan tidak ditemukan');
      }
      if (permintaan.kitchen.id !== kitchen.id) {
        throw new ForbiddenException('Permintaan ini bukan milik dapur Anda');
      }
      if (!isOpen(permintaan)) {
        throw new BadRequestException(
          `Aksi ini tidak bisa dilakukan untuk permintaan berstatus ${PERMINTAAN_STATUS_LABEL[permintaan.status]}`,
        );
      }
      const offerCount = await em.count(Penawaran, {
        permintaan: id,
        status: PenawaranStatus.DIAJUKAN,
      });
      if (offerCount > 0) {
        throw new BadRequestException(
          'Permintaan sudah mendapat penawaran, tidak bisa diubah atau dibatalkan',
        );
      }
      apply(permintaan, em);
    });
    return serializePermintaan(await this.findOrFail(id));
  }

  private async summarize(kitchenId: string) {
    // execute() mengembalikan any; tipe baris ditentukan di sini.
    const rows = (await this.em
      .getConnection()
      .execute(
        'SELECT status, COUNT(*) AS count FROM permintaan WHERE kitchen_id = ? GROUP BY status',
        [kitchenId],
      )) as { status: PermintaanStatus; count: number | string }[];
    const counts = Object.fromEntries(
      Object.values(PermintaanStatus).map((s) => [s, 0]),
    ) as Record<PermintaanStatus, number>;
    for (const row of rows) {
      counts[row.status] = Number(row.count);
    }
    return { counts };
  }

  // Jumlah penawaran yang masuk per permintaan (tidak termasuk yang ditarik).
  private async offerCounts(ids: string[]) {
    const counts = new Map<string, number>();
    if (ids.length === 0) return counts;
    const rows = (await this.em.getConnection().execute(
      `SELECT permintaan_id AS id, COUNT(*) AS count FROM penawaran
         WHERE permintaan_id IN (${ids.map(() => '?').join(',')}) AND status <> ?
         GROUP BY permintaan_id`,
      [...ids, PenawaranStatus.DITARIK],
    )) as { id: string; count: number | string }[];
    for (const row of rows) counts.set(row.id, Number(row.count));
    return counts;
  }

  // Penawaran milik tengkulak pemanggil per permintaan. Tengkulak tidak melihat penawaran lain.
  // Paling banyak satu penawaran yang tidak ditarik per permintaan; itu yang ditampilkan,
  // kalau semuanya ditarik, yang terakhir.
  private async myOffers(userId: string, ids: string[]) {
    const result = new Map<string, Penawaran>();
    if (ids.length === 0) return result;
    const tengkulak = await this.em.findOne(Tengkulak, { user: userId });
    if (!tengkulak) return result;
    const offers = await this.em.find(
      Penawaran,
      { tengkulak: tengkulak.id, permintaan: { $in: ids } },
      { orderBy: { createdAt: 'desc' } },
    );
    const withdrawn = (o: Penawaran) =>
      (o.status as PenawaranStatus) === PenawaranStatus.DITARIK;
    for (const offer of offers) {
      const current = result.get(offer.permintaan.id);
      if (!current || (withdrawn(current) && !withdrawn(offer))) {
        result.set(offer.permintaan.id, offer);
      }
    }
    return result;
  }

  private async assertOwnKitchen(
    caller: AuthenticatedUser,
    permintaan: Permintaan,
  ) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    if (permintaan.kitchen.id !== kitchen.id) {
      throw new NotFoundException('Permintaan tidak ditemukan');
    }
  }

  private async assertMastersExist(kategoriId?: string, satuanId?: string) {
    const [kategoriCount, satuanCount] = await Promise.all([
      kategoriId ? this.em.count(MasterKategori, { id: kategoriId }) : 1,
      satuanId ? this.em.count(MasterSatuan, { id: satuanId }) : 1,
    ]);
    if (kategoriCount === 0) {
      throw new NotFoundException('Kategori tidak ditemukan');
    }
    if (satuanCount === 0) {
      throw new NotFoundException('Satuan tidak ditemukan');
    }
  }

  // Format PR-YYMM-NNN, urut per bulan.
  private async nextRequestNumber(em: EntityManager): Promise<string> {
    const [year, month] = todayInJakarta().split('-');
    const prefix = `PR-${year.slice(2)}${month}-`;

    const last = await em.findOne(
      Permintaan,
      { requestNumber: { $like: `${prefix}%` } },
      { orderBy: { requestNumber: 'desc' } },
    );
    const next = last
      ? parseInt(last.requestNumber.slice(prefix.length), 10) + 1
      : 1;
    return `${prefix}${String(next).padStart(3, '0')}`;
  }

  private async findOrFail(id: string) {
    const permintaan = await this.em.findOne(
      Permintaan,
      { id },
      { populate: PERMINTAAN_POPULATE, refresh: true },
    );
    if (!permintaan) {
      throw new NotFoundException('Permintaan tidak ditemukan');
    }
    return permintaan;
  }
}
