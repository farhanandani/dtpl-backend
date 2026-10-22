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
}
