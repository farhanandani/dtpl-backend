import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { Kitchen } from './entities/kitchen.entity';
import { User } from '@App/users/entities/user.entity';
import { CreateKitchenDto } from './dto/create-kitchen.dto';
import { UpdateKitchenDto } from './dto/update-kitchen.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate } from '@App/common/utils/paginate.util';
import { UserRole } from '@App/enum/role.enum';

@Injectable()
export class KitchenService {
  constructor(
    @InjectRepository(Kitchen)
    private readonly kitchenRepository: EntityRepository<Kitchen>,
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
  ) {}

  async create(dto: CreateKitchenDto) {
    const kepalaDapur = await this.findKepalaDapurOrFail(dto.kepalaDapurId);

    const kitchen = this.kitchenRepository.create({
      name: dto.name,
      address: dto.address,
      kepalaDapur,
    });

    await this.kitchenRepository.getEntityManager().persist(kitchen);
    await this.kitchenRepository.getEntityManager().flush();

    return this.toResponse(kitchen);
  }

  async findAvailableKepalaDapur() {
    const users = await this.userRepository.find({
      roles: { name: UserRole.KEPALA_DAPUR },
      kitchen: null,
    });

    return users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
    }));
  }

  async findAll(paginationDto: PaginationDto) {
    const result = await paginate(
      this.kitchenRepository,
      paginationDto,
      undefined,
      {
        populate: ['kepalaDapur'],
      },
    );

    return { ...result, items: result.items.map((k) => this.toResponse(k)) };
  }

  async findOne(id: string) {
    const kitchen = await this.findKitchenOrFail(id);
    return this.toResponse(kitchen);
  }

  async update(id: string, dto: UpdateKitchenDto) {
    const kitchen = await this.findKitchenOrFail(id);

    if (dto.kepalaDapurId) {
      kitchen.kepalaDapur = await this.findKepalaDapurOrFail(
        dto.kepalaDapurId,
        kitchen.id,
      );
    }
    if (dto.name) {
      kitchen.name = dto.name;
    }
    if (dto.address) {
      kitchen.address = dto.address;
    }

    await this.kitchenRepository.getEntityManager().flush();

    return this.toResponse(kitchen);
  }

  async remove(id: string) {
    const kitchen = await this.findKitchenOrFail(id);
    await this.kitchenRepository.getEntityManager().remove(kitchen);
    await this.kitchenRepository.getEntityManager().flush();

    return `Success delete kitchen ${kitchen.name}`;
  }

  private async findKitchenOrFail(id: string): Promise<Kitchen> {
    return this.kitchenRepository.findOneOrFail(
      { id },
      { populate: ['kepalaDapur'] },
    );
  }

  private async findKepalaDapurOrFail(
    userId: string,
    excludeKitchenId?: string,
  ): Promise<User> {
    const user = await this.userRepository.findOne(
      { id: userId },
      { populate: ['roles'] },
    );
    if (!user) {
      throw new NotFoundException('User kepala dapur tidak ditemukan');
    }

    const isKepalaDapur = user.roles
      .getItems()
      .some((role) => role.name === UserRole.KEPALA_DAPUR);
    if (!isKepalaDapur) {
      throw new BadRequestException(
        'User yang dipilih belum punya role kepala_dapur',
      );
    }

    const existingKitchen = await this.kitchenRepository.findOne({
      kepalaDapur: userId,
    });
    if (existingKitchen && existingKitchen.id !== excludeKitchenId) {
      throw new BadRequestException(
        'User ini sudah jadi kepala dapur di dapur lain',
      );
    }

    return user;
  }

  private toResponse(kitchen: Kitchen) {
    return {
      id: kitchen.id,
      createdAt: kitchen.createdAt,
      updatedAt: kitchen.updatedAt,
      name: kitchen.name,
      address: kitchen.address,
      // Dapur bisa sementara tanpa kepala (mis. akun kepala dapurnya dihapus).
      kepalaDapurId: kitchen.kepalaDapur?.id ?? null,
      kepalaDapurName: kitchen.kepalaDapur?.name ?? null,
      kepalaDapurEmail: kitchen.kepalaDapur?.email ?? null,
      kepalaDapurStatus: kitchen.kepalaDapur?.status ?? null,
    };
  }
}
