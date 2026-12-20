import { Injectable } from '@nestjs/common';
import { interval, map, merge } from 'rxjs';
import { OfficeService } from './office.service';
import { streamOfficeRealtimeEvents, type OfficeRealtimeEvent } from './office-realtime';

/** Phase 28 real-time collaboration facade. Transport is intentionally isolated from editor logic. */
@Injectable()
export class OfficeCollaborationService {
  constructor(private readonly office: OfficeService) {}
  presence(user: any, fileId: string) { return this.office.listPresence(user, fileId); }
  heartbeat(user: any, sessionId: string, body: any) { return this.office.heartbeatPresence(user, sessionId, body); }
  operations(user: any, fileId: string, sinceRevision?: number) { return this.office.listOperations(user, fileId, sinceRevision); }
  stream(fileId: string) {
    // 25s heartbeat keeps SSE alive through proxies; clients ignore it and
    // reconnect with backoff + de-duplication if the stream still drops.
    const heartbeat = interval(25_000).pipe(
      map((): OfficeRealtimeEvent => ({ fileId, type: 'heartbeat', at: new Date().toISOString() })),
    );
    return merge(streamOfficeRealtimeEvents(fileId), heartbeat);
  }
}
