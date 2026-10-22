import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '@App/users/users.service';
import { UserStatus } from '@App/enum/user-status.enum';
import { roleNamesOf } from '@App/users/user.serializer';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';

export interface JwtPayload {
  sub: string; // user id (uuid)
  tokenVersion: number; // user.tokenVersion saat token diterbitkan
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.accessSecret')!,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    // Role diambil dari DB (bukan dari token) supaya perubahan role/hapus akun langsung berlaku,
    // dan tokenVersion dicek untuk single-login.
    const user = await this.usersService.findById(payload.sub);
    if (
      !user ||
      user.tokenVersion !== payload.tokenVersion ||
      user.status !== UserStatus.AKTIF
    ) {
      throw new UnauthorizedException('Sesi tidak valid, silakan login kembali');
    }

    // Return value ini yang jadi `request.user`.
    return { userId: user.id, roles: roleNamesOf(user) };
  }
}
