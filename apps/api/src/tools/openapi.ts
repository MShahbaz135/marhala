import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { AppModule } from '../app.module';
import { buildOpenApi } from '../bootstrap';
/** Writes the API description to docs/openapi.json, for Postman and other tools. */
async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('v1');
  const doc = buildOpenApi(app);
  writeFileSync('../../docs/openapi.json', JSON.stringify(doc, null, 2));
  console.log(`${Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0)} routes written to docs/openapi.json`);
  await app.close();
}
main().then(() => process.exit(0));
