import { apiRequest, getAccessToken, getApiBaseUrl } from './client';
import { createRealtimeDedupe } from '@/office/collab/collab-logic';

export type OfficeType = 'WRITER' | 'SHEET' | 'SHOW';

export type OfficeDocument = {
  id: string; fileId: string; type: OfficeType; nativeFormat: string; content: any; revision: number; updatedAt: string; sourceTemplateId?: string | null; sourceTemplateVersionId?: string | null;
};

export function getOfficeCapabilities() { return apiRequest('/office/capabilities'); }
export function createOfficeDocument(input: { name: string; type: OfficeType; folderId?: string | null }) { return apiRequest<OfficeDocument>('/office/documents', { method: 'POST', body: JSON.stringify(input) }); }
export function importOfficeFile(input: { filename: string; dataBase64: string; folderId?: string | null }) { return apiRequest<{ fileId: string; type: OfficeType }>('/office/import', { method: 'POST', body: JSON.stringify(input) }); }
export function exportOfficeFile(fileId: string, format: 'docx' | 'xlsx' | 'pptx' | 'csv' | 'txt' | 'odt' | 'ods' | 'odp' | 'pdf') { return apiRequest<{ filename: string; mimeType: string; dataBase64: string }>(`/office/files/${fileId}/export`, { method: 'POST', body: JSON.stringify({ format }) }); }
export function openOfficeDocument(fileId: string) { return apiRequest<OfficeDocument>(`/office/files/${fileId}`); }
export type OfficeCopyMode = 'OPEN' | 'CONVERT';
export type OfficeCopyResult = { fileId: string; document: OfficeDocument; created: boolean; mode: OfficeCopyMode; sourceFileId?: string; sourceFormat?: string };
export function createOfficeCopy(fileId: string, mode: OfficeCopyMode) { return apiRequest<OfficeCopyResult>(`/office/files/${fileId}/office-copy`, { method: 'POST', body: JSON.stringify({ mode }) }); }
export type OfficeWorkDriveContext = {
  file: { id: string; name: string; originalName: string; extension?: string | null; mimeType?: string | null; size: number; updatedAt: string; ownerId: string };
  location: { id: string; name: string; parentId?: string | null; teamFolderId?: string | null } | null;
  permissions: { canRead: boolean; canWrite: boolean };
  sharing: { activeShareCount: number };
  office: { type: OfficeType; nativeFormat: string; revision: number; updatedAt: string } | null;
  currentVersion: OfficeVersionSummary | null;
  versions: OfficeVersionSummary[];
};
export type OfficeVersionSummary = { id: string; versionNumber: number; status: string; size: number; mimeType: string; sha256Hash: string; createdAt: string; uploadedBy: { id: string; name?: string | null; email: string; avatarUrl?: string | null } };
export function getOfficeWorkDriveContext(fileId: string) { return apiRequest<OfficeWorkDriveContext>(`/office/files/${fileId}/workdrive-context`); }
export type OfficeApprovalStatus = { fileId: string; officeType: OfficeType; current: any | null; history: any[] };
export function requestOfficeApproval(fileId: string, input: { workflowId: string; participantRules?: unknown; fieldValues?: Record<string, unknown>; comment?: string }) { return apiRequest(`/office/files/${fileId}/approval`, { method: 'POST', body: JSON.stringify(input) }); }
export function getOfficeApprovalStatus(fileId: string) { return apiRequest<OfficeApprovalStatus>(`/office/files/${fileId}/approval`); }


export type OfficeSecurityPolicy = {
  id: string; orgId: string; forceReadOnly: boolean; disableExport: boolean; disableCopy: boolean; disableOffline: boolean; requireWatermark: boolean; watermarkText?: string | null; createdAt: string; updatedAt: string; organizationPolicy?: OfficeSecurityPolicy;
};
export type OfficeAdminCenter = {
  generatedAt: string;
  documents: { total: number; byType: Record<string, number> };
  collaboration: { activeSessions: number; activePresence: number; operations24h: number };
  templates: { active: number; variables: number };
  backgroundJobs: Record<string, number>;
  automationRuns: Record<string, number>;
  policies: { security: { forceReadOnly: boolean; disableExport: boolean; disableCopy: boolean; disableOffline: boolean; requireWatermark: boolean; watermarkText?: string | null } | null; audit: { retentionDays: number; immutableChain: boolean; exportEnabled: boolean } | null };
  recentDocuments: Array<{ id: string; fileId: string; name: string; type: OfficeType; revision: number; updatedAt: string }>;
};
export function getOfficeAdminCenter() { return apiRequest<OfficeAdminCenter>('/office/admin-center'); }

