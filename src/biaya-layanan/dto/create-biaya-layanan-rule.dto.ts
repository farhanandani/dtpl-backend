import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';

export class CreateBiayaLayananRuleDto {
  @ApiProperty({ example: 'Biaya layanan standar' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Nama aturan wajib diisi' })
  @MaxLength(150, { message: 'Nama aturan maksimal 150 karakter' })
  name!: string;

  @ApiProperty({
    enum: BiayaLayananScope,
    example: BiayaLayananScope.SEMUA_DAPUR,
    description:
      'semua_dapur: berlaku untuk seluruh dapur. dapur_tertentu: hanya satu dapur, dan mengalahkan aturan semua dapur.',
  })
  @IsEnum(BiayaLayananScope, {
    message: 'Sasaran aturan harus semua dapur atau dapur tertentu',
  })
  scope!: BiayaLayananScope;

  @ApiPropertyOptional({
    description: 'Wajib kalau sasaran aturan adalah dapur tertentu',
  })
  @ValidateIf(
    (dto: CreateBiayaLayananRuleDto) =>
      dto.scope === BiayaLayananScope.DAPUR_TERTENTU || Boolean(dto.kitchenId),
  )
  @IsUUID('all', { message: 'Dapur tidak valid' })
  kitchenId?: string;

  @ApiProperty({
    enum: BiayaLayananType,
    example: BiayaLayananType.PERSENTASE,
    description:
      'persentase: persen dari nilai barang. tetap: nominal rupiah per transaksi.',
  })
  @IsEnum(BiayaLayananType, {
    message: 'Jenis perhitungan harus persentase atau tetap',
  })
  calculationType!: BiayaLayananType;

  @ApiProperty({
    example: 2.5,
    description:
      'Persen (lebih dari 0 sampai 100) untuk persentase, atau rupiah per transaksi untuk tetap',
  })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Nilai biaya layanan harus angka, maks. 2 desimal' },
  )
  value!: number;

  @ApiPropertyOptional({
    example: 500,
    default: 0,
    description:
      'Batas bawah biaya per transaksi (rupiah). Platform menyerap biaya gateway ' +
      'QRIS 0,7% + Rp 300, jadi tanpa batas ini pesanan kecil membuat margin negatif. ' +
      '0 berarti tanpa batas bawah.',
  })
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Biaya minimum harus angka, maks. 2 desimal' },
  )
  @Min(0, { message: 'Biaya minimum tidak boleh negatif' })
  minimumFee?: number;

  @ApiPropertyOptional({ example: 'Tarif bawaan 2,5% dari nilai barang' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(1000, { message: 'Keterangan maksimal 1000 karakter' })
  description?: string;
}
