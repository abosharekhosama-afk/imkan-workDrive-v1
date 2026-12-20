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
    end(chunk?: Buffer) {
      if (chunk) res.write(chunk);
    },
  };
  return res;
}

function run(req: any, res: any, body: string) {
  compressionMiddleware(req, res, () => undefined);
  res.end(Buffer.from(body));
}

describe('compressionMiddleware', () => {
  const bigJson = JSON.stringify({
    files: Array.from({ length: 200 }, (_, i) => ({
      id: `file-${i}`,
      owner: { id: 'u1', name: 'Owner', avatarUrl: 'data:image/png;base64,' + 'A'.repeat(500) },
    })),
  });

  it('gzips large JSON when the client accepts gzip', () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    run({ method: 'GET', headers: { 'accept-encoding': 'gzip, deflate' } }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBe('gzip');
    expect(gunzipSync(res.body).toString()).toBe(bigJson);
    expect(res.body.length).toBeLessThan(bigJson.length / 5);
    expect(res.getHeader('vary')).toContain('Accept-Encoding');
  });

  it('passes through without Accept-Encoding: gzip', () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    run({ method: 'GET', headers: {} }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe(bigJson);
  });

  it('never compresses downloads (Content-Disposition)', () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="x.json"');
    run({ method: 'GET', headers: { 'accept-encoding': 'gzip' } }, res, bigJson);
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe(bigJson);
  });

  it('leaves small bodies alone', () => {
    const res = fakeRes();
    res.setHeader('Content-Type', 'application/json');
    run({ method: 'GET', headers: { 'accept-encoding': 'gzip' } }, res, '{"ok":true}');
    expect(res.getHeader('content-encoding')).toBeUndefined();
    expect(res.body.toString()).toBe('{"ok":true}');
  });
});
