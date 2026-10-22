import { randomBytes } from 'crypto';

// Token mentah dikirim lewat email, yang disimpan di DB cuma hash-nya (lihat hashToken).
export function generateRandomToken(): string {
  return randomBytes(32).toString('hex');
}
