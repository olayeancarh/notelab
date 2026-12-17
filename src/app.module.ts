import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { IdGuard } from './common/id.guard.js';
import { NotesService } from './notes/notes.service.js';
import { BodyReader } from './common/body-reader.js';
import type { Clock } from './common/clock.js';
import { CLOCK, OPTIONS } from './common/tokens.js';
import type { Options } from './options.js';
import { seedDemoData } from './store/seed.js';
import { Store } from './store/store.js';

@Module({})
export class AppModule {
  static register(options: Options, controllers: Type[], clock: Clock): DynamicModule {
    return {
      module: AppModule,
      controllers,
      providers: [
        { provide: OPTIONS, useValue: options },
        { provide: CLOCK, useValue: clock },
        {
          provide: Store,
          inject: [CLOCK],
          useFactory: async (c: Clock) => {
            const store = new Store(c);
            await seedDemoData(store);
            return store;
          },
        },
        AuthService,
        NotesService,
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: IdGuard },
        { provide: APP_INTERCEPTOR, useClass: BodyReader },
      ],
    };
  }
}
