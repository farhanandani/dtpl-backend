import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';

export const MAX_PRODUCT_PHOTOS = 3;

export class CreateProductDto {
  @ApiProperty({ example: 'Bayam Hijau' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty()
  @IsUUID()
  masterKategoriId!: string;

  @ApiProperty()
  @IsUUID()
  masterSatuanId!: string;

  @ApiPropertyOptional({
    example: 250,
    description: 'Wajib > 0 kalau satuan turunan, diabaikan kalau baku',
  })
  @IsOptional()
  @IsNumber()
  @IsPositive({ message: 'Gram per satuan harus lebih dari 0' })
  gramPerUnit?: number;

  @ApiProperty({ example: 3500 })
  @IsNumber()
  @IsPositive({ message: 'Harga harus lebih dari 0' })
  price!: number;

  @ApiProperty({ example: 120 })
  @IsInt()
  @Min(0, { message: 'Stok tidak boleh negatif' })
  stock!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  isVisible!: boolean;

  @ApiProperty({
    type: [String],
    description: 'Id dari POST /files (JPG/PNG, maks. 2 MB), maks. 3 foto',
  })
  @IsArray()
  @ArrayMaxSize(MAX_PRODUCT_PHOTOS, { message: 'Maksimal 3 foto' })
  @IsUUID('all', { each: true })
  photoFileIds!: string[];
}

// Stok tidak diubah lewat sini, pakai POST /products/:id/stock.
// photoFileIds (kalau dikirim) menggantikan seluruh foto, urutannya dipakai apa adanya.
export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['stock'] as const),
) {}

export class SetVisibilityDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isVisible!: boolean;
}

export class AddStockDto {
  @ApiProperty({ example: 10 })
  @IsInt()
  @IsPositive({ message: 'Jumlah stok harus lebih dari 0' })
  quantity!: number;
}

export class CatalogQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Cari di nama produk, nama kategori, dan deskripsi' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  masterKategoriId?: string;

  @ApiPropertyOptional({ description: 'true: hanya tengkulak yang terhubung ke dapur pemanggil' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  onlyMyKitchen?: boolean;
}
