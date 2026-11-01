import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  clampExpiresInHours,
  sanitizeRedirectUrl,
} from './payment-config.util';

const PATH_BUAT_PEMBAYARAN = '/api/v1/payments';
const TIMEOUT_MS = 15_000;
const METODE_QRIS = 'QRIS';

export type HasilBuatPembayaran = {
  paymentId: string;
  gatewayOrderId: string;
  amount: number;
  // Biaya yang dipungut gateway (QRIS 0,7% + Rp 300) dan sisanya yang masuk ke
  // platform. Disimpan apa adanya dari Sumopod, tidak pernah dihitung ulang:
  // contoh di dokumentasinya sendiri tidak konsisten dengan tarif yang tertulis.
  gatewayFee: number | null;
  netAmount: number | null;
  paymentUrl: string;
  paymentCode: string | null;
  paymentCodeType: string | null;
  paymentChannelUsed: string | null;
  expiresAt: Date | null;
};

// Bentuk respons Sumopod. Field di luar ini diabaikan.
type ResponsPembayaran = {
  payment_id?: string;
  order_id?: string;
  amount?: number;
  fee?: number;
  net_amount?: number;
  payment_link_url?: string;
  payment_code?: string;
  payment_code_type?: string;
  payment_channel_used?: string;
  status?: string;
  expires_at?: string;
};

function angkaAtauNull(nilai: unknown): number | null {
  return typeof nilai === 'number' && Number.isFinite(nilai) ? nilai : null;
}

function teksAtauNull(nilai: unknown): string | null {
  return typeof nilai === 'string' && nilai.length > 0 ? nilai : null;
}

@Injectable()
export class SumopodClient {
  private readonly logger = new Logger(SumopodClient.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * Membuat link pembayaran QRIS di Sumopod.
   *
   * Tidak boleh dipanggil di dalam transaksi database: satu round trip HTTP menahan
   * lock baris selama berdetik-detik, dan kalau gateway berhasil tapi commit gagal,
   * ada QRIS hidup untuk tagihan yang tidak tercatat.
   *
   * Melempar kalau gagal, dan itu disengaja: pemanggil mengandalkan lemparan ini
   * untuk TIDAK menaikkan `linkAttempt`, sehingga permintaan bisa langsung diulang.
   */
  async buatPembayaran(input: {
    orderId: string;
    amount: number;
  }): Promise<HasilBuatPembayaran> {
    if (input.amount <= 0) {
      throw new BadRequestException('Nilai tagihan harus lebih dari 0');
    }

    const baseUrl = this.configService.get<string>('payment.baseUrl');
    const apiKey = this.configService.get<string>('payment.apiKey');
    if (!baseUrl || !apiKey) {
      throw new ServiceUnavailableException(
        'Pembayaran belum dikonfigurasi. Hubungi Superadmin.',
      );
    }

    // Return URL disaring, tidak diteruskan apa adanya: nilai yang ditolak
    // validator gateway akan menggagalkan seluruh penerbitan link, padahal
    // kedua field ini opsional. Yang cacat dibuang dan dicatat dengan nilainya
    // supaya salah konfigurasi terlihat dari log tanpa perlu deploy ulang.
    const successUrl = this.ambilReturnUrl('payment.successUrl');
    const cancelUrl = this.ambilReturnUrl('payment.cancelUrl');

    const body = {
      order_id: input.orderId,
      amount: input.amount,
      currency: 'IDR',
      expires_in_hours: clampExpiresInHours(
        this.configService.get<number>('payment.expiresInHours'),
      ),
      success_return_url: successUrl,
      cancel_return_url: cancelUrl,
      payment_method_type_code: METODE_QRIS,
    };

    let respons: Response;
    try {
      respons = await fetch(`${baseUrl}${PATH_BUAT_PEMBAYARAN}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `Gagal menghubungi gateway untuk ${input.orderId}: ${String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Gagal membuat tagihan pembayaran. Coba lagi beberapa saat lagi.',
      );
    }

    const teks = await respons.text();
    if (!respons.ok) {
      this.logger.error(
        `Gateway menolak ${input.orderId} dengan status ${respons.status}: ${teks}` +
          ` (success_return_url=${successUrl ?? '(tidak dikirim)'},` +
          ` cancel_return_url=${cancelUrl ?? '(tidak dikirim)'})`,
      );
      throw new ServiceUnavailableException(
        'Gagal membuat tagihan pembayaran. Coba lagi beberapa saat lagi.',
      );
    }

    let data: ResponsPembayaran;
    try {
      data = JSON.parse(teks) as ResponsPembayaran;
    } catch {
      this.logger.error(
        `Respons gateway untuk ${input.orderId} bukan JSON: ${teks}`,
      );
      throw new ServiceUnavailableException(
        'Respons gateway pembayaran tidak dapat dibaca. Coba lagi beberapa saat lagi.',
      );
    }

    // Tanpa dua field ini tagihan tidak bisa dibayar sama sekali, jadi respons
    // yang tidak memuatnya diperlakukan sebagai kegagalan, bukan sukses setengah.
    const paymentId = teksAtauNull(data.payment_id);
    const paymentUrl = teksAtauNull(data.payment_link_url);
    if (!paymentId || !paymentUrl) {
      this.logger.error(
        `Respons gateway untuk ${input.orderId} tidak memuat payment_id atau payment_link_url: ${teks}`,
      );
      throw new ServiceUnavailableException(
        'Gateway pembayaran tidak mengembalikan link yang bisa dipakai. Coba lagi beberapa saat lagi.',
      );
    }

    const expiresAt = teksAtauNull(data.expires_at);
    const waktuKedaluwarsa = expiresAt ? new Date(expiresAt) : null;

    return {
      paymentId,
      gatewayOrderId: teksAtauNull(data.order_id) ?? input.orderId,
      amount: angkaAtauNull(data.amount) ?? input.amount,
      gatewayFee: angkaAtauNull(data.fee),
      netAmount: angkaAtauNull(data.net_amount),
      paymentUrl,
      paymentCode: teksAtauNull(data.payment_code),
      paymentCodeType: teksAtauNull(data.payment_code_type),
      paymentChannelUsed: teksAtauNull(data.payment_channel_used),
      expiresAt:
        waktuKedaluwarsa && !Number.isNaN(waktuKedaluwarsa.getTime())
          ? waktuKedaluwarsa
          : null,
    };
  }

  /**
   * Membaca satu return URL dari konfigurasi dan membuangnya kalau tidak
   * memenuhi syarat gateway. Nilai yang dibuang dicatat apa adanya -- itulah
   * satu-satunya cara melihat isi env yang benar-benar dipakai proses ini.
   */
  private ambilReturnUrl(kunci: string): string | undefined {
    const mentah = this.configService.get<string>(kunci);
    const bersih = sanitizeRedirectUrl(mentah);
    if (mentah && !bersih) {
      this.logger.warn(
        `${kunci} diabaikan karena ditolak gateway (wajib https dan bukan localhost): ${JSON.stringify(mentah)}`,
      );
    }
    return bersih;
  }
}
