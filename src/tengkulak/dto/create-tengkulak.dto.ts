import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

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
