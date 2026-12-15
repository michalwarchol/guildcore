import {
  MAX_MENTIONS_PER_MESSAGE,
  parseMentionIds,
  textOfParts,
} from './mention-tokens';

const ADA = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

function uuid(index: number): string {
  return `00000000-0000-4000-8000-${index.toString().padStart(12, '0')}`;
}

describe('parseMentionIds', () => {
  it('finds mention tokens in order of first appearance', () => {
    expect(parseMentionIds(`hi <@${BOB}> and <@${ADA}>`)).toEqual([BOB, ADA]);
  });

  it('drops repeats, also across letter case', () => {
    expect(
      parseMentionIds(`<@${ADA}> <@${ADA.toUpperCase()}> <@${ADA}>`),
    ).toEqual([ADA]);
  });

  it('ignores malformed tokens', () => {
    expect(
      parseMentionIds(`<@not-a-uuid> <@${ADA}  @${BOB} <${ADA}> <@ ${BOB}>`),
    ).toEqual([]);
  });

  it('stops at the cap', () => {
    const text = Array.from({ length: 30 }, (_, i) => `<@${uuid(i)}>`).join(
      ' ',
    );
    const ids = parseMentionIds(text);
    expect(ids).toHaveLength(MAX_MENTIONS_PER_MESSAGE);
    expect(ids[0]).toBe(uuid(0));
  });

  it('returns nothing for plain text', () => {
    expect(parseMentionIds('no mentions @here')).toEqual([]);
  });
});

describe('textOfParts', () => {
  it('joins text parts and skips the rest', () => {
    expect(
      textOfParts([
        { type: 'text', text: 'a' },
        { type: 'image', key: 'k' },
        { type: 'text', text: 'b' },
      ]),
    ).toBe('a\nb');
  });

  it('is empty for anything that is not a part list', () => {
    expect(textOfParts(null)).toBe('');
    expect(textOfParts('text')).toBe('');
  });
});
