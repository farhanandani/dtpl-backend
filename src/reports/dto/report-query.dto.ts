import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, Matches } from 'class-validator';

// Rentang tanggal pesanan dibuat, dalam WIB dan inklusif di kedua ujung.
export class ReportQueryDto {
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
    description: 'YYYY-MM-DD (WIB). Kosong = sampai hari ini',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format tanggal akhir harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal akhir tidak valid' })
  endDate?: string;
}
