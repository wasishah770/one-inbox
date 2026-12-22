export interface FileType {
  readonly kind: 'VOICE' | 'IMAGE';
  readonly contentType: string;
  readonly extension: string;
}

const JPEG: FileType = { kind: 'IMAGE', contentType: 'image/jpeg', extension: 'jpg' };
const PNG: FileType = { kind: 'IMAGE', contentType: 'image/png', extension: 'png' };
const WEBP: FileType = { kind: 'IMAGE', contentType: 'image/webp', extension: 'webp' };
const OGG: FileType = { kind: 'VOICE', contentType: 'audio/ogg', extension: 'ogg' };
const MP3: FileType = { kind: 'VOICE', contentType: 'audio/mpeg', extension: 'mp3' };
const M4A: FileType = { kind: 'VOICE', contentType: 'audio/mp4', extension: 'm4a' };
const WAV: FileType = { kind: 'VOICE', contentType: 'audio/wav', extension: 'wav' };
const WEBM: FileType = { kind: 'VOICE', contentType: 'audio/webm', extension: 'webm' };

/**
 * Recognises the supported images and voice formats from the file's first bytes. The name and
 * type the sender claims are ignored, so a web page renamed to "photo.jpg" is refused.
 */
export function detectFileType(data: Buffer): FileType | null {
  const ascii = (start: number, end: number) => data.toString('latin1', start, end);
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => data[index] === byte);

  if (startsWith(0xff, 0xd8, 0xff)) return JPEG;
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return PNG;
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return WEBP;
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return WAV;
  if (ascii(0, 4) === 'OggS') return OGG;
  if (ascii(4, 8) === 'ftyp') return M4A;
  if (startsWith(0x1a, 0x45, 0xdf, 0xa3)) return WEBM;
  if (ascii(0, 3) === 'ID3') return MP3;
  // An MPEG audio frame: 11 sync bits, then a layer that is not "reserved".
  if (data[0] === 0xff && ((data[1] ?? 0) & 0xe0) === 0xe0 && ((data[1] ?? 0) & 0x06) !== 0) {
    return MP3;
  }
  return null;
}
