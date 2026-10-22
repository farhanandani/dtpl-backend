import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

export class ListUsersDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Cocokkan nama atau email' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
