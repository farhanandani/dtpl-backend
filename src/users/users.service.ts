import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
<<<<<<< HEAD
import { EntityManager, FilterQuery } from '@mikro-orm/core';
=======
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { ConfigService } from '@nestjs/config';
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { User } from './entities/user.entity';
<<<<<<< HEAD
=======
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { primaryRoleOf, roleNamesOf, serializeUser } from './user.serializer';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { UserRole } from '@App/enum/role.enum';
import { UserStatus } from '@App/enum/user-status.enum';
<<<<<<< HEAD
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
=======
import { EmailService } from '@App/email/email.service';
import { activationEmailTemplate } from '@App/email/templates/activation.template';
import { hashToken } from '@App/common/utils/hash-token.util';

const SALT_ROUNDS = 10;
const ACTIVATION_EXPIRES_IN_HOURS = 24;
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d

@Injectable()
export class UsersService {
  constructor(
<<<<<<< HEAD
    private readonly em: EntityManager,
=======
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: EntityRepository<Role>,
    @InjectRepository(Kitchen)
    private readonly kitchenRepository: EntityRepository<Kitchen>,
    private readonly configService: ConfigService,
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    private readonly emailService: EmailService,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
<<<<<<< HEAD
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

    if (!caller.roles.includes(UserRole.ADMIN)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      where.id = { $in: await this.findUserIdsInKitchen(kitchen) };
    }
    if (dto.search) {
      const pattern = `%${dto.search}%`;
      where.$or = [{ name: { $like: pattern } }, { email: { $like: pattern } }];
    }
    if (dto.role) {
      where.roles = { name: dto.role };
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
=======
    return this.userRepository.findOne(
      { email },
      { populate: ['roles', 'kitchen', 'kitchens'] },
    );
  }

  async findById(userId: string): Promise<User | null> {
    return this.userRepository.findOne(
      { id: userId },
      { populate: ['roles', 'kitchen', 'kitchens'] },
    );
  }

  async findAll(dto: PaginationDto): Promise<PaginatedResult<UserResponse>> {
    const result = await paginate(this.userRepository, dto, undefined, {
      populate: ['roles', 'kitchen', 'kitchens'],
    });

    return {
      ...result,
      items: result.items.map((user) => this.toResponse(user)),
    };
  }

  async findOne(userId: string): Promise<UserResponse> {
    const user = await this.userRepository.findOneOrFail(
      { id: userId },
      { populate: ['roles', 'kitchen', 'kitchens'] },
    );
    return this.toResponse(user);
  }

  async create(dto: CreateUsersDto): Promise<UserResponse> {
    const existing = await this.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const role = await this.roleRepository.findOneOrFail({ name: dto.role });
    const kitchenIds = dto.kitchenIds ?? [];
    this.validateKitchenCardinality(dto.role, kitchenIds);

    const activationToken = randomBytes(32).toString('hex');
    const activationExpiresAt = new Date(
      Date.now() + ACTIVATION_EXPIRES_IN_HOURS * 60 * 60 * 1000,
    );

    const user = this.userRepository.create({
      email: dto.email,
      name: dto.name,
      roles: [role],
      status: UserStatus.MENUNGGU_AKTIVASI,
      activationTokenHash: hashToken(activationToken),
      activationExpiresAt,
    });

    if (dto.role === UserRole.KEPALA_DAPUR) {
      if (kitchenIds[0]) {
        await this.assignAsKepalaDapur(kitchenIds[0], user);
      }
    } else if (kitchenIds.length > 0) {
      const kitchens = await this.findKitchensOrFail(kitchenIds);
      user.kitchens.set(kitchens);
    }

    await this.userRepository.getEntityManager().persist(user);
    await this.userRepository.getEntityManager().flush();

    const activationUrl = `${this.configService.get<string>('frontendUrl')}/activate?token=${activationToken}`;
    await this.emailService.sendMail(
      user.email,
      'Aktivasi Akun PanenHub',
      `Klik link berikut untuk mengaktifkan akun kamu: ${activationUrl}`,
      activationEmailTemplate(activationUrl),
    );

    return this.toResponse(user);
  }

  async update(userId: string, dto: UpdateUsersDto): Promise<UserResponse> {
    const user = await this.userRepository.findOneOrFail(
      { id: userId },
      { populate: ['roles', 'kitchen', 'kitchens'] },
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    );

    return {
      items: users.map((u) => serializeUser(u, kitchens.get(u.id) ?? [])),
      meta: {
        total,
        page: dto.page,
        limit: dto.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

<<<<<<< HEAD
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
=======
    const { kitchenIds, ...rest } = dto;
    this.userRepository.assign(user, rest);

    if (kitchenIds !== undefined) {
      const role = user.roles.getItems()[0]?.name;
      if (role === UserRole.KEPALA_DAPUR || role === UserRole.ADMIN) {
        throw new BadRequestException(
          'Dapur untuk role ini tidak dapat diubah lewat edit user',
        );
      }

      this.validateKitchenCardinality(role ?? UserRole.TENGKULAK, kitchenIds);
      const kitchens = await this.findKitchensOrFail(kitchenIds);
      user.kitchens.set(kitchens);
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    }

    const { user, activationToken } = await this.createPendingUser({
      name: dto.name,
      email: dto.email,
      role: dto.role,
    });
    await this.assignKitchens(user, dto.role, kitchenIds, []);
    await this.em.flush();

<<<<<<< HEAD
    await this.emailService.sendActivation(user.email, user.name, activationToken);
    return serializeUser(user, await findKitchensForUser(this.em, user.id));
=======
    return this.toResponse(user);
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  }

  async update(caller: AuthenticatedUser, userId: string, dto: UpdateUsersDto) {
    const user = await this.findTargetUser(caller, userId);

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
    return serializeUser(user, await findKitchensForUser(this.em, user.id));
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

<<<<<<< HEAD
  async resendActivation(caller: AuthenticatedUser, userId: string) {
    const user = await this.findTargetUser(caller, userId);
=======
  async resendActivation(userId: string): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    if (user.status !== UserStatus.MENUNGGU_AKTIVASI) {
      throw new BadRequestException('Akun ini sudah aktif');
    }

<<<<<<< HEAD
    const token = this.setActivationToken(user);
    await this.em.flush();

    await this.emailService.sendActivation(user.email, user.name, token);
    return { message: 'Link aktivasi berhasil dikirim ulang' };
=======
    const activationToken = randomBytes(32).toString('hex');
    user.activationTokenHash = hashToken(activationToken);
    user.activationExpiresAt = new Date(
      Date.now() + ACTIVATION_EXPIRES_IN_HOURS * 60 * 60 * 1000,
    );
    await this.userRepository.getEntityManager().flush();

    const activationUrl = `${this.configService.get<string>('frontendUrl')}/activate?token=${activationToken}`;
    await this.emailService.sendMail(
      user.email,
      'Aktivasi Akun PanenHub',
      `Klik link berikut untuk mengaktifkan akun kamu: ${activationUrl}`,
      activationEmailTemplate(activationUrl),
    );
  }

  async findByActivationTokenHash(
    activationTokenHash: string,
  ): Promise<User | null> {
    return this.userRepository.findOne({ activationTokenHash });
  }

  async activateAccount(userId: string, password: string): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    user.password = await bcrypt.hash(password, SALT_ROUNDS);
    user.status = UserStatus.AKTIF;
    user.activationTokenHash = null;
    user.activationExpiresAt = null;
    await this.userRepository.getEntityManager().flush();
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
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

  private validateKitchenCardinality(role: UserRole, kitchenIds: string[]) {
    if (role === UserRole.ADMIN) {
      if (kitchenIds.length > 0) {
        throw new BadRequestException('Admin tidak terikat ke dapur mana pun');
      }
      return;
    }

    if (role === UserRole.KEPALA_DAPUR) {
      if (kitchenIds.length > 1) {
        throw new BadRequestException(
          'Kepala Dapur hanya bisa ditugaskan ke 1 dapur',
        );
      }
      return;
    }

    if (role === UserRole.AKUNTAN_DAPUR) {
      if (kitchenIds.length !== 1) {
        throw new BadRequestException(
          'Akuntan Dapur wajib ditugaskan ke tepat 1 dapur',
        );
      }
      return;
    }

    // tengkulak
    if (kitchenIds.length < 1) {
      throw new BadRequestException(
        'Tengkulak wajib ditugaskan ke minimal 1 dapur',
      );
    }
  }

  private async assignAsKepalaDapur(
    kitchenId: string,
    user: User,
  ): Promise<void> {
    const kitchen = await this.kitchenRepository.findOne(
      { id: kitchenId },
      { populate: ['kepalaDapur'] },
    );
    if (!kitchen) {
      throw new BadRequestException('Dapur tidak ditemukan');
    }
    if (kitchen.kepalaDapur) {
      throw new BadRequestException('Dapur ini sudah punya Kepala Dapur');
    }

    kitchen.kepalaDapur = user;
    user.kitchen = kitchen;
  }

  private async findKitchensOrFail(kitchenIds: string[]): Promise<Kitchen[]> {
    const uniqueIds = [...new Set(kitchenIds)];
    const kitchens = await this.kitchenRepository.find({
      id: { $in: uniqueIds },
    });
    if (kitchens.length !== uniqueIds.length) {
      throw new BadRequestException('Salah satu dapur tidak ditemukan');
    }
    return kitchens;
  }

  private toResponse(user: User): UserResponse {
    const roleName = user.roles.getItems()[0]?.name;

    let kitchens: { id: string; name: string }[] = [];
    if (roleName === UserRole.KEPALA_DAPUR) {
      kitchens = user.kitchen
        ? [{ id: user.kitchen.id, name: user.kitchen.name }]
        : [];
    } else if (
      roleName === UserRole.AKUNTAN_DAPUR ||
      roleName === UserRole.TENGKULAK
    ) {
      kitchens = user.kitchens
        .getItems()
        .map((kitchen) => ({ id: kitchen.id, name: kitchen.name }));
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      roles: user.roles.getItems().map((role) => ({
        id: role.id,
        name: role.name,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
      })),
      kitchens,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}

export interface UserResponse {
  id: string;
  email: string;
  name: string;
  roles: { id: string; name: UserRole; createdAt: Date; updatedAt: Date }[];
  kitchens: { id: string; name: string }[];
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}
