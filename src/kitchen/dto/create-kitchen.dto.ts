import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class NewKepalaDapurDto {
  @ApiProperty({ example: 'Budi' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'budi@example.com' })
  @IsEmail({}, { message: 'Format email tidak valid' })
  email!: string;
}

// Isi salah satu: kepalaDapurId (akun yang sudah ada) atau kepalaDapurBaru (akun baru + email aktivasi).
export class CreateKitchenDto {
  @ApiProperty({ example: 'Dapur Yellow' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Jl. Margonda Raya No. 1, Depok' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  kepalaDapurId?: string;

  @ApiPropertyOptional({ type: NewKepalaDapurDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => NewKepalaDapurDto)
  kepalaDapurBaru?: NewKepalaDapurDto;
}
