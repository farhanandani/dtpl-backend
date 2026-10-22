import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { MasterKategori } from './entities/master-kategori.entity';
import { MasterSubKategori } from '@App/master-sub-kategori/entities/master-sub-kategori.entity';
import { CreateMasterKategoriDto } from './dto/create-master-kategori.dto';
import { UpdateMasterKategoriDto } from './dto/update-master-kategori.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate } from '@App/common/utils/paginate.util';
import { normalizeWhitespace } from '@App/common/utils/normalize-text.util';
import { Product } from '@App/products/entities/product.entity';

@Injectable()
export class MasterKategoriService {
  constructor(
    @InjectRepository(MasterKategori)
    private readonly masterKategoriRepository: EntityRepository<MasterKategori>,
    @InjectRepository(MasterSubKategori)
    private readonly masterSubKategoriRepository: EntityRepository<MasterSubKategori>,
  ) {}

  async create(dto: CreateMasterKategoriDto) {
    const name = normalizeWhitespace(dto.name);
    await this.ensureNameNotDuplicate(name);

    const masterKategori = this.masterKategoriRepository.create({
      name,
      description: dto.description,
      icon: dto.icon,
    });

    await this.masterKategoriRepository
      .getEntityManager()
      .persist(masterKategori);
    await this.masterKategoriRepository.getEntityManager().flush();

    return this.toResponse(masterKategori);
  }

  async findAll(paginationDto: PaginationDto) {
    const result = await paginate(this.masterKategoriRepository, paginationDto);

    return { ...result, items: result.items.map((k) => this.toResponse(k)) };
  }

  async findOne(id: string) {
    const masterKategori = await this.findMasterKategoriOrFail(id);
    return this.toResponse(masterKategori);
  }

  async update(id: string, dto: UpdateMasterKategoriDto) {
    const masterKategori = await this.findMasterKategoriOrFail(id);

    if (dto.name) {
      const name = normalizeWhitespace(dto.name);
      await this.ensureNameNotDuplicate(name, masterKategori.id);
      masterKategori.name = name;
    }
    if (dto.description !== undefined) {
      masterKategori.description = dto.description;
    }
    if (dto.icon) {
      masterKategori.icon = dto.icon;
    }

    await this.masterKategoriRepository.getEntityManager().flush();

    return this.toResponse(masterKategori);
  }

  async remove(id: string) {
    const masterKategori = await this.findMasterKategoriOrFail(id);

    const subKategoriCount = await this.masterSubKategoriRepository.count({
      kategori: id,
    });
    if (subKategoriCount > 0) {
      throw new ConflictException(
        'Kategori masih memiliki sub-kategori. Hapus atau pindahkan sub-kategorinya terlebih dahulu.',
      );
    }

    const productCount = await this.masterKategoriRepository
      .getEntityManager()
      .count(Product, { kategori: id });
    if (productCount > 0) {
      throw new ConflictException(
        'Kategori masih dipakai produk. Ubah atau hapus produknya terlebih dahulu.',
      );
    }

    await this.masterKategoriRepository
      .getEntityManager()
      .remove(masterKategori);
    await this.masterKategoriRepository.getEntityManager().flush();

    return `Success delete master kategori ${masterKategori.name}`;
  }

  private async findMasterKategoriOrFail(id: string): Promise<MasterKategori> {
    return this.masterKategoriRepository.findOneOrFail({ id });
  }

  private async ensureNameNotDuplicate(
    normalizedName: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.masterKategoriRepository.find(
      {},
      { fields: ['id', 'name'] },
    );

    const isDuplicate = existing.some(
      (k) =>
        k.id !== excludeId &&
        k.name.toLowerCase() === normalizedName.toLowerCase(),
    );

    if (isDuplicate) {
      throw new ConflictException(
        'Nama kategori sudah digunakan. Gunakan nama lain.',
      );
    }
  }

  private toResponse(masterKategori: MasterKategori) {
    return {
      id: masterKategori.id,
      createdAt: masterKategori.createdAt,
      updatedAt: masterKategori.updatedAt,
      name: masterKategori.name,
      description: masterKategori.description,
      icon: masterKategori.icon,
    };
  }
}
