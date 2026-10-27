import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { DisputeReason } from '@App/enum/dispute-reason.enum';
import { DisputeResolution } from '@App/enum/dispute-resolution.enum';
import { DisputeStatus } from '@App/enum/dispute-status.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListDisputesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: DisputeStatus })
  @IsOptional()
  @IsEnum(DisputeStatus)
  status?: DisputeStatus;

  @ApiPropertyOptional({ description: 'Sengketa milik satu pesanan saja' })
  @IsOptional()
  @IsUUID()
  orderId?: string;
}

export class OpenDisputeDto {
  @ApiProperty()
  @IsUUID()
  orderId!: string;

  @ApiProperty({ enum: DisputeReason })
  @IsEnum(DisputeReason, { message: 'Jenis masalah tidak valid' })
  reason!: DisputeReason;

  @ApiProperty({ example: 'Diterima 25 kg dari 30 kg, 5 kg busuk' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Uraian masalah wajib diisi' })
  @MaxLength(2000, { message: 'Uraian masalah maksimal 2000 karakter' })
  description!: string;
}

export class DisputeMessageDto {
  @ApiProperty({ example: 'Kami cek dulu foto barangnya' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Pesan wajib diisi' })
  @MaxLength(2000, { message: 'Pesan maksimal 2000 karakter' })
  message!: string;
}

// Dipakai untuk usulan penyelesaian (kedua pihak) dan putusan Superadmin.
export class DisputeResolutionDto {
  @ApiProperty({ enum: DisputeResolution })
  @IsEnum(DisputeResolution, { message: 'Bentuk penyelesaian tidak valid' })
  resolution!: DisputeResolution;

  @ApiPropertyOptional({
    example: 17500,
    description:
      'Wajib untuk koreksi nilai: pengurang nilai pesanan, maks. sisa nilai pesanan',
  })
  @ValidateIf(
    (dto: DisputeResolutionDto) =>
      dto.resolution === DisputeResolution.KOREKSI_NILAI,
  )
  @IsNumber({}, { message: 'Nilai koreksi harus berupa angka' })
  @IsPositive({ message: 'Nilai koreksi harus lebih dari 0' })
  amount?: number;

  @ApiProperty({ example: 'Potong harga 5 kg yang busuk' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Keterangan wajib diisi' })
  @MaxLength(2000, { message: 'Keterangan maksimal 2000 karakter' })
  note!: string;
}

export class EscalateDisputeDto {
  @ApiProperty({ example: 'Tengkulak tidak menanggapi usulan selama 3 hari' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Alasan eskalasi wajib diisi' })
  @MaxLength(2000, { message: 'Alasan eskalasi maksimal 2000 karakter' })
  reason!: string;
}
