import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import {
  PASSWORD_MESSAGE,
  PASSWORD_PATTERN,
} from '@App/common/constants/password.constant';

// Role tidak dapat diubah setelah akun dibuat.
export class UpdateUsersDto {
  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: 'john@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Format email tidak valid' })
  email?: string;

  @ApiPropertyOptional({ example: 'rahasia123' })
  @IsOptional()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  password?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Hanya Superadmin.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  kitchenIds?: string[];
}
