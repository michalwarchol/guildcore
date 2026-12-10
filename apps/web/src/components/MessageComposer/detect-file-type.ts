export const SAMPLE_BYTES = 8 * 1024;

const SIGNATURES: Array<{ type: string; bytes: number[]; offset?: number }> = [
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  {
    type: 'image/png',
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { type: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  { type: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { type: 'application/zip', bytes: [0x50, 0x4b, 0x03, 0x04] },
];

export function detectFileType(bytes: Uint8Array): string | undefined {
  for (const signature of SIGNATURES) {
    if (startsWith(bytes, signature.bytes)) {
      return signature.type;
    }
  }
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  if (bytes.length > 0 && isUtf8Text(bytes)) {
    return 'text/plain';
  }
  return undefined;
}

export async function readFileType(file: File): Promise<string | undefined> {
  const sample = await file.slice(0, SAMPLE_BYTES).arrayBuffer();
  return detectFileType(new Uint8Array(sample));
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  return (
    bytes.length >= offset + signature.length &&
    signature.every((byte, index) => bytes[offset + index] === byte)
  );
}

function isUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) {
    return false;
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(dropIncompleteTail(bytes));
    return true;
  } catch {
    return false;
  }
}

// The sample can end inside a multibyte character; that cut must not count as invalid UTF-8.
function dropIncompleteTail(bytes: Uint8Array): Uint8Array {
  const start = Math.max(0, bytes.length - 3);
  for (let i = bytes.length - 1; i >= start; i -= 1) {
    const byte = bytes[i];
    if ((byte & 0xc0) === 0x80) {
      continue;
    }
    if (byte >= 0xc0) {
      const needed = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : 2;
      return bytes.length - i < needed ? bytes.subarray(0, i) : bytes;
    }
    return bytes;
  }
  return bytes;
}
