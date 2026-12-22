'use client';

import { UPLOAD_LIMITS } from '@one-inbox/shared';
import { shrinkImage } from '@/lib/images';
import { VoiceRecorder } from './voice-recorder';

/** Records a voice note, or takes photos and audio files, and lists what was chosen. */
export function AttachFiles({
  files,
  onChange,
}: {
  files: readonly File[];
  onChange: (update: (current: readonly File[]) => readonly File[]) => void;
}) {
  async function add(added: readonly File[]) {
    const ready = await Promise.all(added.map(shrinkImage));
    onChange((current) => [...current, ...ready]);
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3 sm:gap-4">
        <VoiceRecorder onRecorded={(file) => void add([file])} />
        <label className="block-button cursor-pointer max-sm:px-3 focus-within:outline-3 focus-within:outline-offset-2">
          Add photo or audio
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,audio/*"
            className="sr-only"
            onChange={(event) => {
              void add([...(event.target.files ?? [])]);
              event.target.value = '';
            }}
          />
        </label>
      </div>
      {files.length > 0 && (
        <ul className="mt-4 divide-y divide-kerb border-y border-kerb">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-4">
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-sm text-pencil tabular-nums">
                {Math.max(1, Math.round(file.size / 1024))} KB
              </span>
              <button
                type="button"
                className="text-link min-h-11"
                aria-label={`Remove ${file.name}`}
                onClick={() => onChange((current) => current.filter((_, other) => other !== index))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Says why these files cannot be sent, or null. The API checks the same limits. */
export function problemWithFiles(files: readonly File[]): string | null {
  if (files.length > UPLOAD_LIMITS.maxFiles) {
    return `Please add at most ${UPLOAD_LIMITS.maxFiles} files.`;
  }
  if (files.reduce((sum, { size }) => sum + size, 0) > UPLOAD_LIMITS.maxTotalBytes) {
    return 'The files are larger than 4 MB together. Please remove one.';
  }
  return null;
}
