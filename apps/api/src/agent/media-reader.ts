export interface MediaFile {
  readonly data: Buffer;
  readonly contentType: string;
  /** Used only for its extension, which tells the service the audio format. */
  readonly name: string;
}

/** Turns voice notes and images into text. Tests replace this with a scripted reader. */
export abstract class MediaReader {
  /** Returns an empty string if nobody speaks. */
  abstract transcribe(file: MediaFile): Promise<string>;
  abstract readImage(file: MediaFile): Promise<string>;
}
