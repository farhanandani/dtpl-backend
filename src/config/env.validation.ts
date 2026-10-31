import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),
  FRONTEND_URL: Joi.string().required(),

  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().default(3306),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().allow('').required(),
  DB_NAME: Joi.string().required(),

  ACCESS_TOKEN_SECRET: Joi.string().min(16).required(),
  ACCESS_TOKEN_EXPIRES_IN: Joi.string().default('15m'),
  REFRESH_TOKEN_SECRET: Joi.string().min(16).required(),
  REFRESH_TOKEN_EXPIRES_IN: Joi.string().default('7d'),

  LOG_LEVEL: Joi.string()
    .valid('error', 'warn', 'info', 'debug')
    .default('info'),

  MAIL_HOST: Joi.string().required(),
  MAIL_PORT: Joi.number().default(587),
  MAIL_USER: Joi.string().required(),
  MAIL_PASSWORD: Joi.string().required(),
  MAIL_FROM: Joi.string().default('noreply@digivow.com'),

  // Sengaja opsional, bukan required: .env yang sudah dipakai tim tidak boleh
  // membuat aplikasi gagal boot hanya karena pembayaran belum dikonfigurasi.
  // PaymentsService melempar error yang jelas saat dipakai tanpa konfigurasi.
  PAYMENT_BASE_URL: Joi.string()
    .uri()
    .default('https://api-pay-sandbox.sumopod.com'),
  PAYMENT_API_KEY: Joi.string().allow('').optional(),
  PAYMENT_WEBHOOK_SECRET: Joi.string().allow('').optional(),
  PAYMENT_WEBHOOK_TOKEN: Joi.string().allow('').optional(),
  PAYMENT_EXPIRES_IN_HOURS: Joi.number().min(1).max(24).default(24),
  PAYMENT_DUE_DAYS: Joi.number().min(1).default(7),
  PAYMENT_SUCCESS_URL: Joi.string().allow('').optional(),
  PAYMENT_CANCEL_URL: Joi.string().allow('').optional(),
});
