import { BadRequestException } from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import {
  AttachmentPart,
  EventPart,
  FilePart,
  ImagePart,
  MessagePart,
  TextPart,
} from './message.entity';
import {
  MAX_MESSAGE_ATTACHMENTS,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  MAX_MESSAGE_FILES,
  MAX_MESSAGE_IMAGES,
  MAX_MESSAGE_IMAGE_BYTES,
  MESSAGE_ATTACHMENT_CONTENT_TYPES,
  MESSAGE_IMAGE_CONTENT_TYPES,
  sanitizeFilename,
} from './message-uploads';

export const MESSAGE_TEXT_MAX_LENGTH = 2000;

export interface MessageUploads {
  images: StoredUpload[];
  attachments: StoredUpload[];
}

export function assertTextParts(parts: unknown): TextPart[] {
  if (!Array.isArray(parts) || parts.length !== 1) {
    throw new BadRequestException('A message must contain one text part');
  }
  return [assertTextPart(parts[0])];
}

export function buildCreateParts(
  parts: unknown,
  uploads: MessageUploads,
): MessagePart[] {
  const text = optionalTextParts(parts);
  const { images, attachments } = uploads;
  if (images.length > MAX_MESSAGE_IMAGES) {
    throw new BadRequestException(
      `A message can carry at most ${MAX_MESSAGE_IMAGES} images`,
    );
  }
  if (attachments.length > MAX_MESSAGE_ATTACHMENTS) {
    throw new BadRequestException(
      `A message can carry at most ${MAX_MESSAGE_ATTACHMENTS} attachments`,
    );
  }
  if (images.length + attachments.length > MAX_MESSAGE_FILES) {
    throw new BadRequestException(
      `A message can carry at most ${MAX_MESSAGE_FILES} files`,
    );
  }
  const imageParts = images.map(toImagePart);
  const attachmentParts = attachments.map(toAttachmentPart);
  const all: MessagePart[] = [...text, ...imageParts, ...attachmentParts];
  if (all.length === 0) {
    throw new BadRequestException(
      'A message must contain text or at least one file',
    );
  }
  return all;
}

export function withText(existing: unknown, text: TextPart[]): MessagePart[] {
  return [...text, ...storedFileParts(existing)];
}

export function fileKeys(parts: unknown): string[] {
  return storedFileParts(parts).map((part) => part.key);
}

export function readableParts(
  deletedAt: Date | null,
  parts: unknown,
): MessagePart[] {
  if (deletedAt || !Array.isArray(parts)) {
    return [];
  }
  return parts.flatMap((part: unknown): MessagePart[] => {
    if (!isRecord(part)) {
      return [];
    }
    if (part.type === 'text' && typeof part.text === 'string') {
      return [{ type: 'text', text: part.text }];
    }
    const event = readEventPart(part);
    if (event) {
      return [event];
    }
    const file = readFilePart(part);
    return file ? [file] : [];
  });
}

export function hasEventPart(parts: unknown): boolean {
  return (
    Array.isArray(parts) &&
    parts.some((part: unknown) => isRecord(part) && part.type === 'event')
  );
}

function readEventPart(part: Record<string, unknown>): EventPart | null {
  if (
    part.type !== 'event' ||
    typeof part.eventId !== 'string' ||
    typeof part.name !== 'string' ||
    typeof part.description !== 'string' ||
    typeof part.startsAt !== 'string' ||
    typeof part.durationMinutes !== 'number' ||
    typeof part.maxSlots !== 'number'
  ) {
    return null;
  }
  return {
    type: 'event',
    eventId: part.eventId,
    name: part.name,
    description: part.description,
    startsAt: part.startsAt,
    durationMinutes: part.durationMinutes,
    maxSlots: part.maxSlots,
  };
}

function optionalTextParts(parts: unknown): TextPart[] {
  if (parts === undefined || parts === null) {
    return [];
  }
  if (!Array.isArray(parts) || parts.length > 1) {
    throw new BadRequestException('A message can contain one text part');
  }
  return parts.length === 0 ? [] : [assertTextPart(parts[0])];
}

function assertTextPart(part: unknown): TextPart {
  if (!isRecord(part) || part.type !== 'text') {
    throw new BadRequestException('Only text parts can be sent in parts');
  }
  if (typeof part.text !== 'string' || !isAcceptableText(part.text)) {
    throw new BadRequestException(
      'Text must be 1 to 2000 characters and include a non-whitespace character',
    );
  }
  return { type: 'text', text: part.text };
}

function toImagePart(file: StoredUpload): ImagePart {
  if (!hasAllowedType(file.contentType, MESSAGE_IMAGE_CONTENT_TYPES)) {
    throw new BadRequestException('Image type not allowed');
  }
  if (file.size > MAX_MESSAGE_IMAGE_BYTES) {
    throw new BadRequestException(
      `Images must be at most ${MAX_MESSAGE_IMAGE_BYTES / 1024 / 1024} MiB`,
    );
  }
  return {
    type: 'image',
    key: file.key,
    contentType: file.contentType,
    size: file.size,
  };
}

function toAttachmentPart(file: StoredUpload): AttachmentPart {
  if (!hasAllowedType(file.contentType, MESSAGE_ATTACHMENT_CONTENT_TYPES)) {
    throw new BadRequestException('Attachment type not allowed');
  }
  if (file.size > MAX_MESSAGE_ATTACHMENT_BYTES) {
    throw new BadRequestException(
      `Attachments must be at most ${MAX_MESSAGE_ATTACHMENT_BYTES / 1024 / 1024} MiB`,
    );
  }
  return {
    type: 'attachment',
    key: file.key,
    filename: sanitizeFilename(file.originalname, extensionOf(file.key)),
    contentType: file.contentType,
    size: file.size,
  };
}

function storedFileParts(parts: unknown): FilePart[] {
  if (!Array.isArray(parts)) {
    return [];
  }
  return parts.flatMap((part: unknown) => {
    const file = isRecord(part) ? readFilePart(part) : null;
    return file ? [file] : [];
  });
}

function readFilePart(part: Record<string, unknown>): FilePart | null {
  if (
    typeof part.key !== 'string' ||
    typeof part.contentType !== 'string' ||
    typeof part.size !== 'number'
  ) {
    return null;
  }
  if (part.type === 'image') {
    return {
      type: 'image',
      key: part.key,
      contentType: part.contentType,
      size: part.size,
    };
  }
  if (part.type === 'attachment' && typeof part.filename === 'string') {
    return {
      type: 'attachment',
      key: part.key,
      filename: part.filename,
      contentType: part.contentType,
      size: part.size,
    };
  }
  return null;
}

function hasAllowedType(type: string, allowed: readonly string[]): boolean {
  const essence = type.split(';', 1)[0].trim().toLowerCase();
  return allowed.includes(essence);
}

function extensionOf(key: string): string {
  const name = key.slice(key.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

function isAcceptableText(text: string): boolean {
  return (
    text.length >= 1 &&
    text.length <= MESSAGE_TEXT_MAX_LENGTH &&
    /\S/.test(text)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
