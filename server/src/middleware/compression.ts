import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 512;

export function brotliCompressionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
  const supportsBr = acceptEncoding.includes('br');
  const supportsGzip = acceptEncoding.includes('gzip');

  if (!supportsBr && !supportsGzip) {
    next();
    return;
  }

  const origSend = res.send.bind(res);
  let handled = false;

  res.send = function compressedSend(body?: any): Response {
    if (handled || res.headersSent || req.method === 'HEAD') {
      return origSend(body);
    }

    // Only compress strings or Buffers (JSON payloads come through as strings or objects converted before/here)
    let buf: Buffer | null = null;
    if (Buffer.isBuffer(body)) {
      buf = body;
    } else if (typeof body === 'string') {
      buf = Buffer.from(body, 'utf8');
    } else if (body !== undefined && body !== null && typeof body === 'object') {
      if (!res.getHeader('Content-Type')) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      buf = Buffer.from(JSON.stringify(body), 'utf8');
    }

    if (!buf || buf.length < MIN_COMPRESS_BYTES || res.getHeader('Content-Encoding')) {
      return origSend(body);
    }

    const contentType = String(res.getHeader('Content-Type') || '').toLowerCase();
    const isCompressible =
      !contentType ||
      contentType.includes('json') ||
      contentType.includes('text/') ||
      contentType.includes('javascript') ||
      contentType.includes('svg+xml');
    if (!isCompressible) {
      return origSend(body);
    }

    handled = true;
    res.setHeader('Vary', 'Accept-Encoding');

    try {
      if (supportsBr) {
        const compressed = zlib.brotliCompressSync(buf, {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
          },
        });
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Length', compressed.length);
        return origSend(compressed);
      }
      const compressed = zlib.gzipSync(buf, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', compressed.length);
      return origSend(compressed);
    } catch {
      handled = false;
      return origSend(body);
    }
  };

  next();
}
