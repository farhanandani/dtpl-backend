import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate, PaginatedResult } from '@App/common/utils/paginate.util';
import { UserRole } from '@App/enum/role.enum';

const SALT_ROUNDS = 10;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: EntityRepository<Role>,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ email }, { populate: ['roles'] });
  }

  async findById(userId: string): Promise<User | null> {
    return this.userRepository.findOne({ id: userId }, { populate: ['roles'] });
  }

  async findAll(dto: PaginationDto): Promise<PaginatedResult<User>> {
    return paginate(this.userRepository, dto, undefined, {
      populate: ['roles'],
    });
  }

  async findOne(userId: string): Promise<User> {
    return this.userRepository.findOneOrFail(
      { id: userId },
      { populate: ['roles'] },
    );
  }

  async create(dto: CreateUsersDto): Promise<User> {
    const existing = await this.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const user = this.userRepository.create({
      email: dto.email,
      password: hashedPassword,
      name: dto.name,
      roles: [],
    });

    await this.userRepository.getEntityManager().persist(user);
    await this.userRepository.getEntityManager().flush();

    return user;
  }

  async update(userId: string, dto: UpdateUsersDto): Promise<User> {
    const user = await this.userRepository.findOneOrFail(
      { id: userId },
      { populate: ['roles', 'kitchen'] },
    );

    if (dto.password) {
      dto.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    }

    const { roles, ...rest } = dto;
    this.userRepository.assign(user, rest);

    if (roles) {
      const isRemovingKepalaDapur =
        user.kitchen && !roles.includes(UserRole.KEPALA_DAPUR);
      if (isRemovingKepalaDapur) {
        throw new BadRequestException(
          'User ini masih jadi kepala dapur di sebuah dapur. Lepas dulu dari dapur itu sebelum copot role kepala_dapur',
        );
      }

      const roleEntities = await this.roleRepository.find({
        name: { $in: roles },
      });
      user.roles.set(roleEntities);
    }

    await this.userRepository.getEntityManager().flush();

    return user;
  }

  async remove(userId: string) {
    const user = await this.userRepository.findOneOrFail({ id: userId });
    await this.userRepository.getEntityManager().remove(user);
    await this.userRepository.getEntityManager().flush();

    return `Success delete user ${user.name}`;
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
}
