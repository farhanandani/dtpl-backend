export default () => ({
  env: process.env.NODE_ENV,
  port: parseInt(process.env.PORT ?? '3000', 10),
  frontendUrl: process.env.FRONTEND_URL,
  database: {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT ?? '3306', 10),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    name: process.env.DB_NAME,
  },
  jwt: {
    accessSecret: process.env.ACCESS_TOKEN_SECRET,
    accessExpiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN,
    refreshSecret: process.env.REFRESH_TOKEN_SECRET,
    refreshExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN,
  },
  logLevel: process.env.LOG_LEVEL,
  mail: {
    host: process.env.MAIL_HOST,
    port: parseInt(process.env.MAIL_PORT ?? '587', 10),
    user: process.env.MAIL_USER,
    password: process.env.MAIL_PASSWORD,
    from: process.env.MAIL_FROM,
  },
  rustFs: {
    rustfsEndpoint: process.env.RUSTFS_ENDPOINT,
    rustfsRegion: process.env.RUSTFS_REGION || 'us-east-1',
    rustfsAccessKey: process.env.RUSTFS_ACCESS_KEY,
    rustfsSecretKey: process.env.RUSTFS_SECRET_KEY,
    rustfsBucket: process.env.RUSTFS_BUCKET,
  },
});
