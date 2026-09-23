import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '@App/users/users.service';
import { hashToken } from '@App/common/utils/hash-token.util';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let jwtService: jest.Mocked<JwtService>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: {
            findByEmail: jest.fn(),
            findById: jest.fn(),
            updateRefreshTokenHash: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('fake-token'),
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string) =>
                ({
                  'jwt.refreshSecret': 'refresh-secret-test',
                  'jwt.refreshExpiresIn': '7d',
                })[key],
            ),
          },
        },
      ],
    }).compile();

    authService = module.get(AuthService);
    usersService = module.get(UsersService);
    jwtService = module.get(JwtService);
  });

  describe('login', () => {
    it('melempar UnauthorizedException kalau email tidak ditemukan', async () => {
      usersService.findByEmail.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'x@x.com', password: 'secret' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('melempar UnauthorizedException kalau password salah', async () => {
      usersService.findByEmail.mockResolvedValue({
        id: '1',
        password: await bcrypt.hash('correct-password', 10),
      } as any);

      await expect(
        authService.login({ email: 'a@a.com', password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('mengembalikan accessToken + refreshToken + uuid, dan menyimpan hash refresh token', async () => {
      const hashed = await bcrypt.hash('correct-password', 10);
      usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        password: hashed,
      } as any);

      const result = await authService.login({
        email: 'a@a.com',
        password: 'correct-password',
      });

      expect(result).toEqual({
        accessToken: 'fake-token',
        refreshToken: 'fake-token',
        uuid: 'user-1',
      });
      expect(usersService.updateRefreshTokenHash).toHaveBeenCalledWith(
        'user-1',
        hashToken('fake-token'),
      );
    });
  });

  describe('refresh', () => {
    it('melempar UnauthorizedException kalau refresh token gagal diverifikasi (expired/invalid)', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(
        authService.refresh({ refreshToken: 'invalid-token' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('melempar UnauthorizedException kalau hash di DB tidak cocok (sudah di-rotate/revoke)', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });
      usersService.findById.mockResolvedValue({
        id: 'user-1',
        refreshTokenHash: hashToken('token-yang-berbeda'),
      } as any);

      await expect(
        authService.refresh({ refreshToken: 'token-lama' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('menerbitkan accessToken + refreshToken baru kalau valid', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });
      usersService.findById.mockResolvedValue({
        id: 'user-1',
        refreshTokenHash: hashToken('token-lama'),
      } as any);

      const result = await authService.refresh({ refreshToken: 'token-lama' });

      expect(result.accessToken).toBe('fake-token');
      expect(result.refreshToken).toBe('fake-token');
      expect(usersService.updateRefreshTokenHash).toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('menghapus (null-kan) refresh token hash milik user', async () => {
      await authService.logout('user-1');

      expect(usersService.updateRefreshTokenHash).toHaveBeenCalledWith(
        'user-1',
        null,
      );
    });
  });
});
