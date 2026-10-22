import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { User } from './entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate, PaginatedResult } from '@App/common/utils/paginate.util';
import { UserRole } from '@App/enum/role.enum';
import { UserStatus } from '@App/enum/user-status.enum';
import { EmailService } from '@App/email/email.service';
import { activationEmailTemplate } from '@App/email/templates/activation.template';
import { hashToken } from '@App/common/utils/hash-token.util';

const SALT_ROUNDS = 10;
const ACTIVATION_EXPIRES_IN_HOURS = 24;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: EntityRepository<Role>,
    @InjectRepository(Kitchen)
    private readonly kitchenRepository: EntityRepository<Kitchen>,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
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
    );

    if (dto.password) {
      dto.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    }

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
    }

    await this.userRepository.getEntityManager().flush();

    return this.toResponse(user);
  }

  async remove(userId: string) {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    await this.userRepository.getEntityManager().remove(user);
    await this.userRepository.getEntityManager().flush();

    return `Success delete user ${user.name}`;
  }

  async resendActivation(userId: string): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    if (user.status !== UserStatus.MENUNGGU_AKTIVASI) {
      throw new BadRequestException('Akun ini sudah aktif');
    }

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
  }

  async updateRefreshTokenHash(
    userId: string,
    refreshTokenHash: string | null,
  ): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    user.refreshTokenHash = refreshTokenHash;
    await this.userRepository.getEntityManager().flush();
  }

  // Dipanggil saat logout — menaikkan tokenVersion supaya accessToken yang
  // sudah terbit (dan masih "valid" secara signature/expiry) langsung
  // ditolak oleh JwtStrategy, tidak nunggu expire sendiri.
  async revokeTokens(userId: string): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    user.refreshTokenHash = null;
    user.tokenVersion += 1;
    await this.userRepository.getEntityManager().flush();
  }

  async findByResetPasswordTokenHash(
    resetPasswordTokenHash: string,
  ): Promise<User | null> {
    return this.userRepository.findOne({ resetPasswordTokenHash });
  }

  async setResetPasswordToken(
    userId: string,
    resetPasswordTokenHash: string,
    resetPasswordExpiresAt: Date,
  ): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    user.resetPasswordTokenHash = resetPasswordTokenHash;
    user.resetPasswordExpiresAt = resetPasswordExpiresAt;
    await this.userRepository.getEntityManager().flush();
  }

  async resetPassword(userId: string, newPassword: string): Promise<void> {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    user.password = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    user.refreshTokenHash = null;
    await this.userRepository.getEntityManager().flush();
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
