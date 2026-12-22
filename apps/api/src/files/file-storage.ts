import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

/** A new path for a file. Never taken from a sender. */
export function newFilePath(extension: string): string {
  return `messages/${randomUUID()}.${extension}`;
}

/** Private storage for uploaded files. */
export abstract class FileStorage {
  /** Stores the file and returns its path. */
  abstract save(data: Buffer, extension: string): Promise<string>;
  abstract read(path: string): Promise<Buffer>;
  abstract delete(path: string): Promise<void>;
}

/** Keeps files in a folder on this machine, outside anything the web server exposes. */
export class LocalFileStorage extends FileStorage {
  private readonly root: string;

  constructor(root: string) {
    super();
    this.root = resolve(root);
  }

  async save(data: Buffer, extension: string): Promise<string> {
    const path = newFilePath(extension);
    const file = this.locate(path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data, { flag: 'wx' });
    return path;
  }

  async read(path: string): Promise<Buffer> {
    return readFile(this.locate(path));
  }

  async delete(path: string): Promise<void> {
    await rm(this.locate(path), { force: true });
  }

  private locate(path: string): string {
    const file = resolve(this.root, path);
    if (!file.startsWith(this.root + sep))
      throw new Error('File path is outside the upload folder');
    return file;
  }
}
