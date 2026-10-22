import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { Kitchen } from './entities/kitchen.entity';
import { CreateKitchenDto } from './dto/create-kitchen.dto';
import { UpdateKitchenDto } from './dto/update-kitchen.dto';
import { User } from '@App/users/entities/user.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { Order } from '@App/orders/entities/order.entity';
import { UsersService } from '@App/users/users.service';
import { roleNamesOf } from '@App/users/user.serializer';
import { UserRole } from '@App/enum/role.enum';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { EmailService } from '@App/email/email.service';

@Injectable()
export class KitchenService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
  ) {}

  async findAll({ page, limit }: PaginationDto) {
    const [kitchens, total] = await this.em.findAndCount(
      Kitchen,
      {},
      {
        populate: ['kepalaDapur', 'akuntanDapur'],
        orderBy: { createdAt: 'desc' },
        limit,
        offset: (page - 1) * limit,
      },
    );

    const items = await Promise.all(kitchens.map((k) => this.serialize(k)));
    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // User role kepala_dapur yang belum memimpin dapur mana pun.
  async findAvailableKepalaDapur() {
    const assigned = await this.em.find(Kitchen, {});
    const assignedIds = assigned.map((k) => k.kepalaDapur.id);

    const users = await this.em.find(
      User,
      {
        roles: { name: UserRole.KEPALA_DAPUR },
        ...(assignedIds.length > 0 && { id: { $nin: assignedIds } }),
      },
      { orderBy: { name: 'asc' } },
    );
    return users.map((u) => ({ id: u.id, name: u.name, email: u.email }));
  }

  async create(dto: CreateKitchenDto) {
    if (Boolean(dto.kepalaDapurId) === Boolean(dto.kepalaDapurBaru)) {
      throw new BadRequestException(
        'Isi salah satu: kepalaDapurId atau kepalaDapurBaru',
      );
    }

    let kepalaDapur: User;
    let activationToken: string | null = null;

    if (dto.kepalaDapurId) {
      const user = await this.usersService.findById(dto.kepalaDapurId);
      if (!user) {
        throw new NotFoundException('Akun Kepala Dapur tidak ditemukan');
      }
      if (!roleNamesOf(user).includes(UserRole.KEPALA_DAPUR)) {
        throw new BadRequestException('Akun ini bukan Kepala Dapur');
      }
      const existing = await this.em.findOne(Kitchen, { kepalaDapur: user.id });
      if (existing) {
        throw new ConflictException(
          `${user.name} sudah menjadi Kepala Dapur ${existing.name}`,
        );
      }
      kepalaDapur = user;
    } else {
      const created = await this.usersService.createPendingUser({
        name: dto.kepalaDapurBaru!.name,
        email: dto.kepalaDapurBaru!.email,
        role: UserRole.KEPALA_DAPUR,
      });
      kepalaDapur = created.user;
      activationToken = created.activationToken;
    }

    const kitchen = this.em.create(Kitchen, {
      name: dto.name,
      address: dto.address,
      kepalaDapur,
    });
    await this.em.persist(kitchen).flush();

    if (activationToken) {
      await this.emailService.sendActivation(
        kepalaDapur.email,
        kepalaDapur.name,
        activationToken,
      );
    }

    await this.em.populate(kitchen, ['kepalaDapur', 'akuntanDapur']);
    return this.serialize(kitchen);
  }

  async update(kitchenId: string, dto: UpdateKitchenDto) {
    const kitchen = await this.findOrFail(kitchenId);
    this.em.assign(kitchen, dto);
    await this.em.flush();
    return this.serialize(kitchen);
  }

  async remove(kitchenId: string) {
    const kitchen = await this.findOrFail(kitchenId);

    // Kepala Dapur tidak dihitung: ikut lepas bersama dapurnya dan bisa dipakai lagi di dapur lain.
    const tengkulakWithAccount = await this.em.count(Tengkulak, {
      kitchens: kitchen.id,
      user: { $ne: null },
    });
    if (kitchen.akuntanDapur.count() > 0 || tengkulakWithAccount > 0) {
      throw new ConflictException(
        'Dapur masih memiliki pengguna. Pindahkan atau hapus akunnya dulu.',
      );
    }

    const orderCount = await this.em.count(Order, { kitchen: kitchen.id });
    if (orderCount > 0) {
      throw new ConflictException(
        'Dapur sudah memiliki riwayat pesanan sehingga tidak dapat dihapus.',
      );
    }

    // Hubungan ke tengkulak tanpa akun (tengkulak_kitchens) ikut terhapus lewat FK cascade.
    await this.em.remove(kitchen).flush();
    return `Success delete kitchen ${kitchen.name}`;
  }

  private async findOrFail(kitchenId: string) {
    const kitchen = await this.em.findOne(
      Kitchen,
      { id: kitchenId },
      { populate: ['kepalaDapur', 'akuntanDapur'] },
    );
    if (!kitchen) {
      throw new NotFoundException('Dapur tidak ditemukan');
    }
    return kitchen;
  }

  // Butuh kepalaDapur & akuntanDapur sudah di-populate.
  private async serialize(kitchen: Kitchen) {
    const kepala = kitchen.kepalaDapur.getEntity();
    const tengkulakCount = await this.em.count(Tengkulak, {
      kitchens: kitchen.id,
    });

    return {
      id: kitchen.id,
      name: kitchen.name,
      address: kitchen.address,
<<<<<<< HEAD
      kepalaDapurId: kepala.id,
      kepalaDapurName: kepala.name,
      kepalaDapurEmail: kepala.email,
      kepalaDapurStatus: kepala.status,
      akuntanDapur: kitchen.akuntanDapur.getItems().map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status,
      })),
      tengkulakCount,
      createdAt: kitchen.createdAt,
      updatedAt: kitchen.updatedAt,
=======
      // Dapur bisa sementara tanpa kepala (mis. akun kepala dapurnya dihapus).
      kepalaDapurId: kitchen.kepalaDapur?.id ?? null,
      kepalaDapurName: kitchen.kepalaDapur?.name ?? null,
      kepalaDapurEmail: kitchen.kepalaDapur?.email ?? null,
      kepalaDapurStatus: kitchen.kepalaDapur?.status ?? null,
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    };
  }
}
