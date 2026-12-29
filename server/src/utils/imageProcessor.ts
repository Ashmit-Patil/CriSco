import sharp from 'sharp';
import { logger } from './logger.js';

const DATA_URI_RE = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/;

/**
 * Converts uploaded data-URI or base64 images to optimized WebP (max 512x512).
 * Leaves remote HTTPS URLs and empty strings untouched.
 */
export async function convertImageInputToWebP(
  input?: string,
  maxDimension = 512
): Promise<string> {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  let rawBase64 = trimmed;
  const match = DATA_URI_RE.exec(trimmed);
  if (match) {
    rawBase64 = match[2];
  } else if (trimmed.startsWith('data:')) {
    return trimmed;
  }

  try {
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length < 16) return trimmed;

    const webpBuffer = await sharp(buffer)
      .rotate()
      .resize(maxDimension, maxDimension, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();

    return `data:image/webp;base64,${webpBuffer.toString('base64')}`;
  } catch (err) {
    logger.warn('WebP conversion skipped (preserving input)', {
      error: err instanceof Error ? err.message : String(err),
    });
    return trimmed;
  }
}
