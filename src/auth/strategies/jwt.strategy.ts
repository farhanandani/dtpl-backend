import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '@App/users/users.service';
import { UserRole } from '@App/enum/role.enum';

export interface JwtPayload {
  sub: string; // user id (uuid)
  roles: UserRole[];
  tokenVersion: number;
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

  async validate(payload: JwtPayload) {
    const user = await this.usersService.findById(payload.sub);

    // tokenVersion dinaikkan saat logout — accessToken lama yang masih
    // "valid" secara signature/expiry jadi langsung ditolak di sini.
    if (!user || user.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('Token tidak valid, silakan login ulang');
    }

    // Return value ini yang jadi `request.user`.
    // Sengaja cuma userId — detail user selalu di-fetch ulang dari DB (lihat AuthService.getProfile).
    return { userId: payload.sub, roles: payload.roles };
  }
}
