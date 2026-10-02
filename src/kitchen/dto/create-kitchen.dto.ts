import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class CreateKitchenDto {
  @ApiProperty({ example: 'Dapur MBG Kecamatan Coblong' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Jl. Merdeka No. 1, Bandung' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiProperty({
    description: 'User ID kepala dapur (harus sudah punya role kepala_dapur)',
  })
  @IsUUID()
  kepalaDapurId!: string;
}
