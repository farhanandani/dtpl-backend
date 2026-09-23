import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class SignedUrlQueryDto {
  @ApiPropertyOptional({
    example: 300,
    default: 300,
    description: 'Lama signed URL berlaku (detik), min 60 maks 3600',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(3600)
  expires!: number;
}