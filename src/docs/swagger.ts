import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { VERSION } from '../version.js';

const DESCRIPTION = `NoteLab is a small notes application for learning API testing.

**Email rule:** after trimming, at most 254 characters, matching \`^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$\`.

**Errors:** every error has the shape of the \`ErrorBodyDoc\` schema, except malformed JSON, which returns \`{ "code": "INVALID_JSON", "message": "..." }\`.`;

/** UI at /api/docs, JSON at /api/docs-json. The files come from the package, never from a CDN. */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('NoteLab API')
    .setDescription(DESCRIPTION)
    .setVersion(VERSION)
    .addBearerAuth()
    .addCookieAuth('notelab_session')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), {
    jsonDocumentUrl: 'api/docs-json',
    // The default validator badge would call another host.
    swaggerOptions: { validatorUrl: null },
  });
}
