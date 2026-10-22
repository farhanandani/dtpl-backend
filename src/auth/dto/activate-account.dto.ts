import { ApiProperty } from '@nestjs/swagger';
<<<<<<< HEAD
import { IsNotEmpty, IsString, Matches } from 'class-validator';
import {
  PASSWORD_MESSAGE,
  PASSWORD_PATTERN,
} from '@App/common/constants/password.constant';

export class ActivateAccountDto {
  @ApiProperty({ description: 'Token dari link aktivasi di email' })
=======
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ActivateAccountDto {
  @ApiProperty({ example: 'a1b2c3d4e5f6...' })
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  @IsString()
  @IsNotEmpty()
  token!: string;

<<<<<<< HEAD
  @ApiProperty({ example: 'rahasia123' })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
=======
  @ApiProperty({ example: 'supersecret123' })
  @IsString()
  @MinLength(8)
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  password!: string;
}
