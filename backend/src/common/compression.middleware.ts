import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzip } from 'node:zlib';

/**
 * Zero-dependency gzip for API JSON/text responses.
 *
 * There was no HTTP compression at all: a folder listing repeats the
 * owner object (including a possible ~60KB avatar data URL) on every
 * row, so uncompressed payloads reach megabytes on ordinary listings.
 * Repeated JSON compresses extremely well; this is the cheapest large
 * win available without a new dependency.
 *
 * Safety rules:
 * - only when the client advertises `Accept-Encoding: gzip`;
 * - only compressible content types (JSON/text/xml/svg), never file
 *   downloads/streams (anything with Content-Disposition, Content-Range
 *   or Accept-Ranges is passed through untouched);
 * - never double-encodes (existing Content-Encoding wins);
 * - bodies under the threshold and HEAD/204/304 pass through;
 * - ETag is dropped on transformed bodies (it described the identity
 *   bytes); API responses are `Cache-Control: no-store` anyway.
 * If a front proxy already gzips, it will not re-encode a response that
 * already carries Content-Encoding: gzip.
 *
 * Compression runs on zlib's threadpool (async `gzip`, never `gzipSync`):
 * a multi-megabyte listing must not block the event loop — and every
 * other request on this instance — while it compresses. On any zlib
 * error the identity body is sent instead.
 */
const COMPRESSIBLE =
  /^(application\/(json|xml|javascript)|text\/|image\/svg\+xml)/i;
const MIN_BYTES = 1024;

export function compressionMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) {
  const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
  if (req.method === 'HEAD' || !/\bgzip\b/i.test(acceptEncoding)) {
    next();
    return;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);

  const shouldCompress = (): boolean => {
    if (res.statusCode === 204 || res.statusCode === 304) return false;
    if (res.getHeader('content-encoding')) return false;
    if (res.getHeader('content-disposition')) return false;
    if (res.getHeader('content-range') || res.getHeader('accept-ranges')) {
      return false;
    }
    const type = String(res.getHeader('content-type') ?? '');
    return COMPRESSIBLE.test(type);
  };

  // Buffering is decided at end() time from the final headers; writes
  // before that are held so small/non-compressible bodies can still be
  // flushed verbatim. JSON API responses are single-shot in practice.
  const MAX_BUFFERED = 16 * 1024 * 1024;
  const flushRawAndPassThrough = () => {
    res.write = originalWrite;
    res.end = originalEnd;
    for (const buffered of chunks) originalWrite(buffered);
    chunks.length = 0;
    total = 0;
  };

  res.write = ((chunk: unknown, ...rest: unknown[]) => {
    // Streamed bodies (file downloads set Content-Disposition /
    // Accept-Ranges and a non-JSON type before piping) must never be
    // buffered whole in memory: hand the socket back immediately.
    const type = String(res.getHeader('content-type') ?? '');
    if (
      res.getHeader('content-disposition') ||
      res.getHeader('content-range') ||
      res.getHeader('accept-ranges') ||
      (type && !COMPRESSIBLE.test(type)) ||
      total > MAX_BUFFERED
    ) {
      flushRawAndPassThrough();
      return (res.write as (...args: unknown[]) => boolean)(chunk, ...rest);
    }
    if (chunk != null) {
      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk as string, (rest[0] as BufferEncoding) ?? 'utf8');
      chunks.push(buffer);
      total += buffer.length;
    }
    const callback = rest.find((arg) => typeof arg === 'function') as
      | (() => void)
      | undefined;
    callback?.();
    return true;
  }) as typeof res.write;

  res.end = ((chunk?: unknown, ...rest: unknown[]) => {
    if (chunk != null && typeof chunk !== 'function') {
      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk as string, (rest[0] as BufferEncoding) ?? 'utf8');
      chunks.push(buffer);
      total += buffer.length;
    }
    const callback = [chunk, ...rest].find(
      (arg) => typeof arg === 'function',
    ) as (() => void) | undefined;
    res.write = originalWrite;
    res.end = originalEnd;

    const body = Buffer.concat(chunks, total);
    const responseGone = () =>
      Boolean((res as { destroyed?: boolean }).destroyed) || res.writableEnded;
    const sendRaw = () => {
      // Nest ends the response again when the browser aborts an in-flight
      // request. Setting Content-Length after that used to crash the process.
      if (responseGone()) {
        callback?.();
        return res;
      }
      try {
        if (!res.headersSent && body.length > 0 && !res.getHeader('content-length')) {
          res.setHeader('Content-Length', String(body.length));
        }
        return originalEnd(body.length > 0 ? body : undefined, callback);
      } catch {
        callback?.();
        return res;
      }
    };
    if (total < MIN_BYTES || !shouldCompress()) {
      return sendRaw();
    }
    gzip(body, (error, compressed) => {
      // Client went away while compressing: nothing left to send to.
      if (responseGone()) {
        callback?.();
        return;
      }
      if (error || !compressed || compressed.length >= body.length) {
        sendRaw();
        return;
      }
      try {
        if (!res.headersSent) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(compressed.length));
          const vary = String(res.getHeader('vary') ?? '');
          if (!/\baccept-encoding\b/i.test(vary)) {
            res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
          }
          res.removeHeader('ETag');
        }
        originalEnd(compressed, callback);
      } catch {
        callback?.();
      }
    });
    return res;
  }) as typeof res.end;

  next();
}
