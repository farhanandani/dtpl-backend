// Sama dengan PASSWORD_PATTERN di frontend: minimal 8 karakter, memuat huruf dan angka.
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
export const PASSWORD_MESSAGE =
  'Kata sandi minimal 8 karakter serta memuat huruf dan angka';

export const SALT_ROUNDS = 10;
