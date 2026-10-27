import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { activationEmailTemplate } from './templates/activation.template';
import { linkRequestEmailTemplate } from './templates/link-request.template';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    this.from = this.configService.get<string>('mail.from')!;

    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('mail.host'),
      port: this.configService.get<number>('mail.port'),
      secure: false, // STARTTLS di port 587
      auth: {
        user: this.configService.get<string>('mail.user'),
        pass: this.configService.get<string>('mail.password'),
      },
    });
  }

  async sendMail(
    to: string,
    subject: string,
    text: string,
    html?: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject,
      text,
      html,
    });
  }

  // Akun sudah tersimpan saat email ini dikirim, jadi kegagalan kirim cukup di-log:
  // link bisa dikirim ulang lewat POST /users/:id/resend-activation.
  async sendActivation(to: string, name: string, token: string): Promise<void> {
    const activationUrl = `${this.configService.get<string>('frontendUrl')}/activate?token=${token}`;
    try {
      await this.sendMail(
        to,
        'Aktivasi Akun PanenHub',
        `Halo ${name}, buka link berikut untuk membuat password dan mengaktifkan akun (berlaku 7 hari): ${activationUrl}`,
        activationEmailTemplate(name, activationUrl),
      );
    } catch (error) {
      this.logger.error(`Gagal mengirim email aktivasi ke ${to}: ${error}`);
    }
  }

  // Permintaan sudah tersimpan dan tampil di aplikasi, jadi kegagalan kirim cukup di-log.
  async sendLinkRequest(
    to: string,
    name: string,
    kitchen: { name: string; address: string },
    requesterName: string,
  ): Promise<void> {
    const requestsUrl = `${this.configService.get<string>('frontendUrl')}/permintaan-dapur`;
    try {
      await this.sendMail(
        to,
        `Permintaan terhubung dari ${kitchen.name}`,
        `Halo ${name}, ${requesterName} dari ${kitchen.name} ingin menjadikan kamu pemasok dapurnya. Buka ${requestsUrl} untuk menerima atau menolak.`,
        linkRequestEmailTemplate(name, kitchen.name, kitchen.address, requesterName, requestsUrl),
      );
    } catch (error) {
      this.logger.error(`Gagal mengirim email permintaan hubung ke ${to}: ${error}`);
    }
  }
}
