export const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',');
export const IMAGE_HINT = 'JPEG, PNG, WebP, or GIF up to 2 MB.';

export function imageFileError(file: File): string | undefined {
  if (!IMAGE_TYPES.includes(file.type)) {
    return 'Use a JPEG, PNG, WebP, or GIF image.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image must be 2 MB or smaller.';
  }
  return undefined;
}
