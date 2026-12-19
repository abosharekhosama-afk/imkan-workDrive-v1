import { assertSafeOutboundUrl, isPrivateIp } from './ssrf';

const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
const privateDns = async () => [{ address: '10.0.0.5', family: 4 }];

describe('SSRF guard', () => {
  it('classifies private/reserved IPs', () => {
    for (const ip of ['10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '127.0.0.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    expect(isPrivateIp('93.184.216.34')).toBe(false);
  });

  it('rejects http, credentials, metadata IP and private-resolving hosts', async () => {
    await expect(assertSafeOutboundUrl('http://example.com/h', { production: true, resolve: publicDns as never })).rejects.toThrow(/https/);
    await expect(assertSafeOutboundUrl('https://user:pass@example.com/h', { production: true, resolve: publicDns as never })).rejects.toThrow(/credentials/);
    await expect(assertSafeOutboundUrl('https://169.254.169.254/latest/meta-data', { production: true })).rejects.toThrow(/private/);
    await expect(assertSafeOutboundUrl('https://evil.example/h', { production: true, resolve: privateDns as never })).rejects.toThrow(/private/);
    await expect(assertSafeOutboundUrl('https://localhost/h', { production: true })).rejects.toThrow(/not allowed/);
  });

  it('allows public https and localhost http only outside production', async () => {
    await expect(assertSafeOutboundUrl('https://example.com/h', { production: true, resolve: publicDns as never })).resolves.toBeInstanceOf(URL);
    await expect(assertSafeOutboundUrl('http://localhost:9999/h', { production: false })).resolves.toBeInstanceOf(URL);
    await expect(assertSafeOutboundUrl('http://localhost:9999/h', { production: true })).rejects.toThrow();
  });
});
