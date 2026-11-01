import { createHmac } from 'crypto';
import {
  TOLERANSI_TIMESTAMP_DETIK,
  verifikasiWebhook,
} from './verify-webhook-signature.util';

const SECRET =
  'whsec_' + Buffer.from('rahasia-uji-panenhub').toString('base64');
const BODY =
  '{"event_type":"payment.completed","data":{"order_id":"INV-2610-001"}}';
const NOW = new Date('2026-10-31T03:00:00Z');
const TS = String(Math.floor(NOW.getTime() / 1000));

function tandaTangan(
  body: string,
  id: string,
  ts: string,
  secret = SECRET,
): string {
  const bytes = Buffer.from(secret.replace('whsec_', ''), 'base64');
  return createHmac('sha256', bytes)
    .update(`${id}.${ts}.${body}`)
    .digest('base64');
}

describe('verifikasiWebhook jalur Svix HMAC', () => {
  it('menerima tanda tangan yang sah', () => {
    const sig = tandaTangan(BODY, 'msg_1', TS);
    const hasil = verifikasiWebhook(
      BODY,
      { svixId: 'msg_1', svixTimestamp: TS, svixSignature: `v1,${sig}` },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasil.valid).toBe(true);
  });

  it('menolak body yang diubah satu karakter', () => {
    const sig = tandaTangan(BODY, 'msg_1', TS);
    const bodyDiubah = BODY.replace('payment.completed', 'payment.completeX');
    const hasil = verifikasiWebhook(
      bodyDiubah,
      { svixId: 'msg_1', svixTimestamp: TS, svixSignature: `v1,${sig}` },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasil.valid).toBe(false);
  });

  it('menerima kalau salah satu dari beberapa tanda tangan cocok (rotasi secret)', () => {
    const sigBenar = tandaTangan(BODY, 'msg_1', TS);
    const sigSalah = tandaTangan(
      BODY,
      'msg_1',
      TS,
      'whsec_' + Buffer.from('rahasia-lain').toString('base64'),
    );
    const hasil = verifikasiWebhook(
      BODY,
      {
        svixId: 'msg_1',
        svixTimestamp: TS,
        svixSignature: `v1,${sigSalah} v1,${sigBenar}`,
      },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasil.valid).toBe(true);
  });

  it('menolak timestamp lebih dari 300 detik dari sekarang', () => {
    const tsTerlaluLama = String(
      Math.floor(NOW.getTime() / 1000) - (TOLERANSI_TIMESTAMP_DETIK + 1),
    );
    const sigLama = tandaTangan(BODY, 'msg_1', tsTerlaluLama);
    const hasilLama = verifikasiWebhook(
      BODY,
      {
        svixId: 'msg_1',
        svixTimestamp: tsTerlaluLama,
        svixSignature: `v1,${sigLama}`,
      },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasilLama.valid).toBe(false);

    const tsTerlaluJauh = String(
      Math.floor(NOW.getTime() / 1000) + (TOLERANSI_TIMESTAMP_DETIK + 1),
    );
    const sigJauh = tandaTangan(BODY, 'msg_1', tsTerlaluJauh);
    const hasilJauh = verifikasiWebhook(
      BODY,
      {
        svixId: 'msg_1',
        svixTimestamp: tsTerlaluJauh,
        svixSignature: `v1,${sigJauh}`,
      },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasilJauh.valid).toBe(false);
  });

  it('menerima timestamp tepat di batas toleransi', () => {
    const tsBatas = String(
      Math.floor(NOW.getTime() / 1000) - TOLERANSI_TIMESTAMP_DETIK,
    );
    const sig = tandaTangan(BODY, 'msg_1', tsBatas);
    const hasil = verifikasiWebhook(
      BODY,
      { svixId: 'msg_1', svixTimestamp: tsBatas, svixSignature: `v1,${sig}` },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasil.valid).toBe(true);
  });

  it('menolak header svix-signature yang tidak berformat v1,<sig>', () => {
    const hasil = verifikasiWebhook(
      BODY,
      {
        svixId: 'msg_1',
        svixTimestamp: TS,
        svixSignature: 'bukan-format-yang-benar',
      },
      { signingSecret: SECRET },
      NOW,
    );
    expect(hasil.valid).toBe(false);
    if (!hasil.valid) {
      expect(hasil.alasan).toMatch(/format/i);
    }
  });
});

describe('verifikasiWebhook jalur token statis', () => {
  const STATIC_TOKEN = 'whtok_rahasia-token-uji';

  it('menerima token yang sama', () => {
    const hasil = verifikasiWebhook(
      BODY,
      { svixId: 'msg_1', webhookToken: STATIC_TOKEN },
      { staticToken: STATIC_TOKEN },
      NOW,
    );
    expect(hasil.valid).toBe(true);
  });

  it('menolak token yang berbeda', () => {
    const hasil = verifikasiWebhook(
      BODY,
      { svixId: 'msg_1', webhookToken: 'whtok_token-salah-xxxxxxx' },
      { staticToken: STATIC_TOKEN },
      NOW,
    );
    expect(hasil.valid).toBe(false);
  });

  it('menolak token dengan panjang berbeda tanpa melempar', () => {
    expect(() =>
      verifikasiWebhook(
        BODY,
        { svixId: 'msg_1', webhookToken: 'pendek' },
        { staticToken: STATIC_TOKEN },
        NOW,
      ),
    ).not.toThrow();

    const hasil = verifikasiWebhook(
      BODY,
      { svixId: 'msg_1', webhookToken: 'pendek' },
      { staticToken: STATIC_TOKEN },
      NOW,
    );
    expect(hasil.valid).toBe(false);
  });
});

describe('verifikasiWebhook tanpa konfigurasi', () => {
  it('menolak kalau tidak ada rahasia yang terkonfigurasi', () => {
    const hasil = verifikasiWebhook(BODY, { svixId: 'msg_1' }, {}, NOW);
    expect(hasil.valid).toBe(false);
    if (!hasil.valid) {
      expect(hasil.alasan).toMatch(/belum dikonfigurasi/i);
    }
  });
});
