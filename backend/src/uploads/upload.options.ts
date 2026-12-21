import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname, join } from 'path';

export const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

/** Where each kind of file is stored, below UPLOAD_DIR. */
export type UploadFolder = 'rooms' | 'equipment' | 'letters';

export const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
export const PDF_TYPES: Record<string, string> = { '.pdf': 'application/pdf' };

export function uploadRoot() {
  return process.env.UPLOAD_DIR ?? './uploads';
}

export function folderPath(folder: UploadFolder) {
  return join(uploadRoot(), folder);
}

/**
 * Multer options: disk storage with a generated name (the client's file
 * name is never used), a type filter and a size limit (413 when exceeded).
 */
export function uploadOptions(
  folder: UploadFolder,
  types: Record<string, string>,
  maxFiles = 1,
): MulterOptions {
  const allowed = Object.keys(types).join(', ');
  return {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        const dir = folderPath(folder);
        mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (_req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        cb(null, `${Date.now()}-${randomUUID()}${ext}`);
      },
    }),
    fileFilter: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase();
      if (types[ext] && types[ext] === normalizeMime(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new BadRequestException(`Only ${allowed} files are allowed`), false);
      }
    },
    limits: { fileSize: MAX_FILE_SIZE, files: maxFiles },
  };
}

function normalizeMime(mime: string) {
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

export const imageUpload = (folder: UploadFolder, maxFiles = 1) =>
  uploadOptions(folder, IMAGE_TYPES, maxFiles);
export const pdfUpload = () => uploadOptions('letters', PDF_TYPES);
