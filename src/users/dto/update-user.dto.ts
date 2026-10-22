<<<<<<< HEAD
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
=======
import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { CreateUsersDto } from './create-user.dto';

// Role tidak dapat diubah setelah akun dibuat — makanya tidak di-extend dari CreateUsersDto.
export class UpdateUsersDto extends PartialType(
  OmitType(CreateUsersDto, ['role'] as const),
) {
  @ApiProperty({ example: 'newsupersecret123', required: false })
  @IsString()
  @MinLength(8)
  @IsOptional()
  password?: string;
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
}
