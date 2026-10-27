import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { primaryRoleOf, roleNamesOf, serializeUser } from './user.serializer';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { UserRole } from '@App/enum/role.enum';
import { UserStatus } from '@App/enum/user-status.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { SALT_ROUNDS } from '@App/common/constants/password.constant';
import { hashToken } from '@App/common/utils/hash-token.util';
import { generateRandomToken } from '@App/common/utils/random-token.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';
import {
  findKitchensForUser,
  findKitchensForUsers,
  KitchenRef,
  requireCallerKitchen,
} from '@App/common/utils/kitchen-scope.util';
import { EmailService } from '@App/email/email.service';

const ACTIVATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// null = Superadmin, semua dapur terlihat.
function visibleKitchens(kitchens: KitchenRef[], viewerKitchenId: string | null) {
  return viewerKitchenId === null
    ? kitchens
    : kitchens.filter((k) => k.id === viewerKitchenId);
}

@Injectable()
export class UsersService {
  constructor(
    private readonly em: EntityManager,
    private readonly emailService: EmailService,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.em.findOne(User, { email }, { populate: ['roles'] });
  }

  async findById(userId: string): Promise<User | null> {
    return this.em.findOne(User, { id: userId }, { populate: ['roles'] });
  }

  async getProfile(userId: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }
    return serializeUser(user, await findKitchensForUser(this.em, user.id));
  }

  async findAll(caller: AuthenticatedUser, dto: ListUsersDto) {
    const where: FilterQuery<User> = {};

    let viewerKitchenId: string | null = null;
    if (!caller.roles.includes(UserRole.ADMIN)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      viewerKitchenId = kitchen.id;
      where.id = { $in: await this.findUserIdsInKitchen(kitchen) };
    }
    if (dto.search) {
      const pattern = `%${dto.search}%`;
      where.$or = [{ name: { $like: pattern } }, { email: { $like: pattern } }];
    }
    if (dto.role) {
      where.roles = { name: dto.role };
    }
    if (dto.status) {
      where.status = dto.status;
    }

    const [users, total] = await this.em.findAndCount(User, where, {
      populate: ['roles'],
      populateWhere: 'all',
      orderBy: { createdAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });
    const kitchens = await findKitchensForUsers(
      this.em,
      users.map((u) => u.id),
    );

    return {
      items: users.map((u) =>
        serializeUser(
          u,
          visibleKitchens(kitchens.get(u.id) ?? [], viewerKitchenId),
        ),
      ),
      meta: {
        total,
        page: dto.page,
        limit: dto.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  async create(caller: AuthenticatedUser, dto: CreateUsersDto) {
    let kitchenIds = dto.kitchenIds ?? [];

    if (!caller.roles.includes(UserRole.ADMIN)) {
      if (dto.role === UserRole.ADMIN) {
        throw new ForbiddenException(
          'Akuntan Dapur tidak dapat membuat akun Superadmin',
        );
      }
      // Akuntan Dapur selalu menambah akun ke dapurnya sendiri.
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      kitchenIds = [kitchen.id];
    }

    const { user, activationToken } = await this.createPendingUser({
      name: dto.name,
      email: dto.email,
      role: dto.role,
    });
    await this.assignKitchens(user, dto.role, kitchenIds, []);
    await this.em.flush();

    await this.emailService.sendActivation(user.email, user.name, activationToken);
    return serializeUser(
      user,
      await this.kitchensVisibleTo(caller, user.id),
    );
  }

  async update(caller: AuthenticatedUser, userId: string, dto: UpdateUsersDto) {
    const user = await this.findTargetUser(caller, userId);

    // Data tengkulak hanya diubah tengkulak sendiri (lewat profilnya), bukan oleh dapur.
    if (
      !caller.roles.includes(UserRole.ADMIN) &&
      roleNamesOf(user).includes(UserRole.TENGKULAK)
    ) {
      throw new ForbiddenException(
        'Data tengkulak hanya bisa diubah oleh tengkulak itu sendiri',
      );
    }

    if (dto.kitchenIds !== undefined && !caller.roles.includes(UserRole.ADMIN)) {
      throw new ForbiddenException(
        'Hanya Superadmin yang dapat mengubah penugasan dapur',
      );
    }

    if (dto.email !== undefined && dto.email !== user.email) {
      await this.ensureEmailAvailable(dto.email, user.id);
      user.email = dto.email;
    }
    if (dto.name !== undefined) {
      user.name = dto.name;
    }
    if (dto.password) {
      user.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    }

    const role = primaryRoleOf(user);
    if (dto.kitchenIds !== undefined && role) {
      const current = await findKitchensForUser(this.em, user.id);
      await this.assignKitchens(user, role, dto.kitchenIds, current);
    }

    // Profil Tengkulak ikut sinkron dengan akunnya.
    if (roleNamesOf(user).includes(UserRole.TENGKULAK)) {
      const profile = await this.em.findOne(Tengkulak, { user: user.id });
      if (profile) {
        profile.name = user.name;
        profile.email = user.email;
      }
    }

    await this.em.flush();
    return serializeUser(
      user,
      await this.kitchensVisibleTo(caller, user.id),
    );
  }

  // Superadmin melihat semua dapur akun; Akuntan/Kepala Dapur hanya dapurnya sendiri.
  private async kitchensVisibleTo(caller: AuthenticatedUser, userId: string) {
    const kitchens = await findKitchensForUser(this.em, userId);
    if (caller.roles.includes(UserRole.ADMIN)) {
      return kitchens;
    }
    const own = await requireCallerKitchen(this.em, caller.userId);
    return visibleKitchens(kitchens, own.id);
  }

  async remove(caller: AuthenticatedUser, userId: string) {
    if (userId === caller.userId) {
      throw new BadRequestException('Anda tidak dapat menghapus akun sendiri');
    }

    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    const kepalaOf = await this.em.findOne(Kitchen, { kepalaDapur: user.id });
    if (kepalaOf) {
      throw new ConflictException(
        `Pengguna ini masih menjadi Kepala Dapur ${kepalaOf.name}. Hapus dapurnya dulu.`,
      );
    }

    // Relasi lain dibereskan FK: user_roles & kitchen_akuntan cascade,
    // tengkulak.user / files.uploaded_by / orders.created_by jadi NULL.
    await this.em.remove(user).flush();

    return `Success delete user ${user.name}`;
  }

  // Hanya Superadmin (dibatasi di controller).
  async updateStatus(caller: AuthenticatedUser, userId: string, dto: UpdateUserStatusDto) {
    if (userId === caller.userId) {
      throw new BadRequestException('Anda tidak dapat mengubah status akun sendiri');
    }

    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }
    if (user.status === UserStatus.MENUNGGU_AKTIVASI) {
      throw new BadRequestException(
        'Akun ini belum diaktifkan pemiliknya. Kirim ulang link aktivasi bila perlu.',
      );
    }

    if (user.status !== dto.status) {
      user.status = dto.status;
      if (dto.status === UserStatus.NONAKTIF) {
        // Sesi yang sedang berjalan langsung diputus.
        user.refreshTokenHash = null;
        user.tokenVersion += 1;
      }
      await this.em.flush();
    }

    return serializeUser(user, await findKitchensForUser(this.em, user.id));
  }

  async resendActivation(caller: AuthenticatedUser, userId: string) {
    const user = await this.findTargetUser(caller, userId);
    if (user.status !== UserStatus.MENUNGGU_AKTIVASI) {
      throw new BadRequestException('Akun ini sudah aktif');
    }

    const token = this.setActivationToken(user);
    await this.em.flush();

    await this.emailService.sendActivation(user.email, user.name, token);
    return { message: 'Link aktivasi berhasil dikirim ulang' };
  }

  async updateRefreshTokenHash(
    userId: string,
    refreshTokenHash: string | null,
  ): Promise<void> {
    const user = await this.em.findOneOrFail(User, { id: userId });
    user.refreshTokenHash = refreshTokenHash;
    await this.em.flush();
  }

  // Dipakai juga oleh modul Dapur & Tengkulak. Tidak flush, pemanggil yang flush
  // lalu mengirim email aktivasi pakai token yang dikembalikan.
  async createPendingUser(data: { name: string; email: string; role: UserRole }) {
    await this.ensureEmailAvailable(data.email);

    const role = await this.em.findOne(Role, { name: data.role });
    if (!role) {
      throw new BadRequestException(`Role ${data.role} belum ada di database`);
    }

    const user = this.em.create(User, {
      name: data.name,
      email: data.email,
      // Password acak yang tidak diketahui siapa pun, diganti user saat aktivasi.
      password: await bcrypt.hash(generateRandomToken(), SALT_ROUNDS),
      status: UserStatus.MENUNGGU_AKTIVASI,
      tokenVersion: 0,
    });
    user.roles.add(role);
    const activationToken = this.setActivationToken(user);
    this.em.persist(user);

    return { user, activationToken };
  }

  async ensureEmailAvailable(email: string, exceptUserId?: string) {
    const existing = await this.em.findOne(User, { email });
    if (existing && existing.id !== exceptUserId) {
      throw new ConflictException('Email sudah terdaftar');
    }
  }

  private setActivationToken(user: User): string {
    const token = generateRandomToken();
    user.activationTokenHash = hashToken(token);
    user.activationExpiresAt = new Date(Date.now() + ACTIVATION_TTL_MS);
    return token;
  }

  // User yang boleh diubah pemanggil. Akuntan Dapur hanya user di dapurnya, dan bukan Superadmin.
  private async findTargetUser(caller: AuthenticatedUser, userId: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    if (!caller.roles.includes(UserRole.ADMIN)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      const allowedIds = await this.findUserIdsInKitchen(kitchen);
      if (!allowedIds.includes(user.id)) {
        throw new ForbiddenException('User ini bukan anggota dapur Anda');
      }
    }

    return user;
  }

  // Kepala Dapur, Akuntan Dapur, dan Tengkulak (yang punya akun) di satu dapur, tanpa Superadmin.
  private async findUserIdsInKitchen(kitchen: Kitchen): Promise<string[]> {
    await this.em.populate(kitchen, ['akuntanDapur']);
    const tengkulak = await this.em.find(Tengkulak, {
      kitchens: kitchen.id,
      user: { $ne: null },
    });

    const ids = new Set<string>([
      kitchen.kepalaDapur.id,
      ...kitchen.akuntanDapur.getItems().map((u) => u.id),
      ...tengkulak.map((t) => t.user!.id),
    ]);

    const admins = await this.em.find(User, {
      id: { $in: [...ids] },
      roles: { name: UserRole.ADMIN },
    });
    admins.forEach((admin) => ids.delete(admin.id));

    return [...ids];
  }

  // Aturan penugasan: Kepala/Akuntan Dapur maks. 1 dapur, Tengkulak boleh banyak, Superadmin tidak punya dapur.
  // Tidak flush.
  private async assignKitchens(
    user: User,
    role: UserRole,
    kitchenIds: string[],
    currentKitchens: KitchenRef[],
  ) {
    const ids = [...new Set(kitchenIds)];

    if (role === UserRole.ADMIN) {
      if (ids.length > 0) {
        throw new BadRequestException('Superadmin tidak ditugaskan ke dapur');
      }
      return;
    }
    if (
      (role === UserRole.KEPALA_DAPUR || role === UserRole.AKUNTAN_DAPUR) &&
      ids.length > 1
    ) {
      throw new BadRequestException(
        'Kepala/Akuntan Dapur hanya bisa ditugaskan ke satu dapur',
      );
    }

    const kitchens =
      ids.length > 0
        ? await this.em.find(
            Kitchen,
            { id: { $in: ids } },
            { populate: ['akuntanDapur'] },
          )
        : [];
    if (kitchens.length !== ids.length) {
      throw new NotFoundException('Dapur tidak ditemukan');
    }

    if (role === UserRole.KEPALA_DAPUR) {
      const currentId = currentKitchens[0]?.id ?? null;
      const targetId = ids[0] ?? null;
      if (currentId === targetId) {
        return;
      }
      if (currentId) {
        throw new BadRequestException(
          'Kepala Dapur yang sudah punya dapur tidak dapat dipindah',
        );
      }
      // Setiap dapur selalu punya Kepala Dapur (wajib saat dapur dibuat).
      throw new ConflictException(
        `Dapur ${kitchens[0].name} sudah memiliki Kepala Dapur`,
      );
    }

    if (role === UserRole.AKUNTAN_DAPUR) {
      const assigned = await this.em.find(
        Kitchen,
        { akuntanDapur: user.id },
        { populate: ['akuntanDapur'] },
      );
      for (const kitchen of assigned) {
        if (!ids.includes(kitchen.id)) {
          kitchen.akuntanDapur.remove(user);
        }
      }
      for (const kitchen of kitchens) {
        if (!kitchen.akuntanDapur.contains(user)) {
          kitchen.akuntanDapur.add(user);
        }
      }
      return;
    }

    if (role === UserRole.TENGKULAK) {
      const profile = await getOrCreateTengkulakProfile(this.em, user);
      profile.kitchens.set(kitchens);
    }
  }
}
