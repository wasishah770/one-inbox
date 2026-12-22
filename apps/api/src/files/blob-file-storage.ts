import * as vercelBlob from '@vercel/blob';
import { FileStorage, newFilePath } from './file-storage.js';

/**
 * Keeps files in a private Vercel Blob store. Nobody can open them by their address: staff get
 * them through the API, which checks who is asking. Vercel provides the login to the store.
 */
export class BlobFileStorage extends FileStorage {
  constructor(private readonly blob: Pick<typeof vercelBlob, 'put' | 'get' | 'del'> = vercelBlob) {
    super();
  }

  async save(data: Buffer, extension: string): Promise<string> {
    const { pathname } = await this.blob.put(newFilePath(extension), data, { access: 'private' });
    return pathname;
  }

  async read(path: string): Promise<Buffer> {
    const file = await this.blob.get(path, { access: 'private' });
    if (file?.statusCode !== 200) throw new Error('The file is not in the Blob store');
    return Buffer.from(await new Response(file.stream).arrayBuffer());
  }

  async delete(path: string): Promise<void> {
    await this.blob.del(path);
  }
}
