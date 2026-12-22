import { createHash } from 'node:crypto';
import {
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { UPLOAD_LIMITS } from '@one-inbox/shared';
import type { Attachment } from '../generated/prisma/client.js';
import { FileStorage } from './file-storage.js';
import { detectFileType, type FileType } from './file-type.js';

export interface CheckedFile {
  readonly data: Buffer;
  readonly type: FileType;
  readonly sha256: string;
}

/** What the database keeps about a stored file. */
export type StoredUpload = Pick<
  Attachment,
  'kind' | 'contentType' | 'sizeBytes' | 'sha256' | 'storagePath'
>;

@Injectable()
export class UploadStore {
  constructor(private readonly storage: FileStorage) {}

  /** Stores the files and then their rows. If the rows cannot be written, the files go again. */
  async store<T>(
    files: readonly CheckedFile[],
    writeRows: (uploads: readonly StoredUpload[]) => Promise<T>,
  ): Promise<T> {
    const uploads: StoredUpload[] = [];
    try {
      for (const { data, type, sha256 } of files) {
        const storagePath = await this.storage.save(data, type.extension);
        const { kind, contentType } = type;
        uploads.push({ kind, contentType, sizeBytes: data.length, sha256, storagePath });
      }
      return await writeRows(uploads);
    } catch (error) {
      await Promise.all(uploads.map(({ storagePath }) => this.storage.delete(storagePath)));
      throw error;
    }
  }
}

export function checkFiles(uploads: readonly Buffer[]): CheckedFile[] {
  const total = uploads.reduce((sum, { length }) => sum + length, 0);
  if (total > UPLOAD_LIMITS.maxTotalBytes) {
    throw new PayloadTooLargeException('The files are larger than 4 MB together');
  }
  const files = new Map<string, CheckedFile>();
  for (const data of uploads) {
    const type = detectFileType(data);
    if (type === null) {
      throw new UnsupportedMediaTypeException(
        'Only JPEG, PNG and WebP images and OGG, MP3, M4A, WAV and WebM audio are accepted',
      );
    }
    if (type.kind === 'IMAGE' && data.length > UPLOAD_LIMITS.maxImageBytes) {
      throw new PayloadTooLargeException('An image can be at most 2.9 MB');
    }
    // The same file attached twice is kept once.
    const sha256 = createHash('sha256').update(data).digest('hex');
    files.set(sha256, { data, type, sha256 });
  }
  return [...files.values()];
}
