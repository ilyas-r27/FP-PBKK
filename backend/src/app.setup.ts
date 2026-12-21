import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';

/**
 * Everything that is configured on the app instance. Used by main.ts AND by
 * the e2e tests, so the tests run the app exactly as in production.
 */
export function configureApp(app: INestApplication) {
  app.use(cookieParser()); // reads the refresh-token cookie

  // Only our frontend may call the API from a browser, with cookies.
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3001',
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown fields...
      forbidNonWhitelisted: true, // ...or rather reject them with 400
      transform: true, // build the DTO class instances (types, defaults)
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter());
  return app;
}
