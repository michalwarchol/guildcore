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

export type ComposerFileKind = 'image' | 'attachment';

export type ComposerFile = {
  id: string;
  file: File;
  kind: ComposerFileKind;
};

const RULES = {
  image: {
    limit: MESSAGE_IMAGE_LIMIT,
    maxBytes: MESSAGE_IMAGE_MAX_BYTES,
    noun: 'images',
    accepts: (file: File) =>
      (IMAGE_TYPES as readonly string[]).includes(file.type),
  },
  attachment: {
    limit: MESSAGE_ATTACHMENT_LIMIT,
    maxBytes: MESSAGE_ATTACHMENT_MAX_BYTES,
    noun: 'attachments',
    accepts: (file: File) =>
      (ATTACHMENT_EXTENSIONS as readonly string[]).includes(
        extensionOf(file.name),
      ),
  },
} as const;

export function addComposerFiles(
  current: ComposerFile[],
  picked: File[],
  kind: ComposerFileKind,
): { files: ComposerFile[]; error: string | null } {
  const files = [...current];
  let error: string | null = null;
  for (const file of picked) {
    const problem = rejectReason(files, file, kind);
    if (problem) {
      error ??= problem;
      continue;
    }
    files.push({ id: crypto.randomUUID(), file, kind });
  }
  return { files, error };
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

function rejectReason(
  files: ComposerFile[],
  file: File,
  kind: ComposerFileKind,
): string | null {
  const rule = RULES[kind];
  if (!rule.accepts(file)) {
    return `${file.name} is not a supported ${kind === 'image' ? 'image' : 'file'} type.`;
  }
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

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}
