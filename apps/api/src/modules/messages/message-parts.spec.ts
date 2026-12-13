import { BadRequestException } from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import {
  assertTextParts,
  buildCreateParts,
  fileKeys,
  hasEventPart,
  readableParts,
  withText,
} from './message-parts';

function upload(overrides: Partial<StoredUpload> = {}): StoredUpload {
  return {
    fieldname: 'images',
    originalname: 'cat.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: 100,
    key: 'message-images/a.png',
    contentType: 'image/png',
    ...overrides,
  };
}

const NO_FILES = { images: [], attachments: [] };

describe('message parts', () => {
  it('accepts a single text part and ignores extra fields', () => {
    expect(
      assertTextParts([{ type: 'text', text: ' hello ', extra: true }]),
    ).toEqual([{ type: 'text', text: ' hello ' }]);
  });

  it('accepts text at the length limit', () => {
    const text = `a${' '.repeat(1999)}`;
    expect(assertTextParts([{ type: 'text', text }])).toEqual([
      { type: 'text', text },
    ]);
  });

  it('rejects an empty, blank, overlong, or non-text body', () => {
    expect(() => assertTextParts([])).toThrow(BadRequestException);
    expect(() => assertTextParts([{ type: 'text', text: '' }])).toThrow(
      BadRequestException,
    );
    expect(() => assertTextParts([{ type: 'text', text: '   ' }])).toThrow(
      BadRequestException,
    );
    expect(() =>
      assertTextParts([{ type: 'text', text: 'a'.repeat(2001) }]),
    ).toThrow(BadRequestException);
    expect(() => assertTextParts([{ type: 'image', text: 'nope' }])).toThrow(
      BadRequestException,
    );
    expect(() =>
      assertTextParts([
        { type: 'text', text: 'one' },
        { type: 'text', text: 'two' },
      ]),
    ).toThrow(BadRequestException);
  });

  it('hides parts on a tombstone and skips unknown or malformed parts', () => {
    expect(readableParts(new Date(), [{ type: 'text', text: 'gone' }])).toEqual(
      [],
    );
    expect(
      readableParts(null, [
        { type: 'text', text: 'kept' },
        { type: 'image' },
        { type: 'attachment', key: 'k', contentType: 'x', size: 1 },
        { type: 'link', url: 'x' },
        'nope',
      ]),
    ).toEqual([{ type: 'text', text: 'kept' }]);
  });

  it('reads well-formed image and attachment parts', () => {
    const image = {
      type: 'image',
      key: 'message-images/a.png',
      contentType: 'image/png',
      size: 1,
    };
    const attachment = {
      type: 'attachment',
      key: 'message-attachments/b.pdf',
      filename: 'b.pdf',
      contentType: 'application/pdf',
      size: 2,
    };
    expect(readableParts(null, [image, { ...attachment, extra: 1 }])).toEqual([
      image,
      attachment,
    ]);
  });

  describe('buildCreateParts', () => {
    it('keeps the text-only behaviour', () => {
      expect(
        buildCreateParts([{ type: 'text', text: 'hi' }], NO_FILES),
      ).toEqual([{ type: 'text', text: 'hi' }]);
    });

    it('orders text, images, then attachments and never trusts the client name', () => {
      const parts = buildCreateParts([{ type: 'text', text: 'look' }], {
        images: [upload()],
        attachments: [
          upload({
            fieldname: 'attachments',
            originalname: '../../etc/\u202Eevil\u0000.pdf',
            key: 'message-attachments/b.pdf',
            contentType: 'application/pdf',
            size: 300,
          }),
        ],
      });
      expect(parts).toEqual([
        { type: 'text', text: 'look' },
        {
          type: 'image',
          key: 'message-images/a.png',
          contentType: 'image/png',
          size: 100,
        },
        {
          type: 'attachment',
          key: 'message-attachments/b.pdf',
          filename: 'evil.pdf',
          contentType: 'application/pdf',
          size: 300,
        },
      ]);
    });

    it('accepts a file-only message with or without an empty parts array', () => {
      const files = { images: [upload()], attachments: [] };
      expect(buildCreateParts(undefined, files)).toHaveLength(1);
      expect(buildCreateParts([], files)).toHaveLength(1);
    });

    it('rejects an empty message', () => {
      expect(() => buildCreateParts(undefined, NO_FILES)).toThrow(
        BadRequestException,
      );
      expect(() => buildCreateParts([], NO_FILES)).toThrow(BadRequestException);
    });

    it('rejects bad text, extra parts, or non-text parts in the body', () => {
      const files = { images: [upload()], attachments: [] };
      expect(() =>
        buildCreateParts([{ type: 'text', text: '  ' }], files),
      ).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts(
          [
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b' },
          ],
          files,
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts([{ type: 'image', key: 'forged' }], NO_FILES),
      ).toThrow(BadRequestException);
      expect(() => buildCreateParts('nope', files)).toThrow(
        BadRequestException,
      );
    });

    it('enforces the count limits', () => {
      const images = Array.from({ length: 11 }, () => upload());
      expect(() =>
        buildCreateParts(undefined, { images, attachments: [] }),
      ).toThrow(BadRequestException);
      const attachments = Array.from({ length: 6 }, () =>
        upload({ contentType: 'application/pdf' }),
      );
      expect(() =>
        buildCreateParts(undefined, { images: [], attachments }),
      ).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts(undefined, {
          images: images.slice(0, 6),
          attachments: attachments.slice(0, 5),
        }),
      ).toThrow(BadRequestException);
      expect(
        buildCreateParts(undefined, {
          images: images.slice(0, 5),
          attachments: attachments.slice(0, 5),
        }),
      ).toHaveLength(10);
    });

    it('holds images to their size limit and both kinds to their types', () => {
      expect(() =>
        buildCreateParts(undefined, {
          images: [upload({ size: 8 * 1024 * 1024 + 1 })],
          attachments: [],
        }),
      ).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts(undefined, {
          images: [upload({ contentType: 'application/pdf' })],
          attachments: [],
        }),
      ).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts(undefined, {
          images: [],
          attachments: [upload({ contentType: 'application/octet-stream' })],
        }),
      ).toThrow(BadRequestException);
      expect(
        buildCreateParts(undefined, {
          images: [],
          attachments: [
            upload({
              contentType: 'text/plain; charset=utf-8',
              size: 20 * 1024 * 1024,
            }),
          ],
        }),
      ).toHaveLength(1);
    });
  });

  it('replaces the text and keeps the files on edit', () => {
    const image = {
      type: 'image',
      key: 'message-images/a.png',
      contentType: 'image/png',
      size: 1,
    };
    expect(
      withText(
        [{ type: 'text', text: 'old' }, image],
        [{ type: 'text', text: 'new' }],
      ),
    ).toEqual([{ type: 'text', text: 'new' }, image]);
  });

  it('collects file keys for purging', () => {
    expect(
      fileKeys([
        { type: 'text', text: 'x' },
        { type: 'image', key: 'i', contentType: 'image/png', size: 1 },
        {
          type: 'attachment',
          key: 'a',
          filename: 'a.pdf',
          contentType: 'application/pdf',
          size: 1,
        },
      ]),
    ).toEqual(['i', 'a']);
    expect(fileKeys(null)).toEqual([]);
  });
  describe('event parts', () => {
    const event = {
      type: 'event',
      eventId: 'event-1',
      name: 'Raid night',
      description: 'Bring potions',
      startsAt: '2027-01-01T20:00:00.000Z',
      durationMinutes: 120,
      maxSlots: 5,
    };

    it('reads a well-formed event part and drops a malformed one', () => {
      expect(
        readableParts(null, [event, { type: 'event', eventId: 'event-2' }]),
      ).toEqual([event]);
      expect(readableParts(new Date(), [event])).toEqual([]);
    });

    it('recognises messages that announce an event', () => {
      expect(hasEventPart([event])).toBe(true);
      expect(hasEventPart([{ type: 'text', text: 'hi' }])).toBe(false);
      expect(hasEventPart(null)).toBe(false);
    });

    it('never lets a client send an event part', () => {
      expect(() => assertTextParts([event])).toThrow(BadRequestException);
      expect(() =>
        buildCreateParts([event], { images: [], attachments: [] }),
      ).toThrow(BadRequestException);
    });

    it('has no files to purge', () => {
      expect(fileKeys([event])).toEqual([]);
    });
  });
});
