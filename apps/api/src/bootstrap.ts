import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { brand } from '@freight/brand';
import helmet from 'helmet';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { config } from './config';

/** Used by the real program and by the tests, so the tests see the same API. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('v1');
  (app as NestExpressApplication).useBodyParser('json', { limit: '2mb' }); // a product import is up to 1 MB of CSV
  app.use(helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'", "'unsafe-inline'"], 'upgrade-insecure-requests': null } }, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({ origin: config.WEB_ORIGIN.split(','), credentials: true });
  app.enableShutdownHooks();
  const document = buildOpenApi(app);
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs/openapi.json', customSiteTitle: `${brand.name.en} API`, swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tagsSorter: 'alpha' } });
  return document;
}

export function buildOpenApi(app: INestApplication) {
  const options = new DocumentBuilder().setTitle(`${brand.name.en} API`).setVersion('0.1.0').addBearerAuth()
    .setDescription(['**How to sign in here**', '1. `POST /v1/auth/login` with phone or email and password.', '2. `GET /v1/dev/messages` shows the code (local mode only).', '3. `POST /v1/auth/verify-code`, then press **Authorize** and paste `accessToken`.', '',
      'Money is in halalas (2450 = SAR 24.50). Time is UTC. Errors always look like `{ code, message, details? }`, and `message` follows `Accept-Language` (`en` or `ar`).'].join('\n'))
    .build();
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, options, { operationIdFactory: (c, m) => `${c.replace('Controller', '').toLowerCase()}_${m}` }));
}
