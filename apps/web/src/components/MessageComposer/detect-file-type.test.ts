import { describe, expect, it } from 'vitest';
import { detectFileType, readFileType } from './detect-file-type';

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe('detectFileType', () => {
  it('recognizes file signatures', () => {
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(
      detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe('image/png');
    expect(detectFileType(text('GIF89a'))).toBe('image/gif');
    expect(detectFileType(text('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe(
      'image/webp',
    );
    expect(detectFileType(text('%PDF-1.7'))).toBe('application/pdf');
    expect(detectFileType(bytes(0x50, 0x4b, 0x03, 0x04, 0x14))).toBe(
      'application/zip',
    );
  });

  it('recognizes UTF-8 text, even when the sample cuts a character', () => {
    expect(detectFileType(text('name,score\nada,9\n'))).toBe('text/plain');
    const emoji = text('ok 🎮');
    expect(detectFileType(emoji.subarray(0, emoji.length - 2))).toBe(
      'text/plain',
    );
  });

  it('refuses Windows-1252 text, binary data, and empty files', () => {
    expect(detectFileType(bytes(0x5a, 0x6f, 0xe9, 0x2c, 0x39))).toBeUndefined();
    expect(detectFileType(bytes(0x4d, 0x5a, 0x90, 0x00, 0x03))).toBeUndefined();
    expect(detectFileType(bytes())).toBeUndefined();
  });
});

describe('readFileType', () => {
  it('reads the start of a file', async () => {
    const file = new File(['%PDF-1.4\n', 'x'.repeat(20_000)], 'plan.pdf');
    await expect(readFileType(file)).resolves.toBe('application/pdf');
  });
});
