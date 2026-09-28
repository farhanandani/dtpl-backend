import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '@App/enum/role.enum';

export interface AuthenticatedUser {
  userId: string;
  roles: UserRole[];
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
