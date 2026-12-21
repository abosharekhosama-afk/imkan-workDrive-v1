import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { PrismaService } from '../prisma/prisma.service';
import { OfficeService } from '../office/office.service';
import { PermissionService } from '../permissions/permission.service';
import { AuditService } from '../audit/audit.service';
import { recordUsageEvent } from '../platform/usage-recorder';
import {
  OFFICE_AI_ACTIONS,
  OFFICE_AI_CAPS,
  OFFICE_AI_SETUP_NOTE,
  buildOfficeAiMessages,
  resolveOfficeAiProvider,
  type OfficeAiAction,
  type OfficeAiLocalResponse,
  type OfficeAiProviderConfig,
  type OfficeAiProviderResponse,
  type OfficeAiRequest,
  type OfficeAiStatus,
} from './office-ai';

export {
  OFFICE_AI_ACTIONS,
  OFFICE_AI_CAPS,
  resolveOfficeAiProvider,
  type OfficeAiAction,
  type OfficeAiLocalResponse,
  type OfficeAiProviderResponse,
  type OfficeAiRequest,
  type OfficeAiStatus,
} from './office-ai';

export type AiInsight = {
  engine: 'IMKAN_LOCAL_INSIGHTS_V1';
  file: { id: string; name: string; type: 'WRITER' | 'SHEET' | 'SHOW' };
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  suggestedTitle: string;
  suggestedTags: string[];
  stats: { characters: number; words: number; sentences: number };
  limitations: string[];
};

function optionalString(value: unknown, cap: number): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : '';
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function collectText(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 8 || out.join(' ').length > 50000) return out;
  if (typeof value === 'string') {
    const t = cleanText(value);
    if (t.length >= 2) out.push(t.slice(0, 4000));
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 5000)) collectText(item, out, depth + 1);
    return out;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const [key, item] of Object.entries(obj).slice(0, 5000)) {
      if (['id', 'style', 'format', 'color', 'background', 'position', 'width', 'height', 'formula', 'type', 'sourceFormat'].includes(key)) continue;
      collectText(item, out, depth + 1);
    }
  }
  return out;
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?؟。])\s+/)
    .map(cleanText)
    .filter((x) => x.length >= 20)
    .slice(0, 80);
}

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}_'-]+/gu) ?? [];
}

const STOP = new Set('the and or for with from this that are was were has have had into about over under then than when where which while will would should could can may not you your our their they them this these those من في على إلى عن مع هذا هذه ذلك التي الذي هو هي و أو ثم من أن إن كان كانت يكون تكون'.split(/\s+/));

