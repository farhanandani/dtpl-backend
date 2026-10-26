import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { UserStatus } from '@App/enum/user-status.enum';

// Akun yang masih menunggu aktivasi diaktifkan pemiliknya sendiri lewat link di email.
export class UpdateUserStatusDto {
  @ApiProperty({ enum: [UserStatus.AKTIF, UserStatus.NONAKTIF] })
  @IsIn([UserStatus.AKTIF, UserStatus.NONAKTIF], {
    message: 'Status harus aktif atau nonaktif',
  })
  status!: UserStatus.AKTIF | UserStatus.NONAKTIF;
}
