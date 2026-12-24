import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { config } from './config';

async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  configureApp(app);
  await app.listen(config.PORT);
  console.log(`API      http://localhost:${config.PORT}/v1/health`);
  console.log(`Swagger  http://localhost:${config.PORT}/docs`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