function tags(text: string): string[] {
  const counts = new Map<string, number>();
  for (const w of words(text.toLowerCase())) {
    if (w.length < 4 || STOP.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
}

function actionItems(parts: string[]): string[] {
  const verbs = /^(please|todo|to |follow up|review|send|prepare|complete|approve|update|create|check|verify|schedule|contact|implement|راجع|إرسال|ارسال|تحديث|إنشاء|اعتماد|تحقق|مراجعة|متابعة|جدولة|تنفيذ|أكمل|اكمل)\b/i;
  return parts.filter((p) => verbs.test(p) || /\b(todo|action item|task|deadline|due|مهمة|إجراء|موعد|استحقاق)\b/i.test(p)).slice(0, 10);
}


@Injectable()
export class AiService {
  /** Per-user sliding-window buckets for POST /ai/office (in-memory, single instance). */
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly office: OfficeService,
    @Optional() private readonly permissions?: PermissionService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /** GET /ai/office/status — mode and model name only; never the key or base URL. */
  officeStatus(): OfficeAiStatus {
    const config = resolveOfficeAiProvider();
    return {
      mode: config.configured ? 'provider' : 'local',
      providerConfigured: config.configured,
      provider: config.provider,
      model: config.model,
      generative: config.configured,
      actions: OFFICE_AI_ACTIONS,
    };
  }

  /** POST /ai/office — generative when a provider is configured, structured local mode otherwise. */
  async officeAssistant(
    user: AccessTokenPayload,
    body: OfficeAiRequest,
  ): Promise<OfficeAiLocalResponse | OfficeAiProviderResponse> {
    if (!user?.sub || !user?.org_id) throw new ForbiddenException('Authenticated user required');
    if (user.integrationKey) throw new ForbiddenException('Office AI is not available to integration keys');

    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    if (!(OFFICE_AI_ACTIONS as readonly string[]).includes(action)) {
      throw new BadRequestException(`Unsupported Office AI action. Supported actions: ${OFFICE_AI_ACTIONS.join(', ')}`);
    }
    const officeAction = action as OfficeAiAction;

    const input = optionalString(body.input ?? body.text ?? body.selection, Number.MAX_SAFE_INTEGER);
    const prompt = optionalString(body.prompt, Number.MAX_SAFE_INTEGER);
    const context = optionalString(body.context, Number.MAX_SAFE_INTEGER);
    if (
      input.length > OFFICE_AI_CAPS.input ||
      prompt.length > OFFICE_AI_CAPS.prompt ||
      context.length > OFFICE_AI_CAPS.context ||
      input.length + prompt.length + context.length > OFFICE_AI_CAPS.total
    ) {
      throw new PayloadTooLargeException(
        `Office AI input exceeds size limits (input ${OFFICE_AI_CAPS.input}, prompt ${OFFICE_AI_CAPS.prompt}, context ${OFFICE_AI_CAPS.context}, total ${OFFICE_AI_CAPS.total} characters)`,
      );
    }
    if (!input && !prompt && !context) {
      throw new BadRequestException('Provide input text, a prompt, or context for the Office AI action');
    }

    const fileId = optionalString(body.fileId, 100) || null;
    if (fileId) await this.assertFileAccess(user, fileId);

    this.assertRateLimit(user);

    const language = optionalString(body.language ?? body.options?.language, 40);
    const targetLanguage = optionalString(body.targetLanguage ?? body.options?.targetLanguage, 40);
    const tone = optionalString(body.tone ?? body.options?.tone, 60);
    const inputLength = input.length + prompt.length + context.length;
    const inputHash = createHash('sha256').update(`${officeAction}\n${prompt}\n${input}\n${context}`).digest('hex');

    const config = resolveOfficeAiProvider();
    if (!config.configured) {
      await this.recordAudit(user, officeAction, fileId, {
        mode: 'local',
        generative: false,
        reason: config.reason,
        inputLength,
        inputHash,
      });
      return { mode: 'local', generative: false, action: officeAction, reason: config.reason, setupNote: OFFICE_AI_SETUP_NOTE };
    }

    try {
      const result = await this.callProvider(config, officeAction, { input, prompt, context, language, targetLanguage, tone });
      await this.recordAudit(user, officeAction, fileId, {
        mode: 'provider',
        generative: true,
        provider: config.provider,
        model: config.model,
        inputLength,
        inputHash,
        outputLength: result.text.length,
      });
      // Usage metering hook (§11): provider-reported tokens only.
      if (result.usage?.promptTokens) {
        recordUsageEvent(this.prisma, { orgId: user.org_id, metricKey: 'ai_tokens_in', quantity: result.usage.promptTokens, unit: 'tokens', sourceType: 'AI', actorUserId: user.sub, metadata: { action: officeAction, model: config.model } });
      }
      if (result.usage?.completionTokens) {
        recordUsageEvent(this.prisma, { orgId: user.org_id, metricKey: 'ai_tokens_out', quantity: result.usage.completionTokens, unit: 'tokens', sourceType: 'AI', actorUserId: user.sub, metadata: { action: officeAction, model: config.model } });
      }
      return {
        mode: 'provider',
        generative: true,
        action: officeAction,
        model: config.model,
        result: { text: result.text },
        text: result.text,
        usage: result.usage,
      };
    } catch (error) {
      await this.recordAudit(user, officeAction, fileId, {
        mode: 'provider',
        generative: true,
        provider: config.provider,
        model: config.model,
        inputLength,
        inputHash,
        outcome: 'error',
        errorStatus: error instanceof HttpException ? error.getStatus() : 502,
      });
      throw error;
    }
  }

  /**
   * Tenant-scoped file access check, mirroring OfficeService.getAuthorizedFile:
   * the file must belong to the caller's organisation and be readable by them.
   */
  private async assertFileAccess(user: AccessTokenPayload, fileId: string): Promise<void> {
    if (!this.permissions) {
      // Fallback: OfficeService.open performs the same authorisation.
      await this.office.open(user, fileId);
      return;
    }
    const file = await this.prisma.file.findFirst({
      where: { id: fileId, orgId: user.org_id, deletedAt: null, status: 'ACTIVE' },
      include: { folder: { select: { teamFolderId: true } } },
    });
    if (!file) throw new NotFoundException('File not found');
    const resource = { orgId: file.orgId, ownerId: file.ownerId, teamFolderId: file.folder?.teamFolderId ?? null };
    if (!this.permissions.canRead(user, resource)) {
      throw new ForbiddenException('You do not have permission to use this file with Office AI');
    }
  }

  /** Per-user rate limit (AI_RATE_LIMIT_PER_MINUTE, default 20). IP limits already apply globally. */
  private assertRateLimit(user: AccessTokenPayload): void {
    const parsed = Number(process.env.AI_RATE_LIMIT_PER_MINUTE);
    const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(600, Math.floor(parsed)) : 20;
    const windowMs = 60_000;
    const now = Date.now();
    const key = `${user.org_id}:${user.sub}`;
    const bucket = (this.rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (bucket.length >= limit) {
      this.rateBuckets.set(key, bucket);
      throw new HttpException('Office AI rate limit exceeded. Try again in a minute.', 429);
    }
    bucket.push(now);
    this.rateBuckets.set(key, bucket);
    if (this.rateBuckets.size > 10_000) {
      for (const [k, v] of this.rateBuckets) {
        if (!v.length || now - v[v.length - 1]! >= windowMs) this.rateBuckets.delete(k);
      }
    }
  }

  /**
   * Audit via AuditService when wired, else the same prisma auditLog write the
   * rest of the codebase uses. Metadata carries action/mode/length/hash only —
   * never prompt or document content. Audit failures never break the request.
   */
  private async recordAudit(
    user: AccessTokenPayload,
    action: OfficeAiAction,
    fileId: string | null,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    const entry = {
      orgId: user.org_id,
      actorId: user.sub,
      action: 'OFFICE_AI_ASSISTANT',
      resourceType: fileId ? 'FILE' : 'ORGANIZATION',
      resourceId: fileId ?? user.org_id,
      metadata: { officeAi: true, officeAction: action, ...metadata },
    };
    try {
      if (this.audit) await this.audit.record(entry);
      else await this.prisma.auditLog.create({ data: entry as never });
    } catch {
      /* audit failures must never break Office AI */
    }
  }

  private async callProvider(
    config: Extract<OfficeAiProviderConfig, { configured: true }>,
    action: OfficeAiAction,
    parts: { input: string; prompt: string; context: string; language: string; targetLanguage: string; tone: string },
  ): Promise<{ text: string; usage: OfficeAiProviderResponse['usage'] }> {
    const parsedTimeout = Number(process.env.AI_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0
      ? Math.min(120_000, Math.max(1_000, Math.floor(parsedTimeout)))
      : 30_000;

    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages: buildOfficeAiMessages(action, parts),
          temperature: 0.4,
        }),
      });
    } catch (error) {
      // Never surface the provider error body or the key.
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new HttpException('Office AI provider timed out. Try again shortly.', 504);
      }
      throw new HttpException('Office AI provider could not be reached.', 502);
    }

    if (!response.ok) {
      // Drain without reading content into logs/errors.
      await response.text().catch(() => undefined);
      if (response.status === 429) {
        throw new HttpException('Office AI provider rate limit reached. Try again shortly.', 429);
      }
      if (response.status === 401 || response.status === 403) {
        throw new HttpException('Office AI provider authentication failed. Check the server AI configuration.', 502);
      }
      throw new HttpException('Office AI provider request failed.', 502);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new HttpException('Office AI provider returned an invalid response.', 502);
    }
    const root = payload && typeof payload === 'object' ? (payload as Record<string, any>) : {};
    const choice = Array.isArray(root.choices) ? root.choices[0] : null;
    const content = choice?.message?.content;
    const text = typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((part: any) => (typeof part?.text === 'string' ? part.text : '')).join('')
        : '';
    if (!text.trim()) {
      throw new HttpException('Office AI provider returned an empty response.', 502);
    }
    const usage = root.usage && typeof root.usage === 'object'
      ? {
          promptTokens: Number.isFinite(Number(root.usage.prompt_tokens)) ? Number(root.usage.prompt_tokens) : null,
          completionTokens: Number.isFinite(Number(root.usage.completion_tokens)) ? Number(root.usage.completion_tokens) : null,
          totalTokens: Number.isFinite(Number(root.usage.total_tokens)) ? Number(root.usage.total_tokens) : null,
        }
      : null;
    return { text: text.trim().slice(0, OFFICE_AI_CAPS.output), usage };
  }

  async fileInsights(user: AccessTokenPayload, fileId: string): Promise<AiInsight> {
    const state = await this.office.open(user, fileId);
    const file = await this.prisma.file.findFirst({ where: { id: fileId, orgId: user.org_id, deletedAt: null }, select: { id: true, name: true } });
    if (!file) throw new NotFoundException('File not found');

    const parts = collectText(state.content);
    const text = parts.join(' ').slice(0, 30000);
    const sents = sentences(text);
    const pointCandidates = parts.filter((p) => p.length >= 25).slice(0, 12);
    const keyPoints = (pointCandidates.length ? pointCandidates : sents).slice(0, 6);
    const summary = sents.length ? sents.slice(0, 3).join(' ') : (text || 'The document does not contain enough textual content for a local summary.');
    const baseTitle = file.name.replace(/\.[^.]+$/, '').trim();
    const suggestedTitle = baseTitle || (keyPoints[0]?.slice(0, 80) ?? 'Untitled document');

    return {
      engine: 'IMKAN_LOCAL_INSIGHTS_V1',
      file: { id: file.id, name: file.name, type: state.type },
      summary: summary.slice(0, 1200),
      keyPoints,
      actionItems: actionItems(sents),
      suggestedTitle,
      suggestedTags: tags(text),
      stats: { characters: text.length, words: words(text).length, sentences: sents.length },
      limitations: [
        'This phase uses an on-server deterministic insight engine; document content is not sent to a paid external AI provider.',
        'It does not claim generative reasoning, factual verification, OCR, or semantic understanding beyond the extracted Office document text.',
      ],
    };
  }
}
