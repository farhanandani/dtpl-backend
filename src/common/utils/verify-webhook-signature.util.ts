import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Header mentah dari request webhook Sumopod. Dua jalur verifikasi berbagi
 * tipe ini: `svix-id`/`svix-timestamp`/`svix-signature` untuk jalur Svix
 * HMAC, `X-Webhook-Token` untuk jalur token statis. Dokumentasi Sumopod
 * menyebut `svix-id` selalu dikirim meski jalur yang dipakai token statis.
 */
export type HeaderWebhook = {
  svixId?: string;
  svixTimestamp?: string;
  svixSignature?: string;
  webhookToken?: string;
};

/** Rahasia yang dikonfigurasi di backend untuk memverifikasi webhook. */
export type RahasiaWebhook = {
  signingSecret?: string;
  staticToken?: string;
};

export type HasilVerifikasi =
  { valid: true } | { valid: false; alasan: string };

/** Toleransi selisih `svix-timestamp` terhadap waktu sekarang, dua arah. */
export const TOLERANSI_TIMESTAMP_DETIK = 300;

/**
 * Bungkus `timingSafeEqual` supaya aman dipakai untuk membandingkan dua
 * buffer yang panjangnya belum diketahui sama — Node melempar kalau
 * panjangnya berbeda, di sini cukup dianggap tidak cocok.
 */
function bandingkanAman(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function timestampDalamToleransi(svixTimestamp: string, now: Date): boolean {
  const ts = Number(svixTimestamp);
  if (!Number.isFinite(ts)) {
    return false;
  }
  const selisihDetik = Math.abs(Math.floor(now.getTime() / 1000) - ts);
  return selisihDetik <= TOLERANSI_TIMESTAMP_DETIK;
}

function verifikasiSvix(
  rawBody: string,
  headers: Required<
    Pick<HeaderWebhook, 'svixId' | 'svixTimestamp' | 'svixSignature'>
  >,
  signingSecret: string,
  now: Date,
): HasilVerifikasi {
  const { svixId, svixTimestamp, svixSignature } = headers;

  if (!timestampDalamToleransi(svixTimestamp, now)) {
    return {
      valid: false,
      alasan: 'Timestamp svix-timestamp di luar toleransi ±300 detik',
    };
  }

  const kandidat = svixSignature
    .split(' ')
    .map((bagian) => bagian.trim())
    .filter((bagian) => bagian.length > 0);

  const kandidatBerformat = kandidat.filter((bagian) =>
    bagian.startsWith('v1,'),
  );
  if (kandidatBerformat.length === 0) {
    return {
      valid: false,
      alasan:
        'Format header svix-signature tidak valid, harapkan v1,<tanda tangan>',
    };
  }

  const secretBytes = Buffer.from(
    signingSecret.replace(/^whsec_/, ''),
    'base64',
  );
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = createHmac('sha256', secretBytes)
    .update(signedContent)
    .digest('base64');
  const expectedBuffer = Buffer.from(expected, 'base64');

  const cocok = kandidatBerformat.some((bagian) => {
    const nilai = bagian.slice('v1,'.length);
    return bandingkanAman(Buffer.from(nilai, 'base64'), expectedBuffer);
  });

  if (!cocok) {
    return { valid: false, alasan: 'Tanda tangan svix tidak valid' };
  }

  return { valid: true };
}

function verifikasiTokenStatis(
  headers: HeaderWebhook,
  staticToken: string,
): HasilVerifikasi {
  const { webhookToken } = headers;
  if (!webhookToken) {
    return { valid: false, alasan: 'Header X-Webhook-Token tidak ada' };
  }

  const cocok = bandingkanAman(
    Buffer.from(webhookToken, 'utf8'),
    Buffer.from(staticToken, 'utf8'),
  );
  if (!cocok) {
    return { valid: false, alasan: 'Token webhook tidak valid' };
  }

  return { valid: true };
}

/**
 * Memverifikasi webhook pembayaran Sumopod lewat salah satu dari dua jalur
 * yang didukung: Svix HMAC (`signingSecret` + tiga header svix lengkap) atau
 * token statis (`staticToken` + header `X-Webhook-Token`). Fungsi murni,
 * tidak menyentuh request/response NestJS maupun entity — hanya mengimpor
 * `crypto` bawaan Node supaya bisa diuji unit tanpa MikroORM.
 */
export function verifikasiWebhook(
  rawBody: string,
  headers: HeaderWebhook,
  rahasia: RahasiaWebhook,
  now: Date = new Date(),
): HasilVerifikasi {
  const { signingSecret, staticToken } = rahasia;

  if (!signingSecret && !staticToken) {
    return { valid: false, alasan: 'Verifikasi webhook belum dikonfigurasi' };
  }

  const headerSvixLengkap = Boolean(
    headers.svixId && headers.svixTimestamp && headers.svixSignature,
  );

  if (signingSecret && headerSvixLengkap) {
    return verifikasiSvix(
      rawBody,
      {
        svixId: headers.svixId as string,
        svixTimestamp: headers.svixTimestamp as string,
        svixSignature: headers.svixSignature as string,
      },
      signingSecret,
      now,
    );
  }

  if (staticToken) {
    return verifikasiTokenStatis(headers, staticToken);
  }

  return { valid: false, alasan: 'Header svix tidak lengkap' };
}
