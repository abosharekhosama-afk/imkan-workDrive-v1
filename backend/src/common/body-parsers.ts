import express from 'express';

/**
 * JSON/urlencoded body parsers with a route-scoped raise for Office.
 *
 * The global 2mb JSON cap is right for ordinary API calls, but an Office
 * save (PATCH /office/files/:id, operations, import) carries the whole
 * document content — embedded images arrive as data URLs — so legitimate
 * documents were rejected with 413 while small ones saved fine. Raising
 * the global cap would widen the unauthenticated body-size surface for
 * every route; instead /office gets its own parser (default 10mb,
 * OFFICE_JSON_BODY_LIMIT) mounted first. body-parser marks the request
 * as already-parsed, so the global parser then skips it; non-Office
 * routes never see the larger limit. File uploads keep using their
 * dedicated multipart routes.
 *
 * Auth/tenant checks are unchanged: parsing happens before Nest guards
 * either way, and the rate limiter runs ahead of these parsers.
 */
export const DEFAULT_JSON_BODY_LIMIT = '2mb';
export const DEFAULT_OFFICE_JSON_BODY_LIMIT = '10mb';

type UseFn = (...args: unknown[]) => unknown;

export function registerBodyParsers(
  http: { use: UseFn },
  env: NodeJS.ProcessEnv = process.env,
): void {
  const jsonLimit = env.JSON_BODY_LIMIT || DEFAULT_JSON_BODY_LIMIT;
  const officeJsonLimit =
    env.OFFICE_JSON_BODY_LIMIT || DEFAULT_OFFICE_JSON_BODY_LIMIT;

  http.use('/office', express.json({ limit: officeJsonLimit }));
  // Payment webhooks need the exact raw bytes for HMAC verification.
  http.use(
    '/billing/webhooks',
    express.json({
      limit: jsonLimit,
      verify: (req: any, _res: any, buf: Buffer) => {
        req.rawBody = Buffer.from(buf);
      },
    }),
  );
  http.use(express.json({ limit: jsonLimit }));
  http.use(express.urlencoded({ limit: jsonLimit, extended: true }));
}
