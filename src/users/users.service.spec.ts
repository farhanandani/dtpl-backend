import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@mikro-orm/nestjs';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { EmailService } from '@App/email/email.service';
import { UserRole } from '@App/enum/role.enum';

describe('UsersService', () => {
  let usersService: UsersService;
  let userRepository: {
    findOne: jest.Mock;
    findOneOrFail: jest.Mock;
    create: jest.Mock;
    getEntityManager: jest.Mock;
  };
  let roleRepository: { findOneOrFail: jest.Mock };
  let kitchenRepository: { findOne: jest.Mock; find: jest.Mock };
  let emailService: { sendMail: jest.Mock };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      findOneOrFail: jest.fn(),
      create: jest.fn(),
      getEntityManager: jest.fn().mockReturnValue({
        persist: jest.fn(),
        flush: jest.fn(),
      }),
    };
    roleRepository = {
      findOneOrFail: jest.fn().mockResolvedValue({ id: 'role-1', name: UserRole.ADMIN }),
    };
    kitchenRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
    };
    emailService = { sendMail: jest.fn() };

    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(Kitchen), useValue: kitchenRepository },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('http://localhost:4049') } },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    usersService = module.get(UsersService);
  });

  describe('create', () => {
    it('melempar ConflictException kalau email sudah terdaftar', async () => {
      userRepository.findOne.mockResolvedValue({ id: '1' });

      await expect(
        usersService.create({
          email: 'a@a.com',
          name: 'A',
          role: UserRole.ADMIN,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('membuat admin baru tanpa dapur & mengirim email aktivasi', async () => {
      userRepository.findOne.mockResolvedValue(null);
      const roles = {
        getItems: () => [{ id: 'role-1', name: UserRole.ADMIN, createdAt: new Date(), updatedAt: new Date() }],
      };
      userRepository.create.mockReturnValue({
        id: '1',
        email: 'a@a.com',
        name: 'A',
        status: 'menunggu_aktivasi',
        roles,
        kitchens: { getItems: () => [] },
        kitchen: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await usersService.create({
        email: 'a@a.com',
        name: 'A',
        role: UserRole.ADMIN,
      });

      expect(userRepository.create).toHaveBeenCalled();
      expect(emailService.sendMail).toHaveBeenCalled();
      expect(result.email).toBe('a@a.com');
      expect(result.kitchens).toEqual([]);
    });

    it('melempar BadRequestException kalau akuntan_dapur dibuat tanpa dapur', async () => {
      userRepository.findOne.mockResolvedValue(null);
      roleRepository.findOneOrFail.mockResolvedValue({ id: 'role-2', name: UserRole.AKUNTAN_DAPUR });

      await expect(
        usersService.create({
          email: 'b@b.com',
          name: 'B',
          role: UserRole.AKUNTAN_DAPUR,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('melempar BadRequestException kalau admin dibuat dengan dapur', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        usersService.create({
          email: 'c@c.com',
          name: 'C',
          role: UserRole.ADMIN,
          kitchenIds: ['kitchen-1'],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
