import * as net from 'net';
import {
  InMemoryOfficeRealtimeBus,
  RedisOfficeRealtimeBus,
  RespParser,
  createOfficeRealtimeBus,
  encodeRespCommand,
  officeRealtimeRedisUrl,
  type OfficeRealtimeEvent,
} from './office-realtime';
import {
  findConcurrentOverlap,
  findDuplicateOperation,
  isOutOfOrderSequence,
  isPresenceStale,
  officePatchPathsOverlap,
  operationsSinceRevision,
} from './office-ot-logic';

/* ------------------------------ OT hardening ------------------------------ */

const op = (id: string, revision: number, payload: Record<string, unknown>) => ({ id, revision, payload });

describe('office path-OT hardening', () => {
  it('duplicate opId is found for acknowledgement instead of re-apply', () => {
    const ops = [op('a', 3, { opId: 'op-1' }), op('b', 4, { opId: 'op-2' })];
    expect(findDuplicateOperation(ops, 'op-2')?.revision).toBe(4);
    expect(findDuplicateOperation(ops, 'op-3')).toBeUndefined();
    expect(findDuplicateOperation(ops, '')).toBeUndefined();
  });

  it('out-of-order and replayed client sequences are rejected', () => {
    const ops = [
      op('b', 5, { clientId: 'c1', sequence: 7 }),
      op('a', 4, { clientId: 'c1', sequence: 6 }),
      op('x', 6, { clientId: 'c2', sequence: 99 }),
    ];
    expect(isOutOfOrderSequence(ops, 'c1', 7)).toEqual({ revision: 5, sequence: 7 });
    expect(isOutOfOrderSequence(ops, 'c1', 3)).toEqual({ revision: 5, sequence: 7 });
    expect(isOutOfOrderSequence(ops, 'c1', 8)).toBeNull();
    expect(isOutOfOrderSequence(ops, 'c2', 100)).toBeNull();
    expect(isOutOfOrderSequence(ops, undefined, 1)).toBeNull();
  });

  it('disjoint concurrent edits commute; overlapping edits conflict', () => {
    const concurrent = [
      op('a', 5, { patches: [{ op: 'set', path: '/blocksById/b1' }] }),
      op('b', 6, { patches: [{ op: 'set', path: '/sheetsById/s1/cells/A1' }] }),
    ];
    expect(findConcurrentOverlap(concurrent, [{ op: 'set', path: '/blocksById/b2' }])).toBeNull();
    expect(findConcurrentOverlap(concurrent, [{ op: 'set', path: '/blocksById/b1' }])?.id).toBe('a');
    // Parent/child paths overlap in both directions.
    expect(findConcurrentOverlap(concurrent, [{ op: 'set', path: '/sheetsById/s1' }])?.id).toBe('b');
    expect(officePatchPathsOverlap('/a/b', '/a')).toBe(true);
    expect(officePatchPathsOverlap('/a/b', '/a/bc')).toBe(false);
  });

  it('reconnect catch-up returns only newer operations in revision order', () => {
    const ops = [op('c', 7, {}), op('a', 5, {}), op('b', 6, {})];
    expect(operationsSinceRevision(ops, 5).map((o) => o.id)).toEqual(['b', 'c']);
    expect(operationsSinceRevision(ops, 7)).toEqual([]);
  });

  it('presence goes stale after the heartbeat window', () => {
    const now = Date.parse('2026-12-20T10:00:00Z');
    expect(isPresenceStale('2026-12-20T09:59:30Z', now)).toBe(false);
    expect(isPresenceStale('2026-12-20T09:58:00Z', now)).toBe(true);
    expect(isPresenceStale('not-a-date', now)).toBe(true);
  });
});

/* --------------------------- Realtime bus --------------------------- */

