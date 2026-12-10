import { describe, expect, it } from 'vitest';
import { sendMessageBody } from './messages';

describe('sendMessageBody', () => {
  it('sends JSON when there are no files', () => {
    const body = sendMessageBody({
      clientMessageId: 'client-1',
      text: 'Hello',
      images: [],
      attachments: [],
    });

    expect(JSON.parse(body as string)).toEqual({
      clientMessageId: 'client-1',
      parts: [{ type: 'text', text: 'Hello' }],
    });
  });

  it('sends multipart form data with files', () => {
    const first = new File(['a'], 'one.png', { type: 'image/png' });
    const second = new File(['b'], 'two.png', { type: 'image/png' });
    const plan = new File(['c'], 'plan.pdf', { type: 'application/pdf' });

    const body = sendMessageBody({
      clientMessageId: 'client-1',
      text: 'Look',
      images: [first, second],
      attachments: [plan],
    });

    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect(form.get('clientMessageId')).toBe('client-1');
    expect(JSON.parse(form.get('parts') as string)).toEqual([
      { type: 'text', text: 'Look' },
    ]);
    expect(form.getAll('images').map((file) => (file as File).name)).toEqual([
      'one.png',
      'two.png',
    ]);
    expect(
      form.getAll('attachments').map((file) => (file as File).name),
    ).toEqual(['plan.pdf']);
  });

  it('leaves parts out of a file-only message', () => {
    const body = sendMessageBody({
      clientMessageId: 'client-1',
      text: '',
      images: [new File(['a'], 'one.png', { type: 'image/png' })],
      attachments: [],
    }) as FormData;

    expect(body.has('parts')).toBe(false);
  });
});
