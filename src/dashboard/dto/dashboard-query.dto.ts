import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, Matches } from 'class-validator';

export class DashboardQueryDto {
  @ApiPropertyOptional({
    example: '2026-10-01',
    description:
      'YYYY-MM-DD (WIB). Bawaan: 29 hari sebelum endDate (total 30 hari)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format tanggal mulai harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal mulai tidak valid' })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-10-31',
    description: 'YYYY-MM-DD (WIB), ikut dihitung. Bawaan: hari ini',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format tanggal akhir harus YYYY-MM-DD',
  })
  @IsDateString({}, { message: 'Tanggal akhir tidak valid' })
  endDate?: string;
}
