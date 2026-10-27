import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';

export class CreateTengkulakDto {
  @ApiProperty({ example: 'Pak Slamet' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Petani sayur' })
  @IsString()
  @IsNotEmpty()
  businessType!: string;

  @ApiProperty({ example: '081234567890' })
  @Matches(/^\d{10,12}$/, { message: 'Nomor HP harus 10–12 digit angka' })
  phone!: string;

  @ApiProperty({ example: '16424' })
  @Matches(/^\d{5}$/, { message: 'Kode pos harus 5 digit angka' })
  postalCode!: string;

  @ApiProperty({ example: 'Jl. Kebun No. 2, Bogor' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiPropertyOptional({ example: 'slamet@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Format email tidak valid' })
  email?: string;

  @ApiPropertyOptional({
    example: 'Bogor, Depok',
    description: 'Wilayah yang dilayani, pisahkan dengan koma',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'Area operasional maksimal 255 karakter' })
  operationalArea?: string;

  @ApiProperty({
    description: 'true: buat akun login role tengkulak + kirim email aktivasi (email wajib)',
  })
  @IsBoolean()
  createAccount!: boolean;
}

export class LookupTengkulakDto {
  @ApiProperty({ example: '081234567890' })
  @IsString()
  @IsNotEmpty()
  phone!: string;
}

// Dipakai tengkulak untuk mengubah profilnya sendiri. Nama & email akun login ikut diubah.
export class UpdateTengkulakDto extends PartialType(
  OmitType(CreateTengkulakDto, ['createAccount'] as const),
) {}

// dapur_saya: hanya tengkulak yang terhubung ke dapur pemanggil. semua: semua tengkulak di PanenHub.
// Superadmin selalu melihat semua tengkulak, scope diabaikan.
export const TENGKULAK_SCOPES = ['dapur_saya', 'semua'] as const;
export type TengkulakScope = (typeof TENGKULAK_SCOPES)[number];

export const TENGKULAK_SORTS = ['terbaru', 'nama'] as const;
export type TengkulakSort = (typeof TENGKULAK_SORTS)[number];

export class SearchTengkulakDto extends PaginationDto {
  @ApiPropertyOptional({
    description:
      'Cocokkan nama, jenis usaha, alamat, kode pos, nomor HP, area operasional, atau nama produk yang tampil di katalog',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100, { message: 'Kata kunci maksimal 100 karakter' })
  search?: string;

  @ApiPropertyOptional({ description: 'Cocokkan area operasional' })
  @IsOptional()
  @IsString()
  area?: string;

  @ApiPropertyOptional({
    description:
      'Hanya tengkulak yang punya produk di katalog dengan kategori ini',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Kategori tidak valid' })
  masterKategoriId?: string;

  @ApiPropertyOptional({ enum: TENGKULAK_SCOPES, default: 'dapur_saya' })
  @IsOptional()
  @IsIn(TENGKULAK_SCOPES, { message: 'Cakupan harus dapur_saya atau semua' })
  scope: TengkulakScope = 'dapur_saya';

  @ApiPropertyOptional({ enum: TENGKULAK_SORTS, default: 'terbaru' })
  @IsOptional()
  @IsIn(TENGKULAK_SORTS, { message: 'Urutan harus terbaru atau nama' })
  sort: TengkulakSort = 'terbaru';
}
