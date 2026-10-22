import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { UsersService } from '@App/users/users.service';
import { EmailService } from '@App/email/email.service';
import { forgotPasswordEmailTemplate } from '@App/email/templates/forgot-password.template';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ActivateAccountDto } from './dto/activate-account.dto';
<<<<<<< HEAD
import { User } from '@App/users/entities/user.entity';
=======
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
import { UserStatus } from '@App/enum/user-status.enum';
import { hashToken } from '@App/common/utils/hash-token.util';
import { SALT_ROUNDS } from '@App/common/constants/password.constant';
import type { JwtPayload } from './strategies/jwt.strategy';

const RESET_PASSWORD_EXPIRES_IN_MINUTES = 15;
const RESET_PASSWORD_COOLDOWN_SECONDS = 60;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  id: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly em: EntityManager,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.password) {
      // !user.password = akun belum diaktivasi (belum pernah set password).
      throw new UnauthorizedException('Email atau password salah');
    }

    if (user.status === UserStatus.MENUNGGU_AKTIVASI) {
      throw new UnauthorizedException(
        'Akun belum diaktifkan. Buka link aktivasi yang dikirim ke email Anda.',
      );
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Email atau password salah');
    }

    // Single-login: access token di perangkat lain langsung tidak berlaku.
    user.tokenVersion += 1;
    return this.issueTokens(user);
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthTokens> {
    const payload = await this.verifyRefreshToken(dto.refreshToken);

    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.refreshTokenHash) {
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    // Pesan sengaja tanpa kata "kedaluwarsa": frontend membacanya sebagai "login di perangkat lain".
    const isRefreshTokenValid =
      hashToken(dto.refreshToken) === user.refreshTokenHash;
    if (!isRefreshTokenValid) {
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    // Rotasi: refresh token lama otomatis tidak berlaku lagi begitu yang baru diterbitkan.
    return this.issueTokens(user);
  }

  // tokenVersion dinaikkan supaya accessToken yang sudah terbit langsung ditolak JwtStrategy.
  async logout(userId: string): Promise<void> {
    const user = await this.em.findOneOrFail(User, { id: userId });
    user.refreshTokenHash = null;
    user.tokenVersion += 1;
    await this.em.flush();
  }

  async getProfile(userId: string) {
<<<<<<< HEAD
    return this.usersService.getProfile(userId);
=======
    return this.usersService.findOne(userId);
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const user = await this.usersService.findByEmail(dto.email);
    // Sengaja tidak throw — supaya endpoint ini tidak bisa dipakai untuk
    // mengecek email mana saja yang terdaftar. Akun yang belum aktif pakai link aktivasi.
    if (!user || user.status !== UserStatus.AKTIF) {
      return;
    }

    if (user.resetPasswordExpiresAt) {
      const lastRequestedAt =
        user.resetPasswordExpiresAt.getTime() -
        RESET_PASSWORD_EXPIRES_IN_MINUTES * 60 * 1000;
      const secondsSinceLastRequest = (Date.now() - lastRequestedAt) / 1000;

      // Cooldown anti-spam — sengaja diam juga, dengan alasan yang sama
      // seperti di atas: respons harus terlihat identik dari luar.
      if (secondsSinceLastRequest < RESET_PASSWORD_COOLDOWN_SECONDS) {
        return;
      }
    }

    const token = randomBytes(32).toString('hex');
    user.resetPasswordTokenHash = hashToken(token);
    user.resetPasswordExpiresAt = new Date(
      Date.now() + RESET_PASSWORD_EXPIRES_IN_MINUTES * 60 * 1000,
    );
    await this.em.flush();

    const resetUrl = `${this.configService.get<string>('frontendUrl')}/reset-password?token=${token}`;

    await this.emailService.sendMail(
      user.email,
      'Reset Password Akun Kamu',
      `Klik link berikut untuk reset password (berlaku ${RESET_PASSWORD_EXPIRES_IN_MINUTES} menit): ${resetUrl}`,
      forgotPasswordEmailTemplate(resetUrl),
    );
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.em.findOne(User, {
      resetPasswordTokenHash: hashToken(dto.token),
    });

    const isExpired =
      !user?.resetPasswordExpiresAt || user.resetPasswordExpiresAt < new Date();

    if (!user || isExpired) {
      throw new BadRequestException(
        'Token reset password tidak valid atau sudah kedaluwarsa',
      );
    }

    user.password = await bcrypt.hash(dto.newPassword, SALT_ROUNDS);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    // Semua sesi lama dikeluarkan.
    user.refreshTokenHash = null;
    user.tokenVersion += 1;
    await this.em.flush();
  }

<<<<<<< HEAD
  async activate(dto: ActivateAccountDto) {
    const user = await this.em.findOne(User, {
      activationTokenHash: hashToken(dto.token),
    });
    if (
      !user ||
      !user.activationExpiresAt ||
      user.activationExpiresAt < new Date()
    ) {
      throw new BadRequestException(
        'Link aktivasi tidak valid atau sudah kedaluwarsa. Minta link baru ke admin dapur.',
      );
    }

    user.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    user.status = UserStatus.AKTIF;
    user.activationTokenHash = null;
    user.activationExpiresAt = null;
    await this.em.flush();

    return { message: 'Akun berhasil diaktifkan' };
  }

  private async issueTokens(user: User): Promise<AuthTokens> {
    const payload: JwtPayload = {
      sub: user.id,
      tokenVersion: user.tokenVersion,
    };
=======
  async activate(dto: ActivateAccountDto): Promise<void> {
    const user = await this.usersService.findByActivationTokenHash(
      hashToken(dto.token),
    );

    const isExpired =
      !user?.activationExpiresAt || user.activationExpiresAt < new Date();

    if (!user || user.status !== UserStatus.MENUNGGU_AKTIVASI || isExpired) {
      throw new BadRequestException(
        'Token aktivasi tidak valid atau sudah kedaluwarsa',
      );
    }

    await this.usersService.activateAccount(user.id, dto.password);
  }

  private async issueTokens(
    userId: string,
    roles: UserRole[],
    tokenVersion: number,
  ): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: userId, roles, tokenVersion };
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d

    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.refreshSecret')!,
      expiresIn: this.configService.get<string>('jwt.refreshExpiresIn') as any,
    });

    user.refreshTokenHash = hashToken(refreshToken);
    await this.em.flush();

    return { accessToken, refreshToken, id: user.id };
  }

  private async verifyRefreshToken(token: string): Promise<JwtPayload> {
    try {
      return await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('jwt.refreshSecret')!,
      });
    } catch {
      throw new UnauthorizedException(
        'Refresh token tidak valid atau sudah kedaluwarsa',
      );
    }
  }
}
