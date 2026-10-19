import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { MasterSubKategori } from './entities/master-sub-kategori.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { CreateMasterSubKategoriDto } from './dto/create-master-sub-kategori.dto';
import { UpdateMasterSubKategoriDto } from './dto/update-master-sub-kategori.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate } from '@App/common/utils/paginate.util';
import { normalizeWhitespace } from '@App/common/utils/normalize-text.util';

@Injectable()
export class MasterSubKategoriService {
  constructor(
    @InjectRepository(MasterSubKategori)
    private readonly masterSubKategoriRepository: EntityRepository<MasterSubKategori>,
    @InjectRepository(MasterKategori)
    private readonly masterKategoriRepository: EntityRepository<MasterKategori>,
  ) {}

  async create(dto: CreateMasterSubKategoriDto) {
    const kategori = await this.findKategoriOrFail(dto.masterKategoriId);
    const name = normalizeWhitespace(dto.name);
    await this.ensureNameNotDuplicate(kategori.id, name);

    const masterSubKategori = this.masterSubKategoriRepository.create({
      name,
      description: dto.description,
      icon: dto.icon,
      kategori,
    });

    await this.masterSubKategoriRepository
      .getEntityManager()
      .persist(masterSubKategori);
    await this.masterSubKategoriRepository.getEntityManager().flush();

    return this.toResponse(masterSubKategori);
  }

  async findAll(paginationDto: PaginationDto, masterKategoriId?: string) {
    const where = masterKategoriId ? { kategori: masterKategoriId } : {};
    const result = await paginate(
      this.masterSubKategoriRepository,
      paginationDto,
      where,
      { populate: ['kategori'] },
    );

    return { ...result, items: result.items.map((s) => this.toResponse(s)) };
  }

  async findOne(id: string) {
    const masterSubKategori = await this.findMasterSubKategoriOrFail(id);
    return this.toResponse(masterSubKategori);
  }

  async update(id: string, dto: UpdateMasterSubKategoriDto) {
    const masterSubKategori = await this.findMasterSubKategoriOrFail(id);

    const kategori = dto.masterKategoriId
      ? await this.findKategoriOrFail(dto.masterKategoriId)
      : masterSubKategori.kategori;

    if (dto.name) {
      const name = normalizeWhitespace(dto.name);
      await this.ensureNameNotDuplicate(
        kategori.id,
        name,
        masterSubKategori.id,
      );
      masterSubKategori.name = name;
    } else if (dto.masterKategoriId) {
      await this.ensureNameNotDuplicate(
        kategori.id,
        masterSubKategori.name,
        masterSubKategori.id,
      );
    }

    if (dto.masterKategoriId) {
      masterSubKategori.kategori = kategori;
    }
    if (dto.description !== undefined) {
      masterSubKategori.description = dto.description;
    }
    if (dto.icon) {
      masterSubKategori.icon = dto.icon;
    }

    await this.masterSubKategoriRepository.getEntityManager().flush();

    return this.toResponse(masterSubKategori);
  }

  async remove(id: string) {
    const masterSubKategori = await this.findMasterSubKategoriOrFail(id);
    await this.masterSubKategoriRepository
      .getEntityManager()
      .remove(masterSubKategori);
    await this.masterSubKategoriRepository.getEntityManager().flush();

    return `Success delete master sub kategori ${masterSubKategori.name}`;
  }

  private async findMasterSubKategoriOrFail(
    id: string,
  ): Promise<MasterSubKategori> {
    return this.masterSubKategoriRepository.findOneOrFail(
      { id },
      { populate: ['kategori'] },
    );
  }

  private async findKategoriOrFail(id: string): Promise<MasterKategori> {
    return this.masterKategoriRepository.findOneOrFail({ id });
  }

  private async ensureNameNotDuplicate(
    kategoriId: string,
    normalizedName: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.masterSubKategoriRepository.find(
      { kategori: kategoriId },
      { fields: ['id', 'name'] },
    );

    const isDuplicate = existing.some(
      (s) =>
        s.id !== excludeId &&
        s.name.toLowerCase() === normalizedName.toLowerCase(),
    );

    if (isDuplicate) {
      throw new ConflictException(
        'Nama sub-kategori sudah digunakan di kategori ini. Gunakan nama lain.',
      );
    }
  }

  private toResponse(masterSubKategori: MasterSubKategori) {
    return {
      id: masterSubKategori.id,
      createdAt: masterSubKategori.createdAt,
      updatedAt: masterSubKategori.updatedAt,
      name: masterSubKategori.name,
      description: masterSubKategori.description,
      icon: masterSubKategori.icon,
      masterKategoriId: masterSubKategori.kategori.id,
      masterKategoriName: masterSubKategori.kategori.name,
    };
  }
}
