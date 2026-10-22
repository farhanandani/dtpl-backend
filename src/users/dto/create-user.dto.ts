import { UserRole } from '@App/enum/role.enum';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

// Akun baru tanpa password: backend kirim link aktivasi ke email, user set password sendiri.
export class CreateUsersDto {
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'john@example.com' })
  @IsEmail({}, { message: 'Format email tidak valid' })
  email!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.AKUNTAN_DAPUR })
  @IsEnum(UserRole, { message: 'Role tidak valid' })
  role!: UserRole;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Dapur yang ditugaskan. Kepala/Akuntan Dapur maks. 1, Tengkulak boleh banyak, Superadmin kosong. Diabaikan kalau yang membuat Akuntan Dapur.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  kitchenIds?: string[];
}
