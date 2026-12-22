import { Module } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { BlobFileStorage } from './blob-file-storage.js';
import { FileStorage, LocalFileStorage } from './file-storage.js';
import { UploadStore } from './uploads.js';

@Module({
  providers: [
    {
      provide: FileStorage,
      inject: [APP_ENV],
      useFactory: ({ onVercel, uploadDir }: AppEnv): FileStorage =>
        onVercel ? new BlobFileStorage() : new LocalFileStorage(uploadDir),
    },
    UploadStore,
  ],
  exports: [FileStorage, UploadStore],
})
export class FilesModule {}
