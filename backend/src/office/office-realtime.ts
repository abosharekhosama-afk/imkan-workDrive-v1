import { randomUUID } from 'crypto';
import * as net from 'net';
import * as tls from 'tls';
import { Observable, Subject, filter } from 'rxjs';

/**
 * Office realtime fan-out (document-saved / presence) behind one bus
 * interface:
 *
 * - Default: in-memory RxJS subject. Correct for a single backend instance.
 * - Redis: when REDIS_URL is set (or OFFICE_REALTIME_ADAPTER=redis with
 *   REDIS_HOST/REDIS_PORT), events are also published to a Redis pub/sub
 *   channel so every backend instance delivers them to its SSE clients.
 *   Redis exists in docker-compose for local dev; production must provide
 *   REDIS_URL (see docs/office-realtime-automation.md).
 *
 * No Redis client dependency is bundled, so the adapter speaks RESP
 * directly (AUTH/SELECT/SUBSCRIBE/PUBLISH only). Every event carries a
 * unique id + origin instance id: subscribers drop their own origin (the
 * event was already delivered locally) and de-duplicate by id, so
 * reconnects and fan-out copies never apply an event twice. If Redis is
 * unreachable the bus keeps delivering locally and reconnects with
 * backoff — realtime degrades to single-instance, never to an error.
 */

export type OfficeRealtimeEvent = {
  id?: string;
  origin?: string;
  fileId: string;
  type: 'document-saved' | 'presence-changed' | 'presence-cursor' | 'heartbeat';
  cursor?: unknown;
  selection?: unknown;
  revision?: number;
  operationId?: string;
  userId?: string;
  sessionId?: string;
  status?: string;
  at: string;
};

export type OfficeRealtimePublish = Omit<OfficeRealtimeEvent, 'at' | 'id' | 'origin'>;

export interface OfficeRealtimeBus {
  readonly kind: 'memory' | 'redis';
  publish(event: OfficeRealtimePublish): void;
  stream(fileId: string): Observable<OfficeRealtimeEvent>;
  close(): Promise<void>;
}

const CHANNEL = 'imkan:office:realtime';
const SEEN_CAPACITY = 512;

class SeenIds {
  private seen = new Set<string>();
  private order: string[] = [];
  accept(id: string | undefined): boolean {
    if (!id) return true;
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    this.order.push(id);
    if (this.order.length > SEEN_CAPACITY) {
      for (const old of this.order.splice(0, this.order.length - SEEN_CAPACITY)) this.seen.delete(old);
    }
    return true;
  }
}

export class InMemoryOfficeRealtimeBus implements OfficeRealtimeBus {
  readonly kind = 'memory' as const;
  readonly origin = randomUUID();
  private events = new Subject<OfficeRealtimeEvent>();

  publish(event: OfficeRealtimePublish) {
    this.events.next({ ...event, id: randomUUID(), origin: this.origin, at: new Date().toISOString() });
  }

  stream(fileId: string) {
    return this.events.asObservable().pipe(filter((event) => event.fileId === fileId));
  }

  async close() {
    this.events.complete();
  }
}

/* ------------------------------- RESP ------------------------------- */

export function encodeRespCommand(parts: string[]): string {
  let out = `*${parts.length}\r\n`;
  for (const part of parts) out += `$${Buffer.byteLength(part, 'utf8')}\r\n${part}\r\n`;
  return out;
}

type RespValue = string | number | null | RespValue[];

/** Incremental RESP2 parser (simple/error/integer/bulk/array). */
export class RespParser {
  private buffer = Buffer.alloc(0);

  push(chunk: Buffer): RespValue[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const values: RespValue[] = [];
    for (;;) {
      const parsed = this.parseAt(0);
      if (!parsed) break;
      values.push(parsed.value);
      this.buffer = this.buffer.subarray(parsed.next);
    }
    return values;
  }

  private lineEnd(from: number): number {
    return this.buffer.indexOf('\r\n', from);
  }

  private parseAt(offset: number): { value: RespValue; next: number } | null {
    if (offset >= this.buffer.length) return null;
    const type = String.fromCharCode(this.buffer[offset]);
    const end = this.lineEnd(offset);
    if (end === -1) return null;
    const line = this.buffer.subarray(offset + 1, end).toString('utf8');
    if (type === '+' || type === '-') return { value: line, next: end + 2 };
    if (type === ':') return { value: Number(line), next: end + 2 };
    if (type === '$') {
      const length = Number(line);
      if (length === -1) return { value: null, next: end + 2 };
      const start = end + 2;
      if (this.buffer.length < start + length + 2) return null;
      return { value: this.buffer.subarray(start, start + length).toString('utf8'), next: start + length + 2 };
    }
    if (type === '*') {
      const count = Number(line);
      if (count === -1) return { value: null, next: end + 2 };
      const items: RespValue[] = [];
      let cursor = end + 2;
      for (let i = 0; i < count; i++) {
        const item = this.parseAt(cursor);
        if (!item) return null;
        items.push(item.value);
        cursor = item.next;
      }
      return { value: items, next: cursor };
    }
    // Unknown byte: skip the line so one bad frame cannot wedge the parser.
    return { value: null, next: end + 2 };
  }
}

/* ------------------------------ Redis bus ------------------------------ */

