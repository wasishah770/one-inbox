import { Global, Module } from '@nestjs/common';
import { loadEnv, type AppEnv } from './env.js';

/** Injection token for the validated environment: `@Inject(APP_ENV) env: AppEnv`. */
export const APP_ENV = Symbol('APP_ENV');

@Global()
@Module({
  providers: [{ provide: APP_ENV, useFactory: (): AppEnv => loadEnv(process.env) }],
  exports: [APP_ENV],
})
export class ConfigModule {}
