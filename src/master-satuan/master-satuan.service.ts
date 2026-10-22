import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { MasterSatuan } from './entities/master-satuan.entity';
import { CreateMasterSatuanDto } from './dto/create-master-satuan.dto';
import { UpdateMasterSatuanDto } from './dto/update-master-satuan.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate } from '@App/common/utils/paginate.util';
import { normalizeWhitespace } from '@App/common/utils/normalize-text.util';
import { Product } from '@App/products/entities/product.entity';

@Injectable()
export class MasterSatuanService {
  constructor(
    @InjectRepository(MasterSatuan)
    private readonly masterSatuanRepository: EntityRepository<MasterSatuan>,
  ) {}

  async create(dto: CreateMasterSatuanDto) {
    const name = normalizeWhitespace(dto.name);
    await this.ensureNameNotDuplicate(name);

    const masterSatuan = this.masterSatuanRepository.create({
      name,
      symbol: dto.symbol,
      type: dto.type,
      description: dto.description,
    });

    await this.masterSatuanRepository.getEntityManager().persist(masterSatuan);
    await this.masterSatuanRepository.getEntityManager().flush();

    return this.toResponse(masterSatuan);
  }

  async findAll(paginationDto: PaginationDto) {
    const result = await paginate(this.masterSatuanRepository, paginationDto);

    const items = await Promise.all(
      result.items.map(async (s) =>
        this.toResponse(s, await this.countProducts(s.id)),
      ),
    );
    return { ...result, items };
  }

  async findOne(id: string) {
    const masterSatuan = await this.findMasterSatuanOrFail(id);
    return this.toResponse(
      masterSatuan,
      await this.countProducts(masterSatuan.id),
    );
  }

  async update(id: string, dto: UpdateMasterSatuanDto) {
    const masterSatuan = await this.findMasterSatuanOrFail(id);

    if (dto.name) {
      const name = normalizeWhitespace(dto.name);
      await this.ensureNameNotDuplicate(name, masterSatuan.id);
      masterSatuan.name = name;
    }
    if (dto.symbol) {
      masterSatuan.symbol = dto.symbol;
    }
    if (dto.type && dto.type !== masterSatuan.type) {
      // Produk satuan turunan menyimpan gramPerUnit, jadi jenis dikunci begitu satuan dipakai.
      if ((await this.countProducts(masterSatuan.id)) > 0) {
        throw new BadRequestException(
          'Jenis tidak dapat diubah karena satuan sudah dipakai produk.',
        );
      }
      masterSatuan.type = dto.type;
    }
    if (dto.description !== undefined) {
      masterSatuan.description = dto.description;
    }

    await this.masterSatuanRepository.getEntityManager().flush();

    return this.toResponse(
      masterSatuan,
      await this.countProducts(masterSatuan.id),
    );
  }

  async remove(id: string) {
    const masterSatuan = await this.findMasterSatuanOrFail(id);
    if ((await this.countProducts(masterSatuan.id)) > 0) {
      throw new ConflictException(
        'Satuan masih dipakai produk. Ubah atau hapus produknya terlebih dahulu.',
      );
    }
    await this.masterSatuanRepository.getEntityManager().remove(masterSatuan);
    await this.masterSatuanRepository.getEntityManager().flush();

    return `Success delete master satuan ${masterSatuan.name}`;
  }

  private countProducts(satuanId: string): Promise<number> {
    return this.masterSatuanRepository
      .getEntityManager()
      .count(Product, { satuan: satuanId });
  }

  private async findMasterSatuanOrFail(id: string): Promise<MasterSatuan> {
    return this.masterSatuanRepository.findOneOrFail({ id });
  }

  private async ensureNameNotDuplicate(
    normalizedName: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.masterSatuanRepository.find(
      {},
      { fields: ['id', 'name'] },
    );

    const isDuplicate = existing.some(
      (s) =>
        s.id !== excludeId &&
        s.name.toLowerCase() === normalizedName.toLowerCase(),
    );

    if (isDuplicate) {
      throw new ConflictException(
        'Nama satuan sudah digunakan. Gunakan nama lain.',
      );
    }
  }

  // productCount > 0 berarti jenis satuan sudah dikunci (frontend menonaktifkan pilihan jenis).
  private toResponse(masterSatuan: MasterSatuan, productCount = 0) {
    return {
      id: masterSatuan.id,
      createdAt: masterSatuan.createdAt,
      updatedAt: masterSatuan.updatedAt,
      name: masterSatuan.name,
      symbol: masterSatuan.symbol,
      type: masterSatuan.type,
      description: masterSatuan.description,
      productCount,
    };
  }
}
