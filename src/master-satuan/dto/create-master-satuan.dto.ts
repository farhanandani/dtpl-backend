import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateMasterSatuanDto {
  @ApiProperty({ example: 'Kilogram' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'kg' })
  @IsString()
  @IsNotEmpty()
  symbol!: string;

  @ApiPropertyOptional({ example: 'Satuan berat dalam kilogram' })
  @IsOptional()
  @IsString()
  description?: string;
}
