import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';
import {
  PASSWORD_MESSAGE,
  PASSWORD_PATTERN,
} from '@App/common/constants/password.constant';

export class ActivateAccountDto {
  @ApiProperty({ description: 'Token dari link aktivasi di email' })
  @IsString()
  @IsNotEmpty()
  token!: string;

  @ApiProperty({ example: 'rahasia123' })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  password!: string;
}
