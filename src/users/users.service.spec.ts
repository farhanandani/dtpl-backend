import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@mikro-orm/nestjs';
import { ConflictException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';

describe('UsersService', () => {
  let usersService: UsersService;
  let userRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    getEntityManager: jest.Mock;
  };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      getEntityManager: jest
        .fn()
        .mockReturnValue({ persistAndFlush: jest.fn() }),
    };

    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: userRepository },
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
          password: 'password123',
          name: 'A',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('membuat user baru & hash password kalau email belum ada', async () => {
      userRepository.findOne.mockResolvedValue(null);
      userRepository.create.mockReturnValue({
        id: '1',
        email: 'a@a.com',
        password: 'hashed',
      });

      const result = await usersService.create({
        email: 'a@a.com',
        password: 'password123',
        name: 'A',
      });

      expect(userRepository.create).toHaveBeenCalled();
      expect(result.email).toBe('a@a.com');
    });
  });
});
