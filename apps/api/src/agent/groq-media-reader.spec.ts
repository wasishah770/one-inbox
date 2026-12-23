import { Groq } from 'groq-sdk';
import { describe, expect, it } from 'vitest';
import { GroqMediaReader } from './groq-media-reader.js';

const voice = { data: Buffer.from('OggS'), contentType: 'audio/ogg', name: 'note.ogg' };

const transcript = (language: string, ...segments: [string, number][]) => ({
  text: segments.map(([text]) => text).join(' '),
  language,
  segments: segments.map(([text, no_speech_prob]) => ({ text, no_speech_prob })),
});

const written = (content: string) => ({ choices: [{ message: { content } }] });

/**
 * A reader whose HTTP calls are answered in order; a number is an error status. Records the
 * language each transcription asked for, and what each other call sent.
 */
function readerWith(...answers: unknown[]) {
  const languages: (string | null)[] = [];
  const requests: string[] = [];
  let calls = 0;
  const fetch = (url: unknown, init?: { body?: unknown }): Promise<Response> => {
    // The SDK first checks with a data: URL whether fetch supports form data.
    if (String(url).startsWith('data:')) return Promise.resolve(new Response(''));
    if (init?.body instanceof FormData) {
      const language = init.body.get('language');
      languages.push(typeof language === 'string' ? language : null);
    } else {
      requests.push(String(init?.body));
    }
    const answer = answers[calls++];
    return Promise.resolve(
      typeof answer === 'number' ? new Response('{}', { status: answer }) : Response.json(answer),
    );
  };
  const groq = new Groq({ apiKey: 'test-key', maxRetries: 0, fetch });
  return { reader: new GroqMediaReader(groq), languages, requests };
}

describe('GroqMediaReader', () => {
  it('writes English speech down as it is', async () => {
    const { reader, languages, requests } = readerWith(
      transcript('English', ['first pass', 0.01]),
      transcript('English', [' final text ', 0.2]),
    );
    expect(await reader.transcribe(voice)).toBe('final text');
    expect(languages).toEqual([null, 'en']);
    expect(requests).toHaveLength(0);
  });

  it.each(['Urdu', 'Hindi'])('combines three versions of speech heard as %s', async (heard) => {
    const { reader, languages, requests } = readerWith(
      transcript(heard, ['as heard first', 0.01]),
      transcript('English', ['in English letters', 0.01]),
      transcript('Hindi', ['as Hindi', 0.01]),
      written(' Mujhe plot chahiye '),
    );
    expect(await reader.transcribe(voice)).toBe('Mujhe plot chahiye');
    expect(languages).toEqual([null, 'en', 'hi']);
    for (const text of ['as heard first', 'in English letters', 'as Hindi']) {
      expect(requests[0]).toContain(text);
    }
  });

  const urdu = [
    transcript('Urdu', ['a', 0.01]),
    transcript('English', ['b', 0.01]),
    transcript('Hindi', ['c', 0.01]),
  ];

  it('asks another model when the first one cannot write the text', async () => {
    const { reader, requests } = readerWith(...urdu, 503, written('Mujhe plot chahiye'));
    expect(await reader.transcribe(voice)).toBe('Mujhe plot chahiye');
    expect(requests).toHaveLength(2);
  });

  it('fails instead of storing a poor text when no model can write it', async () => {
    const { reader } = readerWith(...urdu, 503, written(' '));
    await expect(reader.transcribe(voice)).rejects.toThrow(/503/);
  });

  it.each([
    ['silence', 'you', 0.7],
    ['noise', '.', 0.3],
  ])('returns nothing for %s, without a second pass', async (_, text, noSpeech) => {
    const { reader, languages } = readerWith(transcript('English', [text, noSpeech]));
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
