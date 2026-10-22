import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { SatuanType } from '@App/enum/satuan-type.enum';

export class CreateMasterSatuanDto {
  @ApiProperty({ example: 'Kilogram' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'kg' })
  @IsString()
  @IsNotEmpty()
  symbol!: string;

  @ApiProperty({
    enum: SatuanType,
    example: SatuanType.BAKU,
    description:
      'baku: satuan standar (kg, liter). turunan: satuan non-standar (ikat, butir), produk wajib isi konversi gram.',
  })
  @IsEnum(SatuanType, { message: 'Jenis satuan harus baku atau turunan' })
  type!: SatuanType;

  @ApiPropertyOptional({ example: 'Satuan berat dalam kilogram' })
  @IsOptional()
  @IsString()
  description?: string;
}
