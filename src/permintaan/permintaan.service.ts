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
import {
  CancelPermintaanDto,
  CreatePermintaanDto,
  PermintaanQueryDto,
  UpdatePermintaanDto,
} from './dto/permintaan.dto';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { MasterSatuan } from '@App/master-satuan/entities/master-satuan.entity';
import { User } from '@App/users/entities/user.entity';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';

const PERMINTAAN_POPULATE = [
  'kitchen',
  'kategori',
  'satuan',
  'createdBy',
] as const;
const REQUEST_NUMBER_ATTEMPTS = 3;

const STATUS_LABEL: Record<PermintaanStatus, string> = {
  [PermintaanStatus.TERBUKA]: 'Terbuka',
  [PermintaanStatus.TERPENUHI]: 'Terpenuhi',
  [PermintaanStatus.DIBATALKAN]: 'Dibatalkan',
};

// Tanggal hari ini di WIB, format YYYY-MM-DD.
function todayInJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );
}

function isDapur(caller: AuthenticatedUser) {
  return (
    caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
    caller.roles.includes(UserRole.KEPALA_DAPUR)
  );
}

function isOpen(permintaan: Permintaan) {
  return (permintaan.status as PermintaanStatus) === PermintaanStatus.TERBUKA;
}

@Injectable()
export class PermintaanService {
  constructor(private readonly em: EntityManager) {}

  // Dapur melihat semua permintaan dapurnya. Tengkulak melihat permintaan terbuka dari semua dapur
  // yang tanggal butuhnya belum lewat, supaya bisa menjangkau dapur di luar jaringannya.
  async findAll(caller: AuthenticatedUser, dto: PermintaanQueryDto) {
    const { page, limit, search, status, masterKategoriId, sort } = dto;
    const where: FilterQuery<Permintaan> = {};
    let kitchenId: string | null = null;

    if (isDapur(caller)) {
      kitchenId = (await requireCallerKitchen(this.em, caller.userId)).id;
      where.kitchen = kitchenId;
      if (status) where.status = status;
    } else {
      where.status = PermintaanStatus.TERBUKA;
      where.neededDate = { $gte: todayInJakarta() };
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

    const [[items, total], summary] = await Promise.all([
      this.em.findAndCount(Permintaan, where, {
        populate: PERMINTAAN_POPULATE,
        orderBy:
          sort === 'terbaru'
            ? { createdAt: 'desc' }
            : { neededDate: 'asc', createdAt: 'asc' },
        limit,
        offset: (page - 1) * limit,
      }),
      kitchenId ? this.summarize(kitchenId) : Promise.resolve(null),
    ]);

    return {
      items: items.map((p) => this.serialize(p)),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      // Hanya untuk dapur: jumlah permintaan per status.
      summary,
    };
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

  async findOne(caller: AuthenticatedUser, id: string) {
    const permintaan = await this.findOrFail(id);
    if (isDapur(caller)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      if (permintaan.kitchen.id !== kitchen.id) {
        throw new NotFoundException('Permintaan tidak ditemukan');
      }
    } else if (!isOpen(permintaan)) {
      // Permintaan yang sudah ditutup tidak lagi dibagikan ke tengkulak.
      throw new NotFoundException('Permintaan tidak ditemukan');
    }
    return this.serialize(permintaan);
  }

  async create(caller: AuthenticatedUser, dto: CreatePermintaanDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    this.assertNeededDate(dto.neededDate);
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
            neededDate: dto.neededDate,
            note: dto.note || null,
            createdBy: em.getReference(User, caller.userId),
          });
          em.persist(permintaan);
          await em.flush();
          return permintaan.id;
        });
        return this.serialize(await this.findOrFail(id));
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

  // Hanya permintaan terbuka yang bisa diubah.
  async update(
    caller: AuthenticatedUser,
    id: string,
    dto: UpdatePermintaanDto,
  ) {
    if (dto.neededDate) this.assertNeededDate(dto.neededDate);
    await this.assertMastersExist(dto.masterKategoriId, dto.masterSatuanId);

    return this.mutate(caller, id, (permintaan, em) => {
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
      if (dto.neededDate !== undefined) permintaan.neededDate = dto.neededDate;
      if (dto.note !== undefined) permintaan.note = dto.note || null;
    });
  }

  fulfill(caller: AuthenticatedUser, id: string) {
    return this.mutate(caller, id, (permintaan) => {
      permintaan.status = PermintaanStatus.TERPENUHI;
      permintaan.closedAt = new Date();
    });
  }

  cancel(caller: AuthenticatedUser, id: string, dto: CancelPermintaanDto) {
    return this.mutate(caller, id, (permintaan) => {
      permintaan.status = PermintaanStatus.DIBATALKAN;
      permintaan.cancellationReason = dto.reason;
      permintaan.closedAt = new Date();
    });
  }

  // Ubah permintaan terbuka milik dapur pemanggil, dikunci supaya dua aksi bersamaan tidak sama-sama lolos cek status.
  private async mutate(
    caller: AuthenticatedUser,
    id: string,
    apply: (permintaan: Permintaan, em: EntityManager) => void,
  ) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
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
          `Aksi ini tidak bisa dilakukan untuk permintaan berstatus ${STATUS_LABEL[permintaan.status]}`,
        );
      }
      apply(permintaan, em);
    });
    return this.serialize(await this.findOrFail(id));
  }

  private assertNeededDate(neededDate: string) {
    if (neededDate < todayInJakarta()) {
      throw new BadRequestException(
        'Tanggal butuh tidak boleh sebelum hari ini',
      );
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

  private serialize(permintaan: Permintaan) {
    const kitchen = permintaan.kitchen.getEntity();
    const kategori = permintaan.kategori.getEntity();
    const satuan = permintaan.satuan.getEntity();
    return {
      id: permintaan.id,
      requestNumber: permintaan.requestNumber,
      status: permintaan.status,
      itemName: permintaan.itemName,
      kategori: { id: kategori.id, name: kategori.name },
      satuan: { id: satuan.id, name: satuan.name, symbol: satuan.symbol },
      quantity: permintaan.quantity,
      neededDate: permintaan.neededDate,
      note: permintaan.note,
      cancellationReason: permintaan.cancellationReason,
      // Alamat ditampilkan supaya tengkulak bisa menilai jarak pengiriman.
      kitchen: { id: kitchen.id, name: kitchen.name, address: kitchen.address },
      createdByName: permintaan.createdBy?.getEntity().name ?? null,
      createdAt: permintaan.createdAt,
      updatedAt: permintaan.updatedAt,
      closedAt: permintaan.closedAt,
    };
  }
}