describe('office realtime bus selection', () => {
  it('defaults to in-memory; REDIS_URL or explicit adapter selects Redis', () => {
    expect(createOfficeRealtimeBus({} as NodeJS.ProcessEnv).kind).toBe('memory');
    expect(officeRealtimeRedisUrl({ REDIS_HOST: 'redis' } as NodeJS.ProcessEnv)).toBeNull();
    expect(
      officeRealtimeRedisUrl({ OFFICE_REALTIME_ADAPTER: 'redis', REDIS_HOST: 'redis', REDIS_PORT: '6380' } as NodeJS.ProcessEnv)?.port,
    ).toBe('6380');
    expect(officeRealtimeRedisUrl({ REDIS_URL: 'rediss://user:secret@cache.example:6380/2' } as NodeJS.ProcessEnv)?.protocol).toBe('rediss:');
    expect(officeRealtimeRedisUrl({ REDIS_URL: 'not a url' } as NodeJS.ProcessEnv)).toBeNull();
  });

  it('in-memory bus stamps id/origin and filters by file', async () => {
    const bus = new InMemoryOfficeRealtimeBus();
    const received: OfficeRealtimeEvent[] = [];
    const sub = bus.stream('file-1').subscribe((event) => received.push(event));
    bus.publish({ fileId: 'file-1', type: 'document-saved', revision: 2 });
    bus.publish({ fileId: 'file-2', type: 'document-saved', revision: 3 });
    expect(received).toHaveLength(1);
    expect(received[0].id).toBeTruthy();
    expect(received[0].origin).toBe(bus.origin);
    sub.unsubscribe();
    await bus.close();
  });
});

/** Minimal fake Redis speaking just enough RESP for the adapter. */
function startFakeRedis() {
  const subscribers = new Set<net.Socket>();
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    const parser = new RespParser();
    socket.on('data', (chunk) => {
      for (const value of parser.push(chunk)) {
        if (!Array.isArray(value)) continue;
        const [command, arg1, arg2] = value.map((v) => String(v ?? ''));
        if (command === 'SUBSCRIBE') {
          subscribers.add(socket);
          socket.write(encodeRespCommand(['subscribe', arg1, '1']));
        } else if (command === 'PUBLISH') {
          for (const sub of subscribers) sub.write(encodeRespCommand(['message', arg1, arg2]));
          socket.write(':1\r\n');
        } else {
          socket.write('+OK\r\n');
        }
      }
    });
    socket.on('close', () => {
      subscribers.delete(socket);
      sockets.delete(socket);
    });
    socket.on('error', () => undefined);
  });
  return new Promise<{ url: URL; dropSubscribers: () => void; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as net.AddressInfo;
      resolve({
        url: new URL(`redis://127.0.0.1:${address.port}/0`),
        dropSubscribers: () => {
          for (const sub of [...subscribers]) sub.destroy();
        },
        close: () =>
          new Promise<void>((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

const waitFor = async (check: () => boolean, timeoutMs = 4000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('redis realtime adapter (fake RESP server)', () => {
  it('fans out across instances once, de-duplicates, and reconnects', async () => {
    const fake = await startFakeRedis();
    const busA = new RedisOfficeRealtimeBus(fake.url);
    const busB = new RedisOfficeRealtimeBus(fake.url);
    const receivedA: OfficeRealtimeEvent[] = [];
    const receivedB: OfficeRealtimeEvent[] = [];
    const subA = busA.stream('file-1').subscribe((e) => receivedA.push(e));
    const subB = busB.stream('file-1').subscribe((e) => receivedB.push(e));
    try {
      // Give both SUBSCRIBE handshakes a moment, then publish from A.
      await new Promise((r) => setTimeout(r, 300));
      busA.publish({ fileId: 'file-1', type: 'document-saved', revision: 9, operationId: 'op-9' });
      await waitFor(() => receivedB.length === 1);
      expect(receivedB[0].revision).toBe(9);
      // A delivered locally exactly once; its own Redis copy was dropped.
      await new Promise((r) => setTimeout(r, 200));
      expect(receivedA).toHaveLength(1);

      // Duplicate delivery of the same event id is applied once.
      const duplicate = JSON.stringify({ ...receivedB[0] });
      const raw = net.connect({ host: '127.0.0.1', port: Number(fake.url.port) });
      await new Promise<void>((resolve) => raw.on('connect', resolve));
      raw.write(encodeRespCommand(['PUBLISH', 'imkan:office:realtime', duplicate]));
      raw.write(encodeRespCommand(['PUBLISH', 'imkan:office:realtime', duplicate]));
      await new Promise((r) => setTimeout(r, 300));
      expect(receivedB).toHaveLength(1);
      raw.destroy();

      // Reconnect: drop subscriber sockets server-side; the bus resubscribes
      // with backoff and later events flow again.
      fake.dropSubscribers();
      await new Promise((r) => setTimeout(r, 800));
      busA.publish({ fileId: 'file-1', type: 'document-saved', revision: 10, operationId: 'op-10' });
      await waitFor(() => receivedB.some((e) => e.revision === 10));
    } finally {
      subA.unsubscribe();
      subB.unsubscribe();
      await busA.close();
      await busB.close();
      await fake.close();
    }
  }, 15000);
});
