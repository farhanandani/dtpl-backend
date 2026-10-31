import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';

export class ListTagihanQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: InvoiceStatus })
  @IsOptional()
  @IsEnum(InvoiceStatus, { message: 'Status tagihan tidak valid' })
  status?: InvoiceStatus;

  @ApiPropertyOptional({
    description: 'Batasi ke satu dapur. Hanya berpengaruh untuk Superadmin.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Dapur tidak valid' })
  kitchenId?: string;
}

export class BatalkanTagihanDto {
  @ApiPropertyOptional({ example: 'Tagihan salah terbit, pesanan diulang' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500, { message: 'Alasan pembatalan maksimal 500 karakter' })
  reason?: string;
}