export function getOfficeSecurityPolicy() { return apiRequest<OfficeSecurityPolicy>('/office/security-policy'); }
export function updateOfficeSecurityPolicy(input: Partial<Omit<OfficeSecurityPolicy, 'id'|'orgId'|'createdAt'|'updatedAt'>>) { return apiRequest<OfficeSecurityPolicy>('/office/security-policy', { method: 'PATCH', body: JSON.stringify(input) }); }

export type OfficeDocumentPolicy = {
  id: string; documentId: string; allowExport: boolean; allowCopy: boolean; allowOffline: boolean;
  readOnly: boolean; watermarkEnabled: boolean; watermarkText?: string | null; createdAt: string; updatedAt: string;
};
export function getOfficePolicy(fileId: string) { return apiRequest<OfficeDocumentPolicy>(`/office/files/${fileId}/policy`); }
export function updateOfficePolicy(fileId: string, input: Partial<Omit<OfficeDocumentPolicy, 'id'|'documentId'|'createdAt'|'updatedAt'>>) {
  return apiRequest<OfficeDocumentPolicy>(`/office/files/${fileId}/policy`, { method: 'PATCH', body: JSON.stringify(input) });
}

export type OfficeAuditEvent = { id: string; action: string; createdAt: string; actor: { id: string; name?: string|null; email: string; avatarUrl?: string|null } | null; metadata?: any };
export type OfficeAuditPolicy = { id: string; orgId: string; retentionDays: number; immutableChain: boolean; exportEnabled: boolean; createdAt: string; updatedAt: string };
export type OfficeComplianceEvent = OfficeAuditEvent & { resourceType: string; resourceId: string; previousHash?: string | null; integrityHash?: string | null };
export function getOfficeAuditPolicy() { return apiRequest<OfficeAuditPolicy>('/office/compliance/audit-policy'); }
export function updateOfficeAuditPolicy(input: Partial<Pick<OfficeAuditPolicy, 'retentionDays'|'immutableChain'|'exportEnabled'>>) { return apiRequest<OfficeAuditPolicy>('/office/compliance/audit-policy', { method: 'PATCH', body: JSON.stringify(input) }); }
export function getOfficeComplianceAudit(input?: { limit?: number; action?: string; resourceType?: string; actorId?: string; since?: string; until?: string }) {
 const q = new URLSearchParams(); Object.entries(input ?? {}).forEach(([k,v])=>{ if(v!==undefined&&v!==null&&v!=='') q.set(k,String(v)); });
 return apiRequest<{policy: Pick<OfficeAuditPolicy,'retentionDays'|'immutableChain'|'exportEnabled'>; events: OfficeComplianceEvent[]; count: number}>(`/office/compliance/audit${q.toString()?`?${q.toString()}`:''}`);
}
export function exportOfficeComplianceAudit(input?: { resourceType?: string; since?: string; until?: string }) {
 const q = new URLSearchParams(); Object.entries(input ?? {}).forEach(([k,v])=>{ if(v!==undefined&&v!==null&&v!=='') q.set(k,String(v)); });
 return apiRequest<{generatedAt:string;policy:Pick<OfficeAuditPolicy,'retentionDays'|'immutableChain'>;events:OfficeComplianceEvent[]}>(`/office/compliance/audit/export${q.toString()?`?${q.toString()}`:''}`);
}
export function verifyOfficeAuditIntegrity(input?: { resourceType?: string; resourceId?: string; limit?: number }) {
 const q = new URLSearchParams(); Object.entries(input ?? {}).forEach(([k,v])=>{ if(v!==undefined&&v!==null&&v!=='') q.set(k,String(v)); });
 return apiRequest<{valid:boolean;checked:number;invalid:number;legacyUnhashed:number}>(`/office/compliance/audit/verify${q.toString()?`?${q.toString()}`:''}`);
}

