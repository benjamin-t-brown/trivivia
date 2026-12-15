const isProduction = process.env.NODE_ENV === 'production';
const DEV_COOKIE_SECRET = 'dev-only-cookie-secret-change-me-000000';
const DEV_JWT_SECRET = 'dev-only-jwt-secret-change-me-00000000';

const isWeakSecret = (value: string | undefined) =>
  !value || value.length < 32 || value === 'cookie_secret';

const cookieSecret = process.env['COOKIE_SECRET'];
const jwtSecret = process.env['JWT_SECRET'];

if (
  isProduction &&
  (isWeakSecret(cookieSecret) ||
    isWeakSecret(jwtSecret) ||
    cookieSecret === jwtSecret)
) {
  throw new Error(
    'COOKIE_SECRET and JWT_SECRET must be set to different random values of at least 32 characters in production.'
  );
}

const corsOrigins = (
  process.env['CORS_ORIGINS'] ||
  (isProduction
    ? 'https://trivivia.net,https://www.trivivia.net'
    : 'http://localhost:3005,http://localhost:3006,http://127.0.0.1:3005,http://127.0.0.1:3006')
)
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const trustProxy = Number(process.env['TRUST_PROXY'] || 1);

const env = {
  cookieSecret: cookieSecret || DEV_COOKIE_SECRET,
  jwtSecret: jwtSecret || DEV_JWT_SECRET,
  corsOrigins,
  trustProxy: Number.isFinite(trustProxy) ? trustProxy : 1,
  db: {
    user: process.env['DB_USER'] || 'user',
    pw: process.env['DB_PASSWORD'] || 'password',
  },
  logLevel:
    (process.env['LOG_LEVEL'] as 'debug' | 'info') ||
    (isProduction ? 'info' : 'debug'),
  isProduction,
};

export default env;
