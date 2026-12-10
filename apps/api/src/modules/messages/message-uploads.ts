import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  uploadToDisk,
  type UploadFileInfo,
  type UploadStorageEngine,
} from '@nestjs/storage';
import { IMAGE_CONTENT_TYPES, IMAGES_DISK } from '../../storage/images';

const MIB = 1024 * 1024;

export const MESSAGE_IMAGES_FIELD = 'images';
export const MESSAGE_ATTACHMENTS_FIELD = 'attachments';

export const MAX_MESSAGE_IMAGES = 10;
export const MAX_MESSAGE_ATTACHMENTS = 5;
export const MAX_MESSAGE_FILES = 10;

export const MAX_MESSAGE_IMAGE_BYTES = 8 * MIB;
export const MAX_MESSAGE_ATTACHMENT_BYTES = 25 * MIB;

export const MAX_ATTACHMENT_FILENAME_LENGTH = 255;

export const MESSAGE_IMAGE_CONTENT_TYPES: readonly string[] = [
  ...IMAGE_CONTENT_TYPES,
];

export const ZIP_CONTENT_TYPE = 'application/zip';
export const TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8';

export const MESSAGE_ATTACHMENT_CONTENT_TYPES: readonly string[] = [
  'application/pdf',
  ZIP_CONTENT_TYPE,
  'text/plain',
  ...IMAGE_CONTENT_TYPES,
];

/** How much of an attachment the text check reads. */
const ATTACHMENT_SAMPLE_BYTES = 8 * 1024;

/**
 * Fallback detection for attachments the built-in signatures don't know: ZIP containers
 * (which also covers docx, xlsx and pptx) and UTF-8 text. It runs on a prefix of the file, so a
 * text file is judged by its first 8 KiB. Text is stored and served as `text/plain`, which a
 * browser never runs, whatever the client called it.
 */
export function detectAttachmentType(bytes: Uint8Array): string | undefined {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return ZIP_CONTENT_TYPE;
  }
  if (bytes.length > 0 && isUtf8Text(bytes)) {
    return TEXT_CONTENT_TYPE;
  }
  return undefined;
}

function isUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) {
    return false;
  }
  const sample = dropIncompleteTail(bytes);
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample);
    return true;
  } catch {
    return false;
  }
}

/** The sample may end inside a multibyte character: cut that last, partial character off. */
function dropIncompleteTail(bytes: Uint8Array): Uint8Array {
  const start = Math.max(0, bytes.length - 3);
  for (let i = bytes.length - 1; i >= start; i -= 1) {
    const byte = bytes[i];
    if ((byte & 0xc0) === 0x80) {
      continue; // continuation byte: keep looking for the lead byte
    }
    if (byte >= 0xc0) {
      const needed = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : 2;
      return bytes.length - i < needed ? bytes.subarray(0, i) : bytes;
    }
    return bytes;
  }
  return bytes;
}

/**
 * A display name from the client's file name: no path, no control or bidi-override
 * characters, at most 255 characters, and never empty. Used only for display and for the
 * download's `Content-Disposition`, never for keys.
 */
export function sanitizeFilename(
  originalname: string,
  extension: string,
): string {
  const base = originalname.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, '')
    .trim()
    .replace(/^\.+/, '');
  const name = cleaned.length > 0 ? cleaned : `file${extension}`;
  return Array.from(name).slice(0, MAX_ATTACHMENT_FILENAME_LENGTH).join('');
}

type UploadCallback = Parameters<UploadStorageEngine['_handleFile']>[2];

const UNSUPPORTED = {
  [MESSAGE_IMAGES_FIELD]:
    'is not a supported image. Use JPEG, PNG, WebP or GIF.',
  [MESSAGE_ATTACHMENTS_FIELD]:
    'is not a supported file. Use PDF, ZIP, Office documents, UTF-8 text or images.',
} as const;

function namingUnsupportedType(
  field: keyof typeof UNSUPPORTED,
  originalname: unknown,
  callback: UploadCallback,
): UploadCallback {
  return (error, info) => {
    const name = sanitizeFilename(
      typeof originalname === 'string' ? originalname : '',
      '',
    );
    if (error instanceof UnsupportedMediaTypeException) {
      callback(
        new UnsupportedMediaTypeException(`${name} ${UNSUPPORTED[field]}`),
      );
      return;
    }
    callback(error, info);
  };
}

function randomKey(prefix: string): (file: UploadFileInfo) => string {
  return (file) => `${prefix}/${randomUUID()}${file.extension}`;
}

/** The engine and multer limits for `FileFieldsInterceptor` on message creation. */
export function messageUpload(): {
  storage: UploadStorageEngine;
  limits: {
    fileSize: number;
    files: number;
    fields: number;
    fieldSize: number;
  };
} {
  const engines: Record<string, UploadStorageEngine> = {
    [MESSAGE_IMAGES_FIELD]: uploadToDisk({
      disk: IMAGES_DISK,
      contentTypes: [...MESSAGE_IMAGE_CONTENT_TYPES],
      key: randomKey('message-images'),
    }),
    [MESSAGE_ATTACHMENTS_FIELD]: uploadToDisk({
      disk: IMAGES_DISK,
      contentTypes: [...MESSAGE_ATTACHMENT_CONTENT_TYPES],
      detectContentType: detectAttachmentType,
      contentTypeSampleBytes: ATTACHMENT_SAMPLE_BYTES,
      key: randomKey('message-attachments'),
    }),
  };
  const engineFor = (file: { fieldname?: unknown }) =>
    typeof file.fieldname === 'string' && Object.hasOwn(engines, file.fieldname)
      ? engines[file.fieldname]
      : undefined;

  return {
    storage: {
      _handleFile(
        req,
        file: { fieldname?: unknown; originalname?: unknown },
        callback,
      ) {
        const engine = engineFor(file);
        if (!engine) {
          callback(new BadRequestException('Unexpected file field'));
          return;
        }
        engine._handleFile(
          req,
          file,
          namingUnsupportedType(
            file.fieldname as keyof typeof UNSUPPORTED,
            file.originalname,
            callback,
          ),
        );
      },
      _removeFile(req, file: { fieldname?: unknown }, callback) {
        const engine = engineFor(file);
        if (!engine) {
          callback(null);
          return;
        }
        engine._removeFile(req, file, callback);
      },
    },
    limits: {
      // The largest per-file limit; images are held to their smaller one after upload.
      fileSize: MAX_MESSAGE_ATTACHMENT_BYTES,
      files: MAX_MESSAGE_FILES,
      fields: 4,
      fieldSize: 16 * 1024,
    },
  };
}
