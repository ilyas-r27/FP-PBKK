import { BadRequestException } from '@nestjs/common';
import { open } from 'fs/promises';
import { extname } from 'path';

/**
 * The extension and the MIME type both come from the client and can lie.
 * The first bytes of the file ("magic numbers") show what it really is.
 */
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  '.png': (b) =>
    b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  '.jpg': (b) => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')),
  '.jpeg': (b) => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')),
  '.webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
};

export async function assertFileSignature(path: string) {
  const check = SIGNATURES[extname(path).toLowerCase()];
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(12);
    await handle.read(buffer, 0, 12, 0);
    if (!check || !check(buffer)) {
      throw new BadRequestException('The file content does not match its type');
    }
  } finally {
    await handle.close();
  }
}
