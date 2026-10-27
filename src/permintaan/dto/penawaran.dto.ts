import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { PenawaranStatus } from '@App/enum/penawaran-status.enum';
import { DATE_PATTERN, trim } from './permintaan.dto';

export class PenawaranQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: PenawaranStatus })
  @IsOptional()
  @IsEnum(PenawaranStatus)
  status?: PenawaranStatus;
}

export class CreatePenawaranDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Permintaan tidak valid' })
  permintaanId!: string;

  @ApiProperty({
    description:
      'Produk milik tengkulak, satuannya sama dengan satuan permintaan',
  })
  @IsUUID('all', { message: 'Produk tidak valid' })
  productId!: string;

  @ApiProperty({
    example: 600,
    description: 'Boleh sebagian dari jumlah permintaan',
  })
  @IsInt({ message: 'Jumlah harus bilangan bulat' })
  @IsPositive({ message: 'Jumlah harus lebih dari 0' })
  quantity!: number;

  @ApiProperty({ example: 45000 })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Harga per satuan harus angka, maks. 2 desimal' },
  )
  @IsPositive({ message: 'Harga per satuan harus lebih dari 0' })
  unitPrice!: number;

  @ApiProperty({
    example: '2026-11-04',
    description: 'YYYY-MM-DD, tidak boleh sebelum hari ini',
  })
  @Matches(DATE_PATTERN, {
    message: 'Format estimasi tanggal pengiriman harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Estimasi tanggal pengiriman tidak valid' })
  estimatedDeliveryDate!: string;

  @ApiPropertyOptional({ example: 'Panen dari 3 petani di Desa Konoha' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'Catatan maksimal 1000 karakter' })
  note?: string;
}

// Permintaan yang ditawar tidak bisa dipindah saat revisi.
export class UpdatePenawaranDto extends PartialType(
  OmitType(CreatePenawaranDto, ['permintaanId'] as const),
) {}
