import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createRateLimitMiddleware } from './common/rate-limit.middleware';
import { securityHeadersMiddleware } from './common/security-headers.middleware';
import { compressionMiddleware } from './common/compression.middleware';
import { registerBodyParsers } from './common/body-parsers';

async function bootstrap() {
  // Fail fast on weak / missing JWT secret in production
  const jwtSecret = process.env.JWT_SECRET ?? '';
  const isProd = (process.env.NODE_ENV || '').toLowerCase() === 'production';
  if (isProd) {
    if (!jwtSecret || jwtSecret.length < 32) {
      throw new Error(
        'JWT_SECRET must be set to a strong random value (>= 32 chars) in production',
      );
    }
    if (
      jwtSecret.includes('dev_') ||
      jwtSecret === 'imkan-otp' ||
      jwtSecret.toLowerCase().includes('change')
    ) {
      throw new Error('JWT_SECRET appears to be a development placeholder; refuse to start in production');
    }
  } else if (!jwtSecret) {
    // eslint-disable-next-line no-console
    console.warn('[security] JWT_SECRET is not set — auth will fail until configured');
  }

  // Production must never boot with http public/API URLs (mixed content,
  // tokens over plaintext). Localhost stays allowed for development.
  if (isProd) {
    const urlVars = ['FRONTEND_URL', 'PUBLIC_APP_URL', 'PUBLIC_API_URL', 'STORAGE_PUBLIC_BASE_URL', 'GOOGLE_CALLBACK_URL', 'CORS_ORIGINS', 'FRONTEND_ORIGIN'];
    for (const name of urlVars) {
      const value = process.env[name];
      if (!value) continue;
      for (const part of value.split(',').map((v) => v.trim()).filter(Boolean)) {
        let parsed: URL;
        try { parsed = new URL(part.replace('*', 'wildcard')); } catch { continue; }
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
        if (parsed.protocol !== 'https:' && !local) {
          throw new Error(`${name} must use https in production (got ${parsed.protocol}//${parsed.hostname})`);
        }
      }
    }
  }

  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const http = app.getHttpAdapter().getInstance();

  // Trust X-Forwarded-For/Proto ONLY when explicitly configured
  // (TRUST_PROXY=1 behind nginx/Render/Cloudflare). Auto-trusting in
  // production let direct clients spoof IPs past the rate limiter.
  if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
    http.set('trust proxy', 1);
  } else if (isProd) {
    // eslint-disable-next-line no-console
    console.warn('[security] TRUST_PROXY is not set — forwarded IP/proto headers are ignored. Set TRUST_PROXY=1 only behind a trusted TLS proxy.');
  }

  // Security headers on every response
  http.use(securityHeadersMiddleware);

  // Gzip JSON/text API responses (listings repeat owner/avatar per row).
  http.use(compressionMiddleware);

  // Rate limiting (auth stricter, bulk download limited, global soft cap)
  http.use(createRateLimitMiddleware());

  // Body parsers — global JSON limit stays small; /office (document
  // save/import payloads) gets a route-scoped larger limit. Large file
  // uploads use dedicated multipart routes. See common/body-parsers.ts.
  registerBodyParsers(http);

    // CORS: prefer explicit allow-list in production
  const corsOriginsEnv = process.env.CORS_ORIGINS || process.env.FRONTEND_ORIGIN || process.env.FRONTEND_URL || '';
  const corsOrigins = corsOriginsEnv
    .split(',')
    .map((o) => o.trim().replace(/\/$/, '')) // إزالة أي slash زائدة في النهاية
    .filter(Boolean);

  if (isProd && corsOrigins.length === 0) {
    // eslint-disable-next-line no-console
    console.warn(
      '[security] CORS_ORIGINS / FRONTEND_ORIGIN is empty in production — reflecting any Origin is disabled; set an allow-list',
    );
  }

    app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      // 1. السماح بطلبات السيرفر للسيرفر (Postman, Mobile apps) التي لا ترسل Origin header
      if (!origin) {
        return callback(null, true);
      }

      // إزالة الـ trailing slash لتفادي مشاكل المطابقة
      const cleanOrigin = origin.replace(/\/$/, '');

      // 2. التحقق مما إذا كان الـ Origin مسموحاً به في المتغيرات
      const isAllowed = corsOrigins.some((allowed) => {
        // دعم المطابقة المباشرة
        if (cleanOrigin === allowed) return true;
        // دعم النجوم (Wildcards) مثل https://*.vercel.app
        if (allowed.includes('*')) {
          const regex = new RegExp('^' + allowed.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
          return regex.test(cleanOrigin);
        }
        return false;
      });

      if (isAllowed || !isProd) {
        callback(null, true);
      } else {
        callback(new Error(`CORS Error: Origin ${origin} is not allowed`), false);
      }
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'Authorization', 'X-Requested-With', 'Range', 'Origin', 'X-Platform-Mfa-Token'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After', 'Content-Range', 'Content-Disposition', 'ETag'],
    maxAge: 600,
  });



  const server = await app.listen(process.env.PORT ?? 3001);
  // Slow-loris / hanging-connection protection.
  server.headersTimeout = 30_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 5_000;
}
bootstrap();
