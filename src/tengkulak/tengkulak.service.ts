import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import { Tengkulak } from './entities/tengkulak.entity';
import {
  CreateTengkulakDto,
  SearchTengkulakDto,
  UpdateTengkulakDto,
} from './dto/create-tengkulak.dto';
import { Product } from '@App/products/entities/product.entity';
import { User } from '@App/users/entities/user.entity';
import { UsersService } from '@App/users/users.service';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { EmailService } from '@App/email/email.service';

@Injectable()
export class TengkulakService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
  ) {}

  // Superadmin melihat semua tengkulak; Akuntan/Kepala Dapur hanya yang terhubung ke dapurnya.
  // null = Superadmin.
  private async viewerKitchenId(caller: AuthenticatedUser): Promise<string | null> {
    if (caller.roles.includes(UserRole.ADMIN)) {
      return null;
    }
    return (await requireCallerKitchen(this.em, caller.userId)).id;
  }

  // Dapur: bawaan hanya tengkulak yang terhubung ke dapur pemanggil; scope=semua mencari di semua tengkulak,
  // sama seperti katalog yang menampilkan produk dari semua tengkulak.
  async findAll(caller: AuthenticatedUser, dto: SearchTengkulakDto) {
    const { page, limit } = dto;
    const viewerKitchenId = await this.viewerKitchenId(caller);

    const where: FilterQuery<Tengkulak> = {};
    if (viewerKitchenId && dto.scope === 'dapur_saya') {
      where.kitchens = viewerKitchenId;
    }
    if (dto.search) {
      const pattern = `%${dto.search}%`;
      where.$or = [
        { name: { $like: pattern } },
        { businessType: { $like: pattern } },
        { address: { $like: pattern } },
        { postalCode: { $like: pattern } },
        { phone: { $like: pattern } },
        { operationalArea: { $like: pattern } },
        { id: { $in: await this.findSellerIds({ name: { $like: pattern } }) } },
      ];
    }
    if (dto.area) {
      where.operationalArea = { $like: `%${dto.area}%` };
    }
    if (dto.masterKategoriId) {
      where.id = {
        $in: await this.findSellerIds({ kategori: dto.masterKategoriId }),
      };
    }

    const [items, total] = await this.em.findAndCount(Tengkulak, where, {
      populate: ['kitchens', 'user'],
      populateWhere: 'all',
      orderBy:
        dto.sort === 'nama'
          ? { name: 'asc', createdAt: 'desc' }
          : { createdAt: 'desc' },
      limit,
      offset: (page - 1) * limit,
    });

    return {
      items: await Promise.all(
        items.map((t) => this.serialize(t, viewerKitchenId)),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // Daftar area unik dari tengkulak yang terlihat pemanggil, untuk pilihan filter.
  async findAreas(caller: AuthenticatedUser): Promise<string[]> {
    const viewerKitchenId = await this.viewerKitchenId(caller);
    const rows = await this.em.find(
      Tengkulak,
      {
        operationalArea: { $ne: null },
        ...(viewerKitchenId ? { kitchens: viewerKitchenId } : {}),
      },
      { fields: ['operationalArea'] },
    );

    // "Bogor, Depok" dipecah jadi dua area; huruf besar/kecil dianggap sama.
    const areas = new Map<string, string>();
    for (const row of rows) {
      for (const area of (row.operationalArea ?? '').split(',')) {
        const name = area.trim();
        if (name && !areas.has(name.toLowerCase())) {
          areas.set(name.toLowerCase(), name);
        }
      }
    }
    return [...areas.values()].sort((a, b) => a.localeCompare(b, 'id'));
  }

  // Tengkulak yang punya produk tampil di katalog sesuai filter. Produk yang disembunyikan tidak ikut dicari.
  private async findSellerIds(filter: FilterQuery<Product>): Promise<string[]> {
    const products = await this.em.find(
      Product,
      { $and: [{ isVisible: true }, filter] },
      { fields: ['tengkulak'] },
    );
    return [...new Set(products.map((p) => p.tengkulak.id))];
  }

  // Cari di semua dapur, supaya tengkulak yang sudah terdaftar cukup dihubungkan, bukan dibuat ulang.
  async lookupByPhone(caller: AuthenticatedUser, phone: string) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const tengkulak = await this.em.findOne(
      Tengkulak,
      { phone },
      { populate: ['kitchens', 'user'] },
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
      operationalArea: dto.operationalArea?.trim() || null,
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
      { populate: ['kitchens', 'user'] },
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

  // Hanya tengkulak yang terhubung ke dapur pemanggil. Tengkulak dapur lain dijawab 404.
  async update(caller: AuthenticatedUser, tengkulakId: string, dto: UpdateTengkulakDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    const tengkulak = await this.em.findOne(
      Tengkulak,
      { id: tengkulakId, kitchens: kitchen.id },
      { populate: ['kitchens', 'user'], populateWhere: 'all' },
    );
    if (!tengkulak) {
      throw new NotFoundException('Tengkulak tidak ditemukan');
    }

    if (dto.phone !== undefined && dto.phone !== tengkulak.phone) {
      const existing = await this.em.findOne(Tengkulak, { phone: dto.phone });
      if (existing && existing.id !== tengkulak.id) {
        throw new ConflictException('Nomor HP sudah dipakai tengkulak lain');
      }
      tengkulak.phone = dto.phone;
    }

    // Nama & email akun login ikut sinkron dengan profilnya.
    const user = tengkulak.user?.getEntity() ?? null;
    if (dto.email !== undefined && dto.email !== tengkulak.email) {
      if (user) {
        await this.usersService.ensureEmailAvailable(dto.email, user.id);
        user.email = dto.email;
      }
      tengkulak.email = dto.email;
    }
    if (dto.name !== undefined) {
      tengkulak.name = dto.name;
      if (user) {
        user.name = dto.name;
      }
    }
    if (dto.businessType !== undefined) tengkulak.businessType = dto.businessType;
    if (dto.postalCode !== undefined) tengkulak.postalCode = dto.postalCode;
    if (dto.address !== undefined) tengkulak.address = dto.address;
    if (dto.operationalArea !== undefined) {
      tengkulak.operationalArea = dto.operationalArea.trim() || null;
    }

    await this.em.flush();
    return this.serialize(tengkulak, kitchen.id);
  }

  // Butuh `kitchens` dan `user` sudah di-populate. Dapur lain tempat tengkulak terdaftar
  // tidak ditampilkan ke dapur pemanggil (viewerKitchenId null = Superadmin, semua tampil).
  private async serialize(tengkulak: Tengkulak, viewerKitchenId: string | null) {
    const catalogProductCount = await this.em.count(Product, {
      tengkulak: tengkulak.id,
      isVisible: true,
    });

    const linkedToMyKitchen = tengkulak.kitchens
      .getItems()
      .some((k) => k.id === viewerKitchenId);

    return {
      id: tengkulak.id,
      name: tengkulak.name,
      businessType: tengkulak.businessType ?? '',
      phone: tengkulak.phone ?? '',
      address: tengkulak.address ?? '',
      postalCode: tengkulak.postalCode ?? '',
      email: tengkulak.email,
      operationalArea: tengkulak.operationalArea,
      hasAccount: tengkulak.user != null,
      // null = tidak punya akun login.
      accountStatus: tengkulak.user?.getEntity().status ?? null,
      // false = belum terhubung ke dapur pemanggil (bisa dihubungkan lewat link-kitchen).
      linkedToMyKitchen,
      kitchens: tengkulak.kitchens
        .getItems()
        .filter((k) => viewerKitchenId === null || k.id === viewerKitchenId)
        .map((k) => ({ id: k.id, name: k.name })),
      catalogProductCount,
      createdAt: tengkulak.createdAt,
      updatedAt: tengkulak.updatedAt,
    };
  }
}
