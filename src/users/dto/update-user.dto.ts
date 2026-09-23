import { ApiProperty, PartialType } from '@nestjs/swagger';
import { CreateUsersDto } from './create-user.dto';
import { IsEnum, IsOptional } from 'class-validator';
import { UserRole } from '@App/enum/role.enum';

export class UpdateUsersDto extends PartialType(CreateUsersDto) {
  @ApiProperty({ example: UserRole.USER })
  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;
}
