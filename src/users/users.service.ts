import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate, PaginatedResult } from '@App/common/utils/paginate.util';

const SALT_ROUNDS = 10;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ email });
  }

  async findById(userId: string): Promise<User | null> {
    return this.userRepository.findOne({ id: userId });
  }

  async findAll(dto: PaginationDto): Promise<PaginatedResult<User>> {
    return paginate(this.userRepository, dto);
  }

  async findOne(userId: string): Promise<User> {
    return this.userRepository.findOneOrFail({ id: userId });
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
    });

    await this.userRepository.getEntityManager().persist(user);
    await this.userRepository.getEntityManager().flush();

    return user;
  }

  async update(userId: string, dto: UpdateUsersDto): Promise<User> {
    const user = await this.userRepository.findOneOrFail({ id: userId });

    if (dto.password) {
      dto.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    }

    this.userRepository.assign(user, dto);
    await this.userRepository.getEntityManager().flush();

    return user;
  }

  async remove(userId: string){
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
}
