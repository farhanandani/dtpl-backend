import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';

export class ListKreditQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: KitchenCreditType })
  @IsOptional()
  @IsEnum(KitchenCreditType, { message: 'Jenis entri kredit tidak valid' })
  type?: KitchenCreditType;

  @ApiPropertyOptional({
    description: 'Batasi ke satu dapur. Hanya berpengaruh untuk Superadmin.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Dapur tidak valid' })
  kitchenId?: string;
}
