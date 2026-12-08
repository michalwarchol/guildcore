import {
  detectAttachmentType,
  sanitizeFilename,
  TEXT_CONTENT_TYPE,
  ZIP_CONTENT_TYPE,
} from './message-uploads';

describe('message uploads', () => {
  describe('detectAttachmentType', () => {
    it('recognizes ZIP containers, which covers Office documents', () => {
      expect(
        detectAttachmentType(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])),
      ).toBe(ZIP_CONTENT_TYPE);
    });

    it('recognizes UTF-8 text, including CSV and JSON', () => {
      expect(detectAttachmentType(Buffer.from('name,score\nada,9\n'))).toBe(
        TEXT_CONTENT_TYPE,
      );
      expect(detectAttachmentType(Buffer.from('{"zażółć": "gęślą"}'))).toBe(
        TEXT_CONTENT_TYPE,
      );
    });

    it('accepts a sample that ends inside a multibyte character', () => {
      const emoji = Buffer.from('ok 🎮');
      expect(detectAttachmentType(emoji.subarray(0, emoji.length - 2))).toBe(
        TEXT_CONTENT_TYPE,
      );
    });

    it('refuses binary data, NUL bytes, invalid UTF-8 and empty files', () => {
      expect(detectAttachmentType(Buffer.from('MZ\x90\x00\x03'))).toBe(
        undefined,
      );
      expect(detectAttachmentType(Buffer.from('text\x00more'))).toBe(undefined);
      expect(detectAttachmentType(Buffer.from([0x61, 0xff, 0xfe, 0x61]))).toBe(
        undefined,
      );
      expect(detectAttachmentType(Buffer.alloc(0))).toBe(undefined);
    });
  });

  describe('sanitizeFilename', () => {
    it('strips paths, control and bidi characters, and leading dots', () => {
      expect(sanitizeFilename('C:\\Users\\me\\report.pdf', '.pdf')).toBe(
        'report.pdf',
      );
      expect(sanitizeFilename('../../etc/passwd', '.txt')).toBe('passwd');
      expect(sanitizeFilename('invoice\u202Efdp.exe', '.pdf')).toBe(
        'invoicefdp.exe',
      );
      expect(sanitizeFilename('a\r\nb\u0000.txt', '.txt')).toBe('ab.txt');
      expect(sanitizeFilename('.htaccess', '.txt')).toBe('htaccess');
    });

    it('falls back to a generic name and caps the length', () => {
      expect(sanitizeFilename('', '.zip')).toBe('file.zip');
      expect(sanitizeFilename('dir/', '.pdf')).toBe('file.pdf');
      expect(sanitizeFilename(`${'a'.repeat(300)}.txt`, '.txt')).toHaveLength(
        255,
      );
    });
  });
});
