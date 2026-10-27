import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';

export class CreateTengkulakDto {
  @ApiProperty({ example: 'Pak Slamet' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Petani sayur' })
  @IsString()
  @IsNotEmpty()
  businessType!: string;

  @ApiProperty({ example: '081234567890' })
  @Matches(/^\d{10,12}$/, { message: 'Nomor HP harus 10–12 digit angka' })
  phone!: string;

  @ApiProperty({ example: '16424' })
  @Matches(/^\d{5}$/, { message: 'Kode pos harus 5 digit angka' })
  postalCode!: string;

  @ApiProperty({ example: 'Jl. Kebun No. 2, Bogor' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiPropertyOptional({ example: 'slamet@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Format email tidak valid' })
  email?: string;

  @ApiPropertyOptional({
    example: 'Bogor, Depok',
    description: 'Wilayah yang dilayani, pisahkan dengan koma',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'Area operasional maksimal 255 karakter' })
  operationalArea?: string;

  @ApiProperty({
    description: 'true: buat akun login role tengkulak + kirim email aktivasi (email wajib)',
  })
  @IsBoolean()
  createAccount!: boolean;
}

export class LookupTengkulakDto {
  @ApiProperty({ example: '081234567890' })
  @IsString()
  @IsNotEmpty()
  phone!: string;
}

// Kalau tengkulak punya akun login, nama & email akunnya ikut diubah.
export class UpdateTengkulakDto extends PartialType(
  OmitType(CreateTengkulakDto, ['createAccount'] as const),
) {}

export class ListTengkulakDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Cocokkan nama tengkulak' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Cocokkan area operasional' })
  @IsOptional()
  @IsString()
  area?: string;
}
