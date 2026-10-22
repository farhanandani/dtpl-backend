import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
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
import { UserStatus } from '@App/enum/user-status.enum';
import { hashToken } from '@App/common/utils/hash-token.util';
import { UserRole } from '@App/enum/role.enum';

const RESET_PASSWORD_EXPIRES_IN_MINUTES = 15;
const RESET_PASSWORD_COOLDOWN_SECONDS = 60;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  id: string;
}

interface JwtPayload {
  sub: string;
  roles: UserRole[];
  tokenVersion: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.password) {
      // !user.password = akun belum diaktivasi (belum pernah set password).
      throw new UnauthorizedException('Email atau password salah');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Email atau password salah');
    }

    return this.issueTokens(
      user.id,
      user.roles.getItems().map((r) => r.name),
      user.tokenVersion,
    );
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthTokens> {
    const payload = await this.verifyRefreshToken(dto.refreshToken);

    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.refreshTokenHash) {
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    const isRefreshTokenValid =
      hashToken(dto.refreshToken) === user.refreshTokenHash;
    if (!isRefreshTokenValid) {
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    // Rotasi: refresh token lama otomatis tidak berlaku lagi begitu yang baru diterbitkan.
    return this.issueTokens(
      user.id,
      user.roles.getItems().map((r) => r.name),
      user.tokenVersion,
    );
  }

  async logout(userId: string): Promise<void> {
    await this.usersService.revokeTokens(userId);
  }

  async getProfile(userId: string) {
    return this.usersService.findOne(userId);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      // Sengaja tidak throw — supaya endpoint ini tidak bisa dipakai untuk
      // mengecek email mana saja yang terdaftar.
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
    const expiresAt = new Date(
      Date.now() + RESET_PASSWORD_EXPIRES_IN_MINUTES * 60 * 1000,
    );

    await this.usersService.setResetPasswordToken(
      user.id,
      hashToken(token),
      expiresAt,
    );

    const resetUrl = `${this.configService.get<string>('frontendUrl')}/reset-password?token=${token}`;

    await this.emailService.sendMail(
      user.email,
      'Reset Password Akun Kamu',
      `Klik link berikut untuk reset password (berlaku ${RESET_PASSWORD_EXPIRES_IN_MINUTES} menit): ${resetUrl}`,
      forgotPasswordEmailTemplate(resetUrl),
    );
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.usersService.findByResetPasswordTokenHash(
      hashToken(dto.token),
    );

    const isExpired =
      !user?.resetPasswordExpiresAt || user.resetPasswordExpiresAt < new Date();

    if (!user || isExpired) {
      throw new BadRequestException(
        'Token reset password tidak valid atau sudah kedaluwarsa',
      );
    }

    await this.usersService.resetPassword(user.id, dto.newPassword);
  }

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

    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.refreshSecret')!,
      expiresIn: this.configService.get<string>('jwt.refreshExpiresIn') as any,
    });

    await this.usersService.updateRefreshTokenHash(
      userId,
      hashToken(refreshToken),
    );

    return { accessToken, refreshToken, id: userId };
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
