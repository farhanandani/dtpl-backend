import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

export class CreateOrderDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 30 })
  @IsInt()
  @IsPositive({ message: 'Jumlah pesanan harus lebih dari 0' })
  quantity!: number;

  @ApiProperty({ example: '2026-10-25', description: 'YYYY-MM-DD, tidak boleh sebelum hari ini' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal kirim harus YYYY-MM-DD' })
  @IsDateString({}, { message: 'Tanggal kirim tidak valid' })
  deliveryDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class RejectOrderDto {
  @ApiProperty({ example: 'Stok sedang kosong karena gagal panen' })
  @IsString()
  @IsNotEmpty({ message: 'Alasan penolakan wajib diisi' })
  reason!: string;
}
