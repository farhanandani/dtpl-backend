import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateMasterKategoriDto {
  @ApiProperty({ example: 'Makanan' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Kategori untuk semua jenis makanan' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'mdi:food' })
  @IsString()
  @IsNotEmpty()
  icon!: string;
}
