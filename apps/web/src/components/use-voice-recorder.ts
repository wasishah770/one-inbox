'use client';

import { useEffect, useRef, useState } from 'react';

const LONGEST_SECONDS = 180;

/** Records voice notes with the microphone and hands each over as a file. */
export function useVoiceRecorder(onRecorded: (file: File) => void) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recording = seconds !== null;

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((value) => (value ?? 0) + 1), 1_000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (seconds !== null && seconds >= LONGEST_SECONDS) recorder.current?.stop();
  }, [seconds]);

  // Leaving the page or closing the form switches the microphone off.
  useEffect(
    () => () => {
      const active = recorder.current;
      if (active === null) return;
      active.onstop = null;
      for (const track of active.stream.getTracks()) track.stop();
    },
    [],
  );

  async function start() {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('The microphone is not available. Allow it in the browser, or choose a file.');
      return;
    }
    const chunks: Blob[] = [];
    const active = new MediaRecorder(stream, { audioBitsPerSecond: 48_000 });
    active.ondataavailable = ({ data }) => chunks.push(data);
    active.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      recorder.current = null;
      setSeconds(null);
      const type = active.mimeType.split(';')[0] ?? 'audio/webm';
      onRecorded(new File(chunks, `Voice note.${type.split('/')[1] ?? 'webm'}`, { type }));
    };
    active.start();
    recorder.current = active;
    setSeconds(0);
  }

  return {
    recording,
    /** Length so far, such as 0:07. */
    length: `${Math.floor((seconds ?? 0) / 60)}:${String((seconds ?? 0) % 60).padStart(2, '0')}`,
    error,
    toggle: () => (recording ? recorder.current?.stop() : void start()),
  };
}
