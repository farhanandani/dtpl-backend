import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { OrderStatus } from '@App/enum/order-status.enum';
import { ReceiptCondition } from '@App/enum/receipt-condition.enum';

// aktif: masih berjalan (menunggu, diproses, dikirim). riwayat: sudah selesai atau ditolak.
export const ORDER_VIEWS = ['aktif', 'riwayat'] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

export class OrdersQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ORDER_VIEWS })
  @IsOptional()
  @IsIn(ORDER_VIEWS)
  view?: OrderView;

  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;
}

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

export class CompleteOrderDto {
  @ApiProperty({ example: 18, description: 'Jumlah yang benar-benar diterima, maks. jumlah pesanan' })
  @IsInt({ message: 'Jumlah diterima harus bilangan bulat' })
  @Min(0, { message: 'Jumlah diterima tidak boleh negatif' })
  receivedQuantity!: number;

  @ApiProperty({ enum: ReceiptCondition })
  @IsEnum(ReceiptCondition, { message: 'Kondisi pesanan harus sesuai atau tidak sesuai' })
  condition!: ReceiptCondition;

  @ApiPropertyOptional({ example: '2 kg daun layu', description: 'Wajib kalau tidak sesuai' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((dto: CompleteOrderDto) => dto.condition === ReceiptCondition.TIDAK_SESUAI || Boolean(dto.note))
  @IsString()
  @IsNotEmpty({ message: 'Catatan wajib diisi kalau pesanan tidak sesuai' })
  @MaxLength(1000, { message: 'Catatan maksimal 1000 karakter' })
  note?: string;
}

export class RejectOrderDto {
  @ApiProperty({ example: 'Stok sedang kosong karena gagal panen' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Alasan penolakan wajib diisi' })
  @MaxLength(500, { message: 'Alasan penolakan maksimal 500 karakter' })
  reason!: string;
}
