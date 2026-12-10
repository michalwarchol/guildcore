import {
  ATTACHMENT_EXTENSIONS,
  IMAGE_TYPES,
  MESSAGE_ATTACHMENT_LIMIT,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  MESSAGE_FILE_LIMIT,
  MESSAGE_IMAGE_LIMIT,
  MESSAGE_IMAGE_MAX_BYTES,
  type MessageFiles,
} from '../../api/messages';
import { formatBytes } from '../../format-bytes';
import { readFileType } from './detect-file-type';

export type ComposerFileKind = 'image' | 'attachment';

export type ComposerFile = {
  id: string;
  file: File;
  kind: ComposerFileKind;
};

export type InspectedFile = {
  file: File;
  problem: string | null;
};

const IMAGE_TYPE_LIST: readonly string[] = IMAGE_TYPES;
const ATTACHMENT_TYPES: readonly string[] = [
  'application/pdf',
  'application/zip',
  'text/plain',
  ...IMAGE_TYPES,
];
const TEXT_EXTENSIONS = ['.txt', '.csv', '.json', '.md', '.log'];

const RULES = {
  image: {
    limit: MESSAGE_IMAGE_LIMIT,
    maxBytes: MESSAGE_IMAGE_MAX_BYTES,
    noun: 'images',
  },
  attachment: {
    limit: MESSAGE_ATTACHMENT_LIMIT,
    maxBytes: MESSAGE_ATTACHMENT_MAX_BYTES,
    noun: 'attachments',
  },
} as const;

export function inspectComposerFiles(
  picked: File[],
  kind: ComposerFileKind,
): Promise<InspectedFile[]> {
  return Promise.all(
    picked.map(async (file) => ({
      file,
      problem: await typeProblem(file, kind),
    })),
  );
}

export function addComposerFiles(
  current: ComposerFile[],
  inspected: InspectedFile[],
  kind: ComposerFileKind,
): { files: ComposerFile[]; error: string | null } {
  const files = [...current];
  const problems: string[] = [];
  for (const { file, problem } of inspected) {
    const reason = problem ?? limitProblem(files, file, kind);
    if (reason) {
      problems.push(reason);
      continue;
    }
    files.push({ id: crypto.randomUUID(), file, kind });
  }
  return { files, error: summarize(problems) };
}

export function splitComposerFiles(files: ComposerFile[]): MessageFiles {
  return {
    images: files
      .filter((item) => item.kind === 'image')
      .map((item) => item.file),
    attachments: files
      .filter((item) => item.kind === 'attachment')
      .map((item) => item.file),
  };
}

async function typeProblem(
  file: File,
  kind: ComposerFileKind,
): Promise<string | null> {
  if (kind === 'image') {
    const detected = await readFileType(file);
    return detected && IMAGE_TYPE_LIST.includes(detected)
      ? null
      : `${file.name} isn't a supported image. Use JPEG, PNG, WebP or GIF.`;
  }
  const extension = extensionOf(file.name);
  const unsupported = `${file.name} isn't a supported file. Use PDF, ZIP, Office documents, UTF-8 text or images.`;
  if (!(ATTACHMENT_EXTENSIONS as readonly string[]).includes(extension)) {
    return unsupported;
  }
  const detected = await readFileType(file);
  if (detected && ATTACHMENT_TYPES.includes(detected)) {
    return null;
  }
  return TEXT_EXTENSIONS.includes(extension)
    ? `${file.name} isn't UTF-8 text. Save it as UTF-8 and try again.`
    : unsupported;
}

function limitProblem(
  files: ComposerFile[],
  file: File,
  kind: ComposerFileKind,
): string | null {
  const rule = RULES[kind];
  if (file.size > rule.maxBytes) {
    return `${file.name} is larger than ${formatBytes(rule.maxBytes)}.`;
  }
  if (files.filter((item) => item.kind === kind).length >= rule.limit) {
    return `A message can have up to ${rule.limit} ${rule.noun}.`;
  }
  if (files.length >= MESSAGE_FILE_LIMIT) {
    return `A message can have up to ${MESSAGE_FILE_LIMIT} files.`;
  }
  return null;
}

function summarize(problems: string[]): string | null {
  const [first] = problems;
  if (!first) {
    return null;
  }
  const others = problems.length - 1;
  return others > 0 ? `${first} (and ${others} more)` : first;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}