export function getOfficeAuditEvents(fileId: string, input?: { limit?: number; action?: string; since?: string; until?: string }) {
  const q = new URLSearchParams();
  if (input?.limit !== undefined) q.set('limit', String(input.limit));
  if (input?.action) q.set('action', input.action);
  if (input?.since) q.set('since', input.since);
  if (input?.until) q.set('until', input.until);
  return apiRequest<OfficeAuditEvent[]>(`/office/files/${fileId}/audit${q.toString() ? `?${q.toString()}` : ''}`);
}
export function saveOfficeDocument(fileId: string, content: any, expectedRevision?: number, sessionId?: string) { return apiRequest<OfficeDocument>(`/office/files/${fileId}`, { method: 'PATCH', body: JSON.stringify({ content, expectedRevision, sessionId }) }); }
export function openOfficeSession(fileId: string) { return apiRequest<{ sessionId: string; document: OfficeDocument }>(`/office/files/${fileId}/session`, { method: 'POST' }); }
export function touchOfficeSession(sessionId: string) { return apiRequest(`/office/sessions/${sessionId}/touch`, { method: 'PATCH' }); }
export function closeOfficeSession(sessionId: string) { return apiRequest(`/office/sessions/${sessionId}`, { method: 'DELETE' }); }

export type OfficePresence = {
  id: string; sessionId: string; userId: string; status: 'ACTIVE'|'IDLE'; lastSeenAt: string;
  cursor?: any; selection?: any; user: { id: string; name?: string|null; email: string; avatarUrl?: string|null };
};

export type OfficeOperation = {
  id: string; kind: string; baseRevision: number; revision: number; createdAt: string;
  payload: any; user: { id: string; name?: string|null; email: string; avatarUrl?: string|null };
};

export function getOfficePresence(fileId: string) { return apiRequest<OfficePresence[]>(`/office/files/${fileId}/presence`); }
export function heartbeatOfficePresence(sessionId: string, body: { cursor?: any; selection?: any; status?: 'ACTIVE'|'IDLE' }) { return apiRequest<OfficePresence>(`/office/sessions/${sessionId}/presence`, { method: 'POST', body: JSON.stringify(body) }); }
export function getOfficeOperations(fileId: string, sinceRevision?: number) { return apiRequest<OfficeOperation[]>(`/office/files/${fileId}/operations${sinceRevision !== undefined ? `?sinceRevision=${sinceRevision}` : ''}`); }

export type OfficeRealtimeEvent = {
  id?: string;
  fileId: string;
  type: 'document-saved' | 'presence-changed' | 'presence-cursor' | 'heartbeat';
  cursor?: any;
  selection?: any;
  revision?: number;
  operationId?: string;
  userId?: string;
  sessionId?: string;
  status?: string;
  at: string;
};

export async function streamOfficeEvents(fileId: string, onEvent: (event: OfficeRealtimeEvent) => void, signal?: AbortSignal) {
  // Reconnect with backoff until aborted; de-duplicate by event id /
  // operationId / revision so a reconnect replay or Redis fan-out copy is
  // applied once. Presence polling in the editors remains the fallback.
  const dedupe = createRealtimeDedupe();
  let delayMs = 500;
  while (!signal?.aborted) {
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('UNAUTHENTICATED');
      const response = await fetch(`${getApiBaseUrl()}/office/files/${fileId}/events`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal,
      });
      if (!response.ok || !response.body) throw new Error(`Office realtime stream failed (${response.status})`);
      delayMs = 500;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!signal?.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\n\n/);
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
            if (!data) continue;
            try {
              const event = JSON.parse(data) as OfficeRealtimeEvent;
              if (event.type === 'heartbeat') continue;
              if (dedupe.accept(event)) onEvent(event);
            } catch {}
          }
        }
      } finally {
        reader.releaseLock();
      }
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof Error && error.message === 'UNAUTHENTICATED') throw error;
    }
    if (signal?.aborted) return;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(15000, delayMs * 2);
  }
}

export type OfficeOperationPatch = { op: 'set' | 'delete'; path: string; value?: any };
export function submitOfficeOperation(fileId: string, input: { opId: string; baseRevision: number; patches: OfficeOperationPatch[]; sessionId?: string; clientId?: string; sequence?: number }) {
  return apiRequest<{ document: OfficeDocument; operationId: string; opId: string; revision: number }>(`/office/files/${fileId}/operations`, { method: 'POST', body: JSON.stringify(input) });
}
export function submitWriterOperation(fileId: string, input: { opId: string; baseRevision: number; patches: any[]; sessionId?: string; clientId?: string; sequence?: number }) {
  return submitOfficeOperation(fileId, input);
}

