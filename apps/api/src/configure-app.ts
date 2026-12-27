import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { DESKTOP_ORIGIN } from './modules/auth/session-transport';

export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: [config.getOrThrow<string>('webUrl'), DESKTOP_ORIGIN],
    credentials: true,
  });
  app.use(cookieParser());
  // LiveKit signs the exact bytes it sends, so its webhooks stay unparsed.
  (app as NestExpressApplication).useBodyParser('text', {
    type: 'application/webhook+json',
    limit: '256kb',
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (config.getOrThrow<string>('nodeEnv') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Guildcore API')
      .setDescription('Guildcore community platform backend')
      .setVersion('1.0')
      .addCookieAuth('guildcore.session')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}
