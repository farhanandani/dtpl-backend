import { Controller, Post } from '@nestjs/common';
import { EmailService } from './email.service';
import { forgotPasswordEmailTemplate } from './templates/forgot-password.template';

@Controller('email')
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  @Post('test')
  async sendTestEmail() {
    const resetUrl =
      'https://app.digivow.com/reset-password?token=contoh-token-123';

    await this.emailService.sendMail(
      'farhanandani@gmail.com',
      'Reset Password Akun Kamu',
      `Klik link berikut untuk reset password: ${resetUrl}`,
      forgotPasswordEmailTemplate(resetUrl),
    );

    return { message: 'Email tes berhasil dikirim' };
  }
}