export type OfficeDocumentVersion = {
  id: string;
  versionNumber: number;
  revision: number;
  type: OfficeType;
  contentHash: string;
  label?: string | null;
  createdAt: string;
  createdBy: { id: string; name?: string | null; email: string; avatarUrl?: string | null };
};
export function listOfficeDocumentVersions(fileId: string) { return apiRequest<OfficeDocumentVersion[]>(`/office/files/${fileId}/versions`); }
export function getOfficeDocumentVersionContent(fileId: string, versionId: string) {
  return apiRequest<OfficeDocumentVersion & { content: any }>(`/office/files/${fileId}/versions/${versionId}`);
}
export function notifyOfficeMentions(fileId: string, text: string, context?: string) {
  return apiRequest<{ notified: number; mentionedUserIds: string[]; unmatched: string[] }>(`/office/files/${fileId}/mentions`, { method: 'POST', body: JSON.stringify({ text, context }) });
}
export function restoreOfficeDocumentVersion(fileId: string, versionId: string, expectedRevision?: number) {
  return apiRequest<OfficeDocument>(`/office/files/${fileId}/versions/${versionId}/restore`, { method: 'POST', body: JSON.stringify({ expectedRevision }) });
}

/* Internal e-signature (Writer/Show) — not a certified CA signature. */
export type OfficeSignatureSigner = {
  id: string; userId: string; position: number;
  status: 'WAITING' | 'PENDING' | 'SIGNED' | 'DECLINED' | 'SKIPPED';
  method?: 'DRAWN' | 'TYPED' | null; typedName?: string | null; typedStyle?: string | null;
  signatureImage?: string | null; blockId?: string | null;
  signedAt?: string | null; declinedAt?: string | null; declineReason?: string | null;
  documentHashBefore?: string | null; documentHashAfter?: string | null; versionId?: string | null;
  remindedAt?: string | null;
  user: { id: string; name?: string | null; email: string; avatarUrl?: string | null };
};
export type OfficeSignatureEvent = {
  id: string; action: string; createdAt: string; metadata?: any;
  actor?: { id: string; name?: string | null; email: string } | null;
};
export type OfficeSignatureRequest = {
  id: string; fileId: string; title: string; message?: string | null; placementLabel?: string | null;
  status: 'PENDING' | 'COMPLETED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  documentHash: string; signedCopyFileId?: string | null; expiresAt?: string | null;
  completedAt?: string | null; createdAt: string;
  requestedBy: { id: string; name?: string | null; email: string };
  signers: OfficeSignatureSigner[]; events: OfficeSignatureEvent[];
  currentSignerId?: string | null; isRequester?: boolean; mySigner?: OfficeSignatureSigner | null;
  internalSignature: true; certifiedCa: false;
};
export type OfficeSignatureList = {
  fileId: string; internalSignature: true; certifiedCa: false;
  requests: OfficeSignatureRequest[];
  members: Array<{ id: string; name?: string | null; email: string; avatarUrl?: string | null }>;
};
export function listOfficeSignatures(fileId: string) { return apiRequest<OfficeSignatureList>(`/office/files/${fileId}/signatures`); }
export function createOfficeSignatureRequest(fileId: string, input: { signerIds: string[]; title?: string; message?: string; placementLabel?: string; expiresAt?: string }) {
  return apiRequest<OfficeSignatureRequest>(`/office/files/${fileId}/signatures`, { method: 'POST', body: JSON.stringify(input) });
}
export function signOfficeSignature(fileId: string, requestId: string, input: { consent: true; method: 'DRAWN'; imageDataUrl: string } | { consent: true; method: 'TYPED'; typedName: string; typedStyle: string }) {
  return apiRequest<OfficeSignatureRequest>(`/office/files/${fileId}/signatures/${requestId}/sign`, { method: 'POST', body: JSON.stringify(input) });
}
export function declineOfficeSignature(fileId: string, requestId: string, reason?: string) {
  return apiRequest<OfficeSignatureRequest>(`/office/files/${fileId}/signatures/${requestId}/decline`, { method: 'POST', body: JSON.stringify({ reason }) });
}
export function cancelOfficeSignature(fileId: string, requestId: string) {
  return apiRequest<OfficeSignatureRequest>(`/office/files/${fileId}/signatures/${requestId}/cancel`, { method: 'POST' });
}
export function remindOfficeSignature(fileId: string, requestId: string) {
  return apiRequest<OfficeSignatureRequest>(`/office/files/${fileId}/signatures/${requestId}/remind`, { method: 'POST' });
}
export function decideOfficeApproval(fileId: string, input: { taskId: string; transitionId: string; comment?: string }) {
  return apiRequest<{ approval: OfficeApprovalStatus }>(`/office/files/${fileId}/approval/decide`, { method: 'POST', body: JSON.stringify(input) });
}
