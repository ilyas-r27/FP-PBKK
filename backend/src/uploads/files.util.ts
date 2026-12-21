import { NotFoundException, StreamableFile } from '@nestjs/common';
import { createReadStream } from 'fs';
import { stat, unlink } from 'fs/promises';
import { basename, extname, join, resolve } from 'path';
import {
  folderPath,
  IMAGE_TYPES,
  PDF_TYPES,
  UploadFolder,
} from './upload.options';

const CONTENT_TYPES = { ...IMAGE_TYPES, ...PDF_TYPES };

/** Deletes files, ignoring the ones that are already gone. */
export async function removeFiles(paths: (string | null | undefined)[]) {
  await Promise.all(
    paths
      .filter(Boolean)
      .map((p) => unlink(p as string).catch(() => undefined)),
  );
}

export function storedPath(folder: UploadFolder, fileName: string) {
  return join(folderPath(folder), fileName);
}

/**
 * Streams a stored file. Only a plain file name inside the folder is
 * accepted ("../x" -> 404), and the Content-Type comes from our own table.
 */
export async function streamFile(
  folder: UploadFolder,
  fileName: string,
  disposition: 'inline' | 'attachment' = 'inline',
): Promise<StreamableFile> {
  const root = resolve(folderPath(folder));
  const full = resolve(root, fileName);
  const type = CONTENT_TYPES[extname(fileName).toLowerCase()];
  if (basename(fileName) !== fileName || !full.startsWith(root) || !type) {
    throw new NotFoundException('File not found');
  }
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw new NotFoundException('File not found');

  return new StreamableFile(createReadStream(full), {
    type,
    length: info.size,
    disposition: `${disposition}; filename="${fileName}"`,
  });
}