export class RedisOfficeRealtimeBus implements OfficeRealtimeBus {
  readonly kind = 'redis' as const;
  readonly origin = randomUUID();
  private events = new Subject<OfficeRealtimeEvent>();
  private seen = new SeenIds();
  private pub: net.Socket | null = null;
  private sub: net.Socket | null = null;
  private pubReady = false;
  private queued: string[] = [];
  private closed = false;
  private reconnectMs = 250;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private url: URL,
    private channel: string = CHANNEL,
  ) {
    this.connect('pub');
    this.connect('sub');
  }

  publish(event: OfficeRealtimePublish) {
    const full: OfficeRealtimeEvent = {
      ...event,
      id: randomUUID(),
      origin: this.origin,
      at: new Date().toISOString(),
    };
    this.seen.accept(full.id);
    this.events.next(full);
    const frame = encodeRespCommand(['PUBLISH', this.channel, JSON.stringify(full)]);
    if (this.pub && this.pubReady) this.pub.write(frame);
    else if (this.queued.length < 100) this.queued.push(frame);
  }

  stream(fileId: string) {
    return this.events.asObservable().pipe(filter((event) => event.fileId === fileId));
  }

  async close() {
    this.closed = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    this.pub?.destroy();
    this.sub?.destroy();
    this.events.complete();
  }

  private connect(role: 'pub' | 'sub') {
    if (this.closed) return;
    const port = Number(this.url.port || 6379);
    const host = this.url.hostname || 'localhost';
    const socket: net.Socket =
      this.url.protocol === 'rediss:'
        ? tls.connect({ host, port, servername: host })
        : net.connect({ host, port });
    socket.setNoDelay(true);
    const parser = new RespParser();

    socket.on('connect', () => {
      const commands: string[] = [];
      const password = decodeURIComponent(this.url.password || '');
      const username = decodeURIComponent(this.url.username || '');
      if (password) commands.push(encodeRespCommand(username ? ['AUTH', username, password] : ['AUTH', password]));
      const db = Number((this.url.pathname || '/0').slice(1));
      if (Number.isInteger(db) && db > 0) commands.push(encodeRespCommand(['SELECT', String(db)]));
      if (role === 'sub') commands.push(encodeRespCommand(['SUBSCRIBE', this.channel]));
      for (const command of commands) socket.write(command);
      this.reconnectMs = 250;
      if (role === 'pub') {
        this.pubReady = true;
        for (const frame of this.queued.splice(0)) socket.write(frame);
      }
    });

    socket.on('data', (chunk: Buffer) => {
      if (role !== 'sub') return;
      for (const value of parser.push(chunk)) {
        if (!Array.isArray(value) || value[0] !== 'message' || typeof value[2] !== 'string') continue;
        try {
          const event = JSON.parse(value[2]) as OfficeRealtimeEvent;
          if (!event || event.origin === this.origin) continue;
          if (!this.seen.accept(event.id)) continue;
          this.events.next(event);
        } catch {
          // Malformed payload on the channel: ignore, never crash the bus.
        }
      }
    });

    const onDown = () => {
      if (role === 'pub') {
        this.pubReady = false;
        if (this.pub === socket) this.pub = null;
      } else if (this.sub === socket) {
        this.sub = null;
      }
      if (this.closed) return;
      const delay = this.reconnectMs;
      this.reconnectMs = Math.min(5000, this.reconnectMs * 2);
      this.timers.push(setTimeout(() => this.connect(role), delay));
    };
    socket.on('error', () => socket.destroy());
    socket.on('close', onDown);

    if (role === 'pub') this.pub = socket;
    else this.sub = socket;
  }
}

/* ------------------------------ Factory ------------------------------ */

export function officeRealtimeRedisUrl(env: NodeJS.ProcessEnv = process.env): URL | null {
  if (env.REDIS_URL) {
    try {
      return new URL(env.REDIS_URL);
    } catch {
      return null;
    }
  }
  if (env.OFFICE_REALTIME_ADAPTER === 'redis') {
    const host = env.REDIS_HOST || 'localhost';
    const port = env.REDIS_PORT || '6379';
    const password = env.REDIS_PASSWORD ? `:${encodeURIComponent(env.REDIS_PASSWORD)}@` : '';
    return new URL(`redis://${password}${host}:${port}/0`);
  }
  return null;
}

export function createOfficeRealtimeBus(env: NodeJS.ProcessEnv = process.env): OfficeRealtimeBus {
  const url = officeRealtimeRedisUrl(env);
  return url ? new RedisOfficeRealtimeBus(url) : new InMemoryOfficeRealtimeBus();
}

let bus: OfficeRealtimeBus | null = null;

export function officeRealtimeBus(): OfficeRealtimeBus {
  bus ??= createOfficeRealtimeBus();
  return bus;
}

/** Test hook: replace the process-wide bus (pass null to reset). */
export function setOfficeRealtimeBus(next: OfficeRealtimeBus | null) {
  bus = next;
}

export function publishOfficeRealtimeEvent(event: OfficeRealtimePublish) {
  officeRealtimeBus().publish(event);
}

export function streamOfficeRealtimeEvents(fileId: string) {
  return officeRealtimeBus().stream(fileId);
}
