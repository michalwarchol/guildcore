import { randomUUID } from 'node:crypto';
import { uploadToDisk, type UploadStorageEngine } from '@nestjs/storage';

export const IMAGES_DISK = 'images';

export const IMAGE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const IMAGE_URL_TTL = '1h';

export type ImagePrefix = 'guild-icons' | 'user-avatars';

export function imageUpload(prefix: ImagePrefix): {
  storage: UploadStorageEngine;
  limits: { fileSize: number; files: number };
} {
  return {
    storage: uploadToDisk({
      disk: IMAGES_DISK,
      contentTypes: [...IMAGE_CONTENT_TYPES],
      key: (file) => `${prefix}/${randomUUID()}${file.extension}`,
    }),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  };
}

export function parseFormBoolean(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (value === true || value === 'true') {
    return true;
  }
  if (value === false || value === 'false') {
    return false;
  }
  return value;
}
