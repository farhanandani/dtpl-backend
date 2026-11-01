import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository, FilterQuery, LockMode } from '@mikro-orm/core';
import { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { normalizeWhitespace } from '@App/common/utils/normalize-text.util';
import { paginate } from '@App/common/utils/paginate.util';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Order } from '@App/orders/entities/order.entity';
import { BiayaLayananRule } from './entities/biaya-layanan-rule.entity';
import { pilihAturan, validasiAturan } from './biaya-layanan.util';
import { toKandidat } from './resolve-biaya-layanan.util';
import { CreateBiayaLayananRuleDto } from './dto/create-biaya-layanan-rule.dto';
import { UpdateBiayaLayananRuleDto } from './dto/update-biaya-layanan-rule.dto';
import { ListBiayaLayananQueryDto } from './dto/biaya-layanan-query.dto';

@Injectable()
export class BiayaLayananService {
  constructor(
    @InjectRepository(BiayaLayananRule)
    private readonly ruleRepository: EntityRepository<BiayaLayananRule>,
  ) {}

  private get em() {
    return this.ruleRepository.getEntityManager();
  }

  async create(dto: CreateBiayaLayananRuleDto) {
    const name = normalizeWhitespace(dto.name);
    const kitchenId = dto.kitchenId ?? null;

    this.assertBentukAturan({
      scope: dto.scope,
      kitchenId,
      calculationType: dto.calculationType,
      value: dto.value,
      minimumFee: dto.minimumFee,
    });
    await this.ensureNameNotDuplicate(name);
    if (kitchenId) {
      await this.assertKitchenExists(kitchenId);
    }

    const rule = await this.em.transactional(async (em) => {
      await this.assertTidakAdaAturanAktifLain(dto.scope, kitchenId);
      const created = em.create(BiayaLayananRule, {
        name,
        scope: dto.scope,
        kitchen: kitchenId ? em.getReference(Kitchen, kitchenId) : null,
        calculationType: dto.calculationType,
        value: dto.value,
        minimumFee: dto.minimumFee ?? 0,
        isActive: true,
        description: dto.description ?? null,
      });
      em.persist(created);
      return created;
    });

    return this.toResponse(rule, 0);
  }

  async findAll(query: ListBiayaLayananQueryDto) {
    const where: FilterQuery<BiayaLayananRule> = {};
    if (query.scope) {
      where.scope = query.scope;
    }
    if (query.kitchenId) {
      where.kitchen = query.kitchenId;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive === 'true';
    }

    const pagination: PaginationDto = {
      page: query.page,
      limit: query.limit,
    };
    const result = await paginate(this.ruleRepository, pagination, where, {
      populate: ['kitchen'],
    });

    const items = await Promise.all(
      result.items.map(async (rule) =>
        this.toResponse(rule, await this.countOrders(rule.id)),
      ),
    );
    return { ...result, items };
  }

  async findOne(id: string) {
    const rule = await this.findRuleOrFail(id);
    return this.toResponse(rule, await this.countOrders(rule.id));
  }

  async update(id: string, dto: UpdateBiayaLayananRuleDto) {
    const rule = await this.findRuleOrFail(id);

    // Partial digabung dengan nilai tersimpan dulu, baru diperiksa sebagai satu kesatuan:
    // mengubah jenis perhitungan saja bisa membuat nilai lama jadi tidak sah.
    const scope = dto.scope ?? rule.scope;
    const calculationType = dto.calculationType ?? rule.calculationType;
    const value = dto.value ?? Number(rule.value);
    const minimumFee = dto.minimumFee ?? Number(rule.minimumFee);
    const kitchenId =
      dto.kitchenId !== undefined
        ? dto.kitchenId
        : scope === BiayaLayananScope.SEMUA_DAPUR
          ? null
          : (rule.kitchen?.id ?? null);

    this.assertBentukAturan({
      scope,
      kitchenId,
      calculationType,
      value,
      minimumFee,
    });

    if (dto.name) {
      const name = normalizeWhitespace(dto.name);
      await this.ensureNameNotDuplicate(name, rule.id);
      rule.name = name;
    }
    if (kitchenId) {
      await this.assertKitchenExists(kitchenId);
    }

    const sasaranBerubah =
      scope !== rule.scope || kitchenId !== (rule.kitchen?.id ?? null);

    await this.em.transactional(async (em) => {
      if (sasaranBerubah && rule.isActive) {
        await this.assertTidakAdaAturanAktifLain(scope, kitchenId, rule.id);
      }
      rule.scope = scope;
      rule.kitchen = kitchenId
        ? em.getReference(Kitchen, kitchenId, { wrapped: true })
        : null;
      rule.calculationType = calculationType;
      rule.value = value;
      rule.minimumFee = minimumFee;
      if (dto.description !== undefined) {
        rule.description = dto.description ?? null;
      }
      em.persist(rule);
    });

    return this.toResponse(rule, await this.countOrders(rule.id));
  }

