import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBooleanString,
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';

export class ListBiayaLayananQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: BiayaLayananScope })
  @IsOptional()
  @IsEnum(BiayaLayananScope, {
    message: 'Sasaran aturan harus semua dapur atau dapur tertentu',
  })
  scope?: BiayaLayananScope;

  @ApiPropertyOptional({ description: 'Hanya aturan milik dapur ini' })
  @IsOptional()
  @IsUUID('all', { message: 'Dapur tidak valid' })
  kitchenId?: string;

  @ApiPropertyOptional({
    example: 'true',
    description: 'true hanya aturan aktif, false hanya yang nonaktif',
  })
  @IsOptional()
  @IsBooleanString({ message: 'Status aktif harus true atau false' })
  isActive?: string;
}

export class PendapatanQueryDto {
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

  @ApiPropertyOptional({ description: 'Batasi ke satu dapur' })
  @IsOptional()
  @IsUUID('all', { message: 'Dapur tidak valid' })
  kitchenId?: string;
}
