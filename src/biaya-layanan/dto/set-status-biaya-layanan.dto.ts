import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';

export class SetStatusBiayaLayananDto {
  @ApiProperty({
    example: false,
    description: 'true mengaktifkan aturan, false menonaktifkan',
  })
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'Status aktif harus true atau false' })
  isActive!: boolean;
}
