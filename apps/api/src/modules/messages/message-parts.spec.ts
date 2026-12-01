import { BadRequestException } from '@nestjs/common';
import { assertTextParts, readableParts } from './message-parts';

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

  it('hides parts on a tombstone and skips unknown parts when reading', () => {
    expect(readableParts(new Date(), [{ type: 'text', text: 'gone' }])).toEqual(
      [],
    );
    expect(
      readableParts(null, [
        { type: 'text', text: 'kept' },
        { type: 'image' },
        'nope',
      ]),
    ).toEqual([{ type: 'text', text: 'kept' }]);
  });
});
