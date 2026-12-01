import { BadRequestException } from '@nestjs/common';
import { TextPart } from './message.entity';

export const MESSAGE_TEXT_MAX_LENGTH = 2000;

export function assertTextParts(parts: unknown): TextPart[] {
  if (!Array.isArray(parts) || parts.length !== 1) {
    throw new BadRequestException('A message must contain one text part');
  }
  const part: unknown = parts[0];
  if (!isRecord(part) || part.type !== 'text') {
    throw new BadRequestException('Only text parts are supported');
  }
  if (typeof part.text !== 'string' || !isAcceptableText(part.text)) {
    throw new BadRequestException(
      'Text must be 1 to 2000 characters and include a non-whitespace character',
    );
  }
  return [{ type: 'text', text: part.text }];
}

export function readableParts(
  deletedAt: Date | null,
  parts: unknown,
): TextPart[] {
  if (deletedAt) {
    return [];
  }
  if (!Array.isArray(parts)) {
    return [];
  }
  return parts.flatMap((part: unknown) => {
    if (
      isRecord(part) &&
      part.type === 'text' &&
      typeof part.text === 'string'
    ) {
      return [{ type: 'text' as const, text: part.text }];
    }
    return [];
  });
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
