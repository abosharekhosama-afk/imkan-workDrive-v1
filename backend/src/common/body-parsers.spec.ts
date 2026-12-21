import express from 'express';
import request from 'supertest';
import { registerBodyParsers } from './body-parsers';

describe('registerBodyParsers', () => {
  function makeApp() {
    const app = express();
    registerBodyParsers(app as never, {} as NodeJS.ProcessEnv);
    const echo = (req: express.Request, res: express.Response) => {
      res.json({ bytes: String(req.body?.content ?? '').length });
    };
    app.patch('/office/files/:id', echo);
    app.post('/files', echo);
    // body-parser limit errors surface as 413 via this handler
    app.use(
      (
        err: { status?: number; type?: string },
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(err.status ?? 500).json({ type: err.type ?? 'error' });
      },
    );
    return app;
  }

  // ~3mb of JSON: over the global 2mb cap, under the Office 10mb cap.
  const bigContent = 'x'.repeat(3 * 1024 * 1024);

  it('accepts a >2mb Office save payload', async () => {
    const res = await request(makeApp())
      .patch('/office/files/file-1')
      .send({ content: bigContent });
    expect(res.status).toBe(200);
    expect(res.body.bytes).toBe(bigContent.length);
  });

  it('still rejects >2mb JSON on non-Office routes', async () => {
    const res = await request(makeApp())
      .post('/files')
      .send({ content: bigContent });
    expect(res.status).toBe(413);
  });

  it('accepts ordinary small payloads everywhere', async () => {
    const app = makeApp();
    await expect(
      request(app)
        .post('/files')
        .send({ content: 'hi' })
        .then((r) => r.status),
    ).resolves.toBe(200);
    await expect(
      request(app)
        .patch('/office/files/file-1')
        .send({ content: 'hi' })
        .then((r) => r.status),
    ).resolves.toBe(200);
  });
});
