// How the store is called. The store itself is Vercel's, so only a deployment can test it.
import type * as vercelBlob from '@vercel/blob';
import { describe, expect, it, vi } from 'vitest';
import { BlobFileStorage } from './blob-file-storage.js';

type Blob = Pick<typeof vercelBlob, 'put' | 'get' | 'del'>;

function createStorage(answers: { get?: unknown } = {}) {
  const blob = {
    put: vi.fn((pathname: string) => Promise.resolve({ pathname })),
    get: vi.fn(() => Promise.resolve(answers.get ?? null)),
    del: vi.fn(() => Promise.resolve()),
  };
  return { blob, storage: new BlobFileStorage(blob as unknown as Blob) };
}

describe('BlobFileStorage', () => {
  it('saves files as private, under a name of its own', async () => {
    const { blob, storage } = createStorage();
    const data = Buffer.from('hello');
    const path = await storage.save(data, 'png');
    expect(path).toMatch(/^messages\/[0-9a-f-]{36}\.png$/);
    expect(blob.put).toHaveBeenCalledWith(path, data, { access: 'private' });
  });

  it('reads a whole file', async () => {
    const stream = new Response('hello').body;
    const { blob, storage } = createStorage({ get: { statusCode: 200, stream } });
    expect((await storage.read('messages/a.png')).toString()).toBe('hello');
    expect(blob.get).toHaveBeenCalledWith('messages/a.png', { access: 'private' });
  });

  it('fails for a file that is not there', async () => {
    await expect(createStorage().storage.read('messages/a.png')).rejects.toThrow(/not in the Blob/);
  });

  it('deletes a file', async () => {
    const { blob, storage } = createStorage();
    await storage.delete('messages/a.png');
    expect(blob.del).toHaveBeenCalledWith('messages/a.png');
  });
});
