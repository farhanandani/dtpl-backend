import { ApiProperty, PartialType } from '@nestjs/swagger';
import { CreateUsersDto } from './create-user.dto';
import { IsArray, IsEnum, IsOptional } from 'class-validator';
import { UserRole } from '@App/enum/role.enum';

export class UpdateUsersDto extends PartialType(CreateUsersDto) {
  @ApiProperty({ example: [UserRole.KEPALA_DAPUR], isArray: true, enum: UserRole })
  @IsArray()
  @IsEnum(UserRole, { each: true })
  @IsOptional()
  roles?: UserRole[];
}
