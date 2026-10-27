import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// terdekat: batas waktu penawaran paling dekat dulu. terbaru: yang terakhir dibuat dulu.
export const PERMINTAAN_SORTS = ['terdekat', 'terbaru'] as const;
export type PermintaanSort = (typeof PERMINTAAN_SORTS)[number];

export class PermintaanQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    description: 'Cari nama bahan, nomor permintaan, atau nama dapur',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: PermintaanStatus,
    description: 'Hanya untuk dapur; tengkulak selalu melihat yang terbuka',
  })
  @IsOptional()
  @IsEnum(PermintaanStatus)
  status?: PermintaanStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('all')
  masterKategoriId?: string;

  @ApiPropertyOptional({ enum: PERMINTAAN_SORTS, default: 'terdekat' })
  @IsOptional()
  @IsIn(PERMINTAAN_SORTS)
  sort: PermintaanSort = 'terdekat';
}

export class CreatePermintaanDto {
  @ApiProperty({ example: 'Cabai merah keriting' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama bahan wajib diisi' })
  @MaxLength(100, { message: 'Nama bahan maksimal 100 karakter' })
  itemName!: string;

  @ApiProperty()
  @IsUUID('all', { message: 'Kategori tidak valid' })
  masterKategoriId!: string;

  @ApiProperty()
  @IsUUID('all', { message: 'Satuan tidak valid' })
  masterSatuanId!: string;

  @ApiProperty({ example: 1000 })
  @IsInt({ message: 'Jumlah harus bilangan bulat' })
  @IsPositive({ message: 'Jumlah harus lebih dari 0' })
  quantity!: number;

  @ApiProperty({ example: 'Segar, merah merata, tidak busuk' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Kualitas minimal wajib diisi' })
  @MaxLength(500, { message: 'Kualitas minimal maksimal 500 karakter' })
  minQuality!: string;

  @ApiProperty({
    example: '2026-11-05',
    description: 'YYYY-MM-DD, tidak boleh sebelum hari ini',
  })
  @Matches(DATE_PATTERN, {
    message: 'Format tanggal dibutuhkan harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal dibutuhkan tidak valid' })
  neededDate!: string;

  @ApiProperty({
    example: '2026-11-01',
    description:
      'YYYY-MM-DD, hari terakhir tengkulak boleh menawar. Antara hari ini dan tanggal dibutuhkan',
  })
  @Matches(DATE_PATTERN, {
    message: 'Format batas waktu penawaran harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Batas waktu penawaran tidak valid' })
  offerDeadline!: string;

  @ApiPropertyOptional({ example: 'Dikirim pagi sebelum jam 7' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'Catatan maksimal 1000 karakter' })
  note?: string;
}

export class UpdatePermintaanDto extends PartialType(CreatePermintaanDto) {}

export class CancelPermintaanDto {
  @ApiProperty({ example: 'Sudah didapat dari pemasok lain' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Alasan pembatalan wajib diisi' })
  @MaxLength(500, { message: 'Alasan pembatalan maksimal 500 karakter' })
  reason!: string;
}
