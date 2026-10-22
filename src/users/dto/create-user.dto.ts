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
import { UserRole } from '@App/enum/role.enum';

// Akun baru tanpa password: backend kirim link aktivasi ke email, user set password sendiri.
export class CreateUsersDto {
<<<<<<< HEAD
=======
  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  email!: string;

>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  name!: string;

<<<<<<< HEAD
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
=======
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
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  kitchenIds?: string[];
}
