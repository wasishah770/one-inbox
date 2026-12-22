'use client';

import { useVoiceRecorder } from './use-voice-recorder';

/** Records a voice note with the microphone and hands it over as a file. */
export function VoiceRecorder({ onRecorded }: { onRecorded: (file: File) => void }) {
  const { recording, length, error, toggle } = useVoiceRecorder(onRecorded);
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        className={`block-button ${recording ? 'block-button-primary' : ''}`}
      >
        {recording ? `Stop recording ${length}` : 'Record a voice note'}
      </button>
      {error !== null && (
        <p role="alert" className="w-full font-medium text-alarm">
          {error}
        </p>
      )}
    </>
  );
}
