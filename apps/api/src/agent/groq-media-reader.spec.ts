import { Groq } from 'groq-sdk';
import { describe, expect, it } from 'vitest';
import { GroqMediaReader } from './groq-media-reader.js';

const voice = { data: Buffer.from('OggS'), contentType: 'audio/ogg', name: 'note.ogg' };

const transcript = (language: string, ...segments: [string, number][]) => ({
  text: segments.map(([text]) => text).join(' '),
  language,
  segments: segments.map(([text, no_speech_prob]) => ({ text, no_speech_prob })),
});

/** A reader whose HTTP calls are answered in order. Records the language each call asked for. */
function readerWith(...answers: unknown[]) {
  const languages: (string | null)[] = [];
  const fetch = (url: unknown, init?: { body?: unknown }): Promise<Response> => {
    // The SDK first checks with a data: URL whether fetch supports form data.
    if (String(url).startsWith('data:')) return Promise.resolve(new Response(''));
    const language = init?.body instanceof FormData ? init.body.get('language') : null;
    languages.push(typeof language === 'string' ? language : null);
    return Promise.resolve(Response.json(answers[languages.length - 1]));
  };
  const groq = new Groq({ apiKey: 'test-key', maxRetries: 0, fetch });
  return { reader: new GroqMediaReader(groq), languages };
}

describe('GroqMediaReader', () => {
  it.each([
    ['English', 'en'],
    ['Urdu', 'ur'],
    ['Hindi', 'ur'],
  ])('transcribes speech heard as %s in %s', async (heard, language) => {
    const { reader, languages } = readerWith(
      transcript(heard, ['first pass', 0.01]),
      transcript(heard, [' final text ', 0.2]),
    );
    expect(await reader.transcribe(voice)).toBe('final text');
    expect(languages).toEqual([null, language]);
  });

  it('returns nothing for silence, without a second pass', async () => {
    const { reader, languages } = readerWith(transcript('English', ['you', 0.7]));
    expect(await reader.transcribe(voice)).toBe('');
    expect(languages).toHaveLength(1);
  });

  it('fails when nothing comes back for an image', async () => {
    const { reader } = readerWith({ choices: [{ message: { content: ' ' } }] });
    await expect(
      reader.readImage({ ...voice, contentType: 'image/png', name: 'slip.png' }),
    ).rejects.toThrow(/returned nothing/);
  });
});
