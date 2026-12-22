import { Module } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { FileStorage, LocalFileStorage } from './file-storage.js';

@Module({
  providers: [
    {
      provide: FileStorage,
      inject: [APP_ENV],
      useFactory: (env: AppEnv): FileStorage => new LocalFileStorage(env.uploadDir),
    },
  ],
  exports: [FileStorage],
})
export class FilesModule {}
