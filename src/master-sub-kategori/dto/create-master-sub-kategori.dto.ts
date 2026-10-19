import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateMasterSubKategoriDto {
  @ApiProperty({ example: 'Minuman Dingin' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Sub-kategori untuk minuman dingin' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'mdi:cup' })
  @IsString()
  @IsNotEmpty()
  icon!: string;

  @ApiProperty({ description: 'ID master kategori induk' })
  @IsUUID()
  masterKategoriId!: string;
}
