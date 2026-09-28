import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRole } from '@App/enum/role.enum';

export interface JwtPayload {
  sub: string; // user id (uuid)
  roles: UserRole[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.accessSecret')!,
    });
  }

  async validate(payload: JwtPayload) {
    // Return value ini yang jadi `request.user`.
    // Sengaja cuma userId — detail user selalu di-fetch ulang dari DB (lihat AuthService.getProfile).
    return { userId: payload.sub, roles: payload.roles };
  }
}
