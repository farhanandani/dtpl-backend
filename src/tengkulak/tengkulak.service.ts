import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { Tengkulak } from './entities/tengkulak.entity';
import { CreateTengkulakDto } from './dto/create-tengkulak.dto';
import { Product } from '@App/products/entities/product.entity';
import { User } from '@App/users/entities/user.entity';
import { UsersService } from '@App/users/users.service';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { EmailService } from '@App/email/email.service';

@Injectable()
export class TengkulakService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
  ) {}

  // Hanya tengkulak yang terhubung ke dapur pemanggil.
  async findAll(caller: AuthenticatedUser, { page, limit }: PaginationDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const [items, total] = await this.em.findAndCount(
      Tengkulak,
      { kitchens: kitchen.id },
      {
        populate: ['kitchens'],
        populateWhere: 'all',
        orderBy: { createdAt: 'desc' },
        limit,
        offset: (page - 1) * limit,
      },
    );

    return {
      items: await Promise.all(items.map((t) => this.serialize(t, kitchen.id))),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // Cari di semua dapur, supaya tengkulak yang sudah terdaftar cukup dihubungkan, bukan dibuat ulang.
  async lookupByPhone(caller: AuthenticatedUser, phone: string) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const tengkulak = await this.em.findOne(
      Tengkulak,
      { phone },
      { populate: ['kitchens'] },
    );
    return tengkulak ? this.serialize(tengkulak, kitchen.id) : null;
  }

  async create(caller: AuthenticatedUser, dto: CreateTengkulakDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);

    if (await this.em.findOne(Tengkulak, { phone: dto.phone })) {
      throw new ConflictException(
        'Nomor HP sudah terdaftar. Gunakan tombol Hubungkan di atas.',
      );
    }
    if (dto.createAccount && !dto.email) {
      throw new BadRequestException(
        'Email wajib diisi kalau ingin membuatkan akun',
      );
    }

    let user: User | null = null;
    let activationToken: string | null = null;
    if (dto.createAccount) {
      const created = await this.usersService.createPendingUser({
        name: dto.name,
        email: dto.email!,
        role: UserRole.TENGKULAK,
      });
      user = created.user;
      activationToken = created.activationToken;
    }

    const tengkulak = this.em.create(Tengkulak, {
      name: dto.name,
      businessType: dto.businessType,
      phone: dto.phone,
      postalCode: dto.postalCode,
      address: dto.address,
      email: dto.email ?? null,
      user,
    });
    tengkulak.kitchens.add(kitchen);
    await this.em.persist(tengkulak).flush();

    if (user && activationToken) {
      await this.emailService.sendActivation(user.email, user.name, activationToken);
    }
    return this.serialize(tengkulak, kitchen.id);
  }

  // Dapur user tengkulak diambil dari profil ini, jadi akunnya otomatis ikut terhubung.
  async linkToCallerKitchen(caller: AuthenticatedUser, tengkulakId: string) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const tengkulak = await this.em.findOne(
      Tengkulak,
      { id: tengkulakId },
      { populate: ['kitchens'] },
    );
    if (!tengkulak) {
      throw new NotFoundException('Tengkulak tidak ditemukan');
    }

    if (!tengkulak.kitchens.contains(kitchen)) {
      tengkulak.kitchens.add(kitchen);
      await this.em.flush();
    }
    return this.serialize(tengkulak, kitchen.id);
  }

  // Butuh `kitchens` sudah di-populate.
  // Dapur lain tempat tengkulak terdaftar tidak ditampilkan ke dapur pemanggil.
  private async serialize(tengkulak: Tengkulak, viewerKitchenId: string) {
    const catalogProductCount = await this.em.count(Product, {
      tengkulak: tengkulak.id,
      isVisible: true,
    });

    return {
      id: tengkulak.id,
      name: tengkulak.name,
      businessType: tengkulak.businessType ?? '',
      phone: tengkulak.phone ?? '',
      address: tengkulak.address ?? '',
      postalCode: tengkulak.postalCode ?? '',
      email: tengkulak.email,
      hasAccount: tengkulak.user != null,
      kitchens: tengkulak.kitchens
        .getItems()
        .filter((k) => k.id === viewerKitchenId)
        .map((k) => ({ id: k.id, name: k.name })),
      catalogProductCount,
      createdAt: tengkulak.createdAt,
      updatedAt: tengkulak.updatedAt,
    };
  }
}
