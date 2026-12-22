import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFileStorage } from './file-storage.js';
import { detectFileType } from './file-type.js';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(parts.map((part) => Buffer.from(part as string, 'latin1')));

describe('detectFileType', () => {
  it.each([
    ['image/jpeg', bytes([0xff, 0xd8, 0xff, 0xe0])],
    ['image/png', bytes([0x89], 'PNG\r\n', [0x1a, 0x0a])],
    ['image/webp', bytes('RIFF1234WEBP')],
    ['audio/wav', bytes('RIFF1234WAVE')],
    ['audio/ogg', bytes('OggS')],
    ['audio/mp4', bytes([0, 0, 0, 32], 'ftypM4A ')],
    ['audio/webm', bytes([0x1a, 0x45, 0xdf, 0xa3])],
    ['audio/mpeg', bytes('ID3')],
    ['audio/mpeg', bytes([0xff, 0xfb, 0x90])],
  ])('recognises %s', (contentType, data) => {
    expect(detectFileType(data)?.contentType).toBe(contentType);
  });

  it.each([
    ['HTML', bytes('<html><script>')],
    ['SVG', bytes('<svg xmlns=')],
    ['PDF', bytes('%PDF-1.7')],
    ['a program', bytes('MZ')],
    ['an empty file', bytes('')],
  ])('refuses %s', (_name, data) => {
    expect(detectFileType(data)).toBeNull();
  });
});

describe('LocalFileStorage', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'one-inbox-storage-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true });
  });

  it('saves, reads and deletes a file', async () => {
    const storage = new LocalFileStorage(root);
    const path = await storage.save(Buffer.from('hello'), 'txt');
    expect((await storage.read(path)).toString()).toBe('hello');
    await storage.delete(path);
    await expect(storage.read(path)).rejects.toThrow();
  });

  it('refuses paths outside its folder', async () => {
    const storage = new LocalFileStorage(root);
    await expect(storage.read('../../secret.txt')).rejects.toThrow(/outside/);
    await expect(storage.read(`${root}-other/file`)).rejects.toThrow(/outside/);
  });
});
