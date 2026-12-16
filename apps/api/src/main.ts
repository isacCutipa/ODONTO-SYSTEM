import './common/env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function iniciar() {
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
    throw new Error('Faltan DATABASE_URL o JWT_SECRET. Copia apps/api/.env.example a apps/api/.env');
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Las firmas y fotos de consentimientos viajan en base64
  app.useBodyParser('json', { limit: '5mb' });
  app.setGlobalPrefix('api');
  // Detrás del proxy de Railway, la IP real del usuario viene en X-Forwarded-For (para el límite de intentos del login)
  app.set('trust proxy', 1);
  app.enableCors({ origin: process.env.WEB_URL ?? 'http://localhost:5173' });
  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto);
  new Logger('Odonto-Family').log(`API lista en http://localhost:${puerto}/api`);
}
iniciar();