  async setStatus(id: string, isActive: boolean) {
    const rule = await this.findRuleOrFail(id);
    if (rule.isActive === isActive) {
      return this.toResponse(rule, await this.countOrders(rule.id));
    }

    await this.em.transactional(async (em) => {
      if (isActive) {
        await this.assertTidakAdaAturanAktifLain(
          rule.scope,
          rule.kitchen?.id ?? null,
          rule.id,
        );
      }
      rule.isActive = isActive;
      em.persist(rule);
    });

    return this.toResponse(rule, await this.countOrders(rule.id));
  }

  async remove(id: string) {
    const rule = await this.findRuleOrFail(id);
    const orderCount = await this.countOrders(rule.id);
    if (orderCount > 0) {
      throw new ConflictException(
        `Aturan ini sudah dipakai ${orderCount} pesanan, jadi tidak bisa dihapus. ` +
          'Nonaktifkan saja supaya pesanan lama tetap punya riwayat tarifnya.',
      );
    }

    await this.em.remove(rule).flush();
    return `Success delete aturan biaya layanan ${rule.name}`;
  }

  /**
   * Tarif yang berlaku untuk dapur pemanggil. Dipakai frontend untuk pratinjau biaya
   * sebelum pesanan dibuat; nilai yang mengikat tetap yang dihitung server saat pesanan
   * dibuat dan saat pesanan diterima tengkulak.
   */
  async berlakuUntukPemanggil(caller: AuthenticatedUser) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const rules = await this.ruleRepository.find({
      isActive: true,
      $or: [
        { scope: BiayaLayananScope.SEMUA_DAPUR },
        { scope: BiayaLayananScope.DAPUR_TERTENTU, kitchen: kitchen.id },
      ],
    });

    const terpilih = pilihAturan(rules.map(toKandidat), kitchen.id);
    if (!terpilih) {
      return {
        kitchenId: kitchen.id,
        ruleId: null,
        calculationType: null,
        value: null,
        minimumFee: null,
      };
    }
    return {
      kitchenId: kitchen.id,
      ruleId: terpilih.id,
      calculationType: terpilih.calculationType,
      value: terpilih.value,
      minimumFee: terpilih.minimumFee,
    };
  }

  private assertBentukAturan(input: {
    scope: BiayaLayananScope;
    kitchenId: string | null;
    calculationType: CreateBiayaLayananRuleDto['calculationType'];
    value: number;
    minimumFee?: number;
  }) {
    const pesan = validasiAturan(input);
    if (pesan) {
      throw new BadRequestException(pesan);
    }
  }

  /**
   * Hanya boleh ada satu aturan aktif per sasaran, supaya tarif tidak ambigu.
   * Diperiksa di dalam transaksi dengan lock baris kandidat, supaya dua Superadmin
   * yang menyimpan bersamaan tidak sama-sama lolos.
   */
  private async assertTidakAdaAturanAktifLain(
    scope: BiayaLayananScope,
    kitchenId: string | null,
    excludeId?: string,
  ) {
    const where: FilterQuery<BiayaLayananRule> = {
      scope,
      isActive: true,
      kitchen: kitchenId,
    };
    const aktif = await this.em.find(BiayaLayananRule, where, {
      lockMode: LockMode.PESSIMISTIC_WRITE,
    });
    const bentrok = aktif.find((r) => r.id !== excludeId);
    if (bentrok) {
      throw new ConflictException(
        `Sudah ada aturan aktif untuk sasaran ini: "${bentrok.name}". ` +
          'Nonaktifkan aturan itu dulu, atau ubah nilainya.',
      );
    }
  }

  private async assertKitchenExists(kitchenId: string) {
    const ada = await this.em.count(Kitchen, { id: kitchenId });
    if (ada === 0) {
      throw new NotFoundException('Dapur tidak ditemukan');
    }
  }

  private countOrders(ruleId: string): Promise<number> {
    return this.em.count(Order, { feeRule: ruleId });
  }

  private async findRuleOrFail(id: string): Promise<BiayaLayananRule> {
    const rule = await this.ruleRepository.findOne(
      { id },
      { populate: ['kitchen'] },
    );
    if (!rule) {
      throw new NotFoundException('Aturan biaya layanan tidak ditemukan');
    }
    return rule;
  }

  private async ensureNameNotDuplicate(
    normalizedName: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.ruleRepository.find(
      {},
      { fields: ['id', 'name'] },
    );
    const duplikat = existing.some(
      (r) =>
        r.id !== excludeId &&
        r.name.toLowerCase() === normalizedName.toLowerCase(),
    );
    if (duplikat) {
      throw new ConflictException(
        'Nama aturan biaya layanan sudah digunakan. Gunakan nama lain.',
      );
    }
  }

  // orderCount > 0 berarti aturan tidak bisa dihapus lagi; frontend menonaktifkan tombol hapus.
  private toResponse(rule: BiayaLayananRule, orderCount: number) {
    const kitchen = rule.kitchen?.isInitialized()
      ? rule.kitchen.getEntity()
      : null;
    return {
      id: rule.id,
      createdAt: rule.createdAt,
      updatedAt: rule.updatedAt,
      name: rule.name,
      scope: rule.scope,
      kitchen: kitchen ? { id: kitchen.id, name: kitchen.name } : null,
      calculationType: rule.calculationType,
      value: Number(rule.value),
      minimumFee: Number(rule.minimumFee),
      isActive: rule.isActive,
      description: rule.description,
      orderCount,
    };
  }
}
