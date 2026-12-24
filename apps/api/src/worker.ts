import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './app.module';
import { PingWorker } from './tracking/ping-worker';
import { RetentionJob } from './tracking/retention';

process.env.DB_POOL ??= '2'; // the worker may never take many database connections from the API

async function main() {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['error', 'warn', 'log'] });
  const worker = app.get(PingWorker), retention = app.get(RetentionJob);
  await retention.run();
  const daily = setInterval(() => retention.run().catch((e: Error) => console.error(e.message)), 24 * 3_600_000);
  worker.start();
  console.log('GPS worker is running.');
  const stop = async () => { clearInterval(daily); await worker.stop(); await app.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
