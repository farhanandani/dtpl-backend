import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { UserRole } from '@App/enum/role.enum';

export class CreateUsersDto {
  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.AKUNTAN_DAPUR })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiProperty({
    description:
      'ID dapur yang ditugaskan. admin: harus kosong. kepala_dapur: opsional, maks. 1. akuntan_dapur: wajib, tepat 1. tengkulak: wajib, boleh lebih dari satu.',
    type: [String],
    required: false,
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  kitchenIds?: string[];
}
