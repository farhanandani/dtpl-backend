import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { SetoranStatus } from '@App/enum/setoran-status.enum';

export class ListSetoranQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: SetoranStatus })
  @IsOptional()
  @IsEnum(SetoranStatus, { message: 'Status setoran tidak valid' })
  status?: SetoranStatus;

  @ApiPropertyOptional({ description: 'Batasi ke satu tengkulak' })
  @IsOptional()
  @IsUUID('all', { message: 'Tengkulak tidak valid' })
  tengkulakId?: string;

  @ApiPropertyOptional({
    example: '2026-10-01',
    description: 'YYYY-MM-DD (WIB). Kosong = sejak awal',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format tanggal mulai harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal mulai tidak valid' })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-10-31',
    description: 'YYYY-MM-DD (WIB), ikut dihitung. Kosong = sampai sekarang',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format tanggal akhir harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal akhir tidak valid' })
  endDate?: string;
}

export class TandaiTransferDto {
  @ApiPropertyOptional({ example: 'Transfer BCA 31 Okt 2026, ref 00123' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500, { message: 'Catatan maksimal 500 karakter' })
  note?: string;
}
