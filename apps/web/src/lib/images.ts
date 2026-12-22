import { UPLOAD_LIMITS } from '@one-inbox/shared';

const LONGEST_SIDE = 2_000;

/**
 * Phone photos are larger than the upload limit. Makes them smaller in the browser; text on a
 * receipt stays readable at this size. Small images and other files are returned unchanged.
 */
export async function shrinkImage(file: File): Promise<File> {
  const small = file.size <= UPLOAD_LIMITS.maxImageBytes / UPLOAD_LIMITS.maxFiles;
  if (!file.type.startsWith('image/') || small) return file;

  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    // A format this browser cannot open. The API decides and explains.
    return file;
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  );
  if (blob === null || blob.size >= file.size) return file;
  return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
}
