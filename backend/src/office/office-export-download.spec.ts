import { OfficeController } from './office.controller';
import type { AccessTokenPayload } from '../auth/jwt.types';

function mockResponse() {
  const headers = new Map<string, string>();
  const res: any = {
    headers,
    statusCode: undefined as number | undefined,
    sent: undefined as unknown,
    jsonBody: undefined as unknown,
    setHeader(k: string, v: string) {
      headers.set(k.toLowerCase(), v);
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    send(body: unknown) {
      res.sent = body;
      return res;
    },
    json(body: unknown) {
      res.jsonBody = body;
      return res;
    },
  };
  return res;
}

describe('OfficeController export wire formats', () => {
  const user = { sub: 'user-1', org_id: 'org-a' } as AccessTokenPayload;
  const buffer = Buffer.from('PK\x03\x04fake-docx-bytes');

  function makeController() {
    const office = {
      exportFile: jest.fn().mockResolvedValue({
        filename: 'تقرير.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        dataBase64: buffer.toString('base64'),
      }),
      exportFileDownload: jest.fn().mockResolvedValue({
        filename: 'تقرير.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer,
      }),
    };
    const controller = new OfficeController(
      office as never,
      {} as never,
      {} as never,
    );
    return { controller, office };
  }

  it('keeps legacy base64 JSON by default (201, unchanged shape)', async () => {
    const { controller, office } = makeController();
    const res = mockResponse();
    await controller.exportFile(
      user,
      'file-1',
      { format: 'docx' },
      undefined,
      res,
    );
    expect(office.exportFile).toHaveBeenCalledWith(user, 'file-1', 'docx');
    expect(office.exportFileDownload).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(201);
    expect(res.jsonBody).toMatchObject({
      filename: 'تقرير.docx',
      dataBase64: buffer.toString('base64'),
    });
    expect(res.sent).toBeUndefined();
  });

  it('streams binary with Content-Disposition when ?download=1', async () => {
    const { controller, office } = makeController();
    const res = mockResponse();
    await controller.exportFile(user, 'file-1', { format: 'docx' }, '1', res);
    expect(office.exportFileDownload).toHaveBeenCalledWith(
      user,
      'file-1',
      'docx',
    );
    expect(office.exportFile).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.sent).toBe(buffer);
    expect(res.headers.get('content-length')).toBe(String(buffer.length));
    expect(res.headers.get('content-type')).toContain('wordprocessingml');
    const disposition = res.headers.get('content-disposition') ?? '';
    expect(disposition).toContain('attachment');
    // Arabic filename survives via RFC 5987 filename*
    expect(disposition).toContain(
      `filename*=UTF-8''${encodeURIComponent('تقرير.docx')}`,
    );
    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});
