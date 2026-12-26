import { createServer, request } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { compressionMiddleware } from './compression.middleware';

function fakeRes() {
  const headers = new Map<string, string>();
  const res: any = {
    statusCode: 200,
    body: undefined as Buffer | undefined,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    removeHeader(name: string) {
      headers.delete(name.toLowerCase());
    },
    write(chunk: Buffer) {
      res.body = Buffer.concat([res.body ?? Buffer.alloc(0), chunk]);
      return true;
    },
    end(chunk?: Buffer, callback?: () => void) {
      if (chunk) res.write(chunk);
      callback?.();
    },
  };
  return res;
}

async function run(req: any, res: any, body: string) {
  compressionMiddleware(req, res, () => undefined);
  // gzip is async (threadpool): completion is signalled via the end
  // callback, exactly as Node's ServerResponse contract provides.
  await new Promise<void>((resolve) => res.end(Buffer.from(body), resolve));
}

describe('compressionMiddleware', () => {
  const bigJson = JSON.stringify({
    files: Array.from({ length: 200 }, (_, i) => ({
      id: `file-${i}`,
      owner: { id: 'u1', name: 'Owner', avatarUrl: 'data:image/png;base64,' + 'A'.repeat(500) },
    })),
  });

  it('gzips large JSON when the client accepts gzip', async () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    await run({ method: 'GET', headers: { 'accept-encoding': 'gzip, deflate' } }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBe('gzip');
    expect(gunzipSync(res.body).toString()).toBe(bigJson);
    expect(res.body.length).toBeLessThan(bigJson.length / 5);
    expect(res.getHeader('vary')).toContain('Accept-Encoding');
  });

  it('passes through without Accept-Encoding: gzip', async () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    await run({ method: 'GET', headers: {} }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe(bigJson);
  });

  it('never compresses downloads (Content-Disposition)', async () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="x.json"');
    await run({ method: 'GET', headers: { 'accept-encoding': 'gzip' } }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe(bigJson);
  });

  it('leaves small bodies alone', async () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    await run({ method: 'GET', headers: { 'accept-encoding': 'gzip' } }, res, '{"ok":true}');
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe('{"ok":true}');
  });

  it('does not throw when the client abort ends a response whose headers were already sent', async () => {
    const payload = JSON.stringify({ ok: true, pad: 'x'.repeat(2000) });
    const server = createServer((req, res) => {
      compressionMiddleware(req, res, () => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.write(payload);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        expect(() => res.end()).not.toThrow();
      });
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/', headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      });
      req.on('error', reject);
      req.end();
    });
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections?.();
    });
    expect(status).toBe(200);
  });
});
