import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

// Kepala Dapur tidak dapat diganti lewat edit dapur.
export class UpdateKitchenDto {
  @ApiPropertyOptional({ example: 'Dapur Yellow' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: 'Jl. Margonda Raya No. 1, Depok' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  address?: string;
}
