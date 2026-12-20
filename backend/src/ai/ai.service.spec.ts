// Prisma client is not generated in this environment; same stub the office
// deep specs use. All Prisma access in these specs is mocked per-test.
jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import { AiService, OFFICE_AI_ACTIONS, OFFICE_AI_CAPS, resolveOfficeAiProvider } from './ai.service';

const user: any = { sub: 'user-1', org_id: 'org-1', email: 'a@example.com', role: 'MEMBER' };
const SECRET = 'sk-test-secret-value-do-not-leak';
const AI_ENV_KEYS = ['AI_PROVIDER', 'AI_API_KEY', 'AI_MODEL', 'AI_BASE_URL', 'AI_RATE_LIMIT_PER_MINUTE', 'AI_TIMEOUT_MS'];

function makeService(overrides: { canRead?: boolean; file?: any } = {}) {
  const audit = { record: jest.fn().mockResolvedValue({}) };
  const prisma: any = {
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    file: {
      findFirst: jest.fn().mockResolvedValue(
        overrides.file === undefined
          ? { id: 'file-1', orgId: 'org-1', ownerId: 'user-1', folder: null }
          : overrides.file,
      ),
    },
  };
  const office: any = { open: jest.fn() };
  const permissions: any = { canRead: jest.fn().mockReturnValue(overrides.canRead ?? true) };
  const service = new AiService(prisma, office, permissions, audit as any);
  return { service, audit, prisma, office, permissions };
}

function configureProvider() {
  process.env.AI_PROVIDER = 'openai-compatible';
  process.env.AI_API_KEY = SECRET;
  process.env.AI_MODEL = 'test-model-1';
  process.env.AI_BASE_URL = 'https://ai.example.com/v1';
}

describe('AiService Office AI assistant', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const originalFetch = global.fetch;

  beforeEach(() => {
    for (const key of AI_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    global.fetch = jest.fn() as any;
  });

  afterEach(() => {
    for (const key of AI_ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('exposes a deterministic local insight engine contract', () => {
    expect(new AiService({} as any, {} as any)).toBeDefined();
  });

  it('supports the full Writer/Sheet/Show action catalogue', () => {
    expect(OFFICE_AI_ACTIONS).toEqual([
      'writer.rewrite', 'writer.summarise', 'writer.expand', 'writer.translate', 'writer.draft', 'writer.grammar',
      'sheet.ask', 'sheet.formula', 'sheet.insights',
      'show.outline', 'show.notes', 'show.summarise', 'show.layout',
    ]);
  });

  it('returns structured local mode with no fake text when no provider is configured', async () => {
    const { service, audit } = makeService();
    const result: any = await service.officeAssistant(user, { action: 'writer.rewrite', input: 'hello world' });
    expect(result).toMatchObject({ mode: 'local', generative: false, action: 'writer.rewrite', reason: 'provider_not_configured' });
    expect(result.setupNote).toContain('AI_API_KEY');
    expect(result.text).toBeUndefined();
    expect(result.result).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();
    // Audit carries length/hash only, never the prompt content.
    expect(audit.record).toHaveBeenCalledTimes(1);
    const entry = audit.record.mock.calls[0][0];
    expect(entry).toMatchObject({ orgId: 'org-1', actorId: 'user-1', action: 'OFFICE_AI_ASSISTANT' });
    expect(JSON.stringify(entry)).not.toContain('hello world');
    expect(entry.metadata.inputLength).toBe('hello world'.length);
    expect(entry.metadata.inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('status reports mode/model only and never the key or base URL', () => {
    const { service } = makeService();
    expect(service.officeStatus()).toMatchObject({ mode: 'local', providerConfigured: false, model: null, generative: false });
    configureProvider();
    const status = service.officeStatus();
    expect(status).toMatchObject({ mode: 'provider', providerConfigured: true, provider: 'openai-compatible', model: 'test-model-1', generative: true });
    expect(JSON.stringify(status)).not.toContain(SECRET);
    expect(JSON.stringify(status)).not.toContain('ai.example.com');
  });

  it('calls the OpenAI-compatible provider and returns generated text without leaking the key', async () => {
    configureProvider();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'Rewritten text.' } }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }),
      text: async () => '',
    });
    const { service, audit } = makeService();
    const result: any = await service.officeAssistant(user, { action: 'writer.rewrite', input: 'original text', fileId: 'file-1' });
    expect(result).toMatchObject({
      mode: 'provider', generative: true, action: 'writer.rewrite', model: 'test-model-1',
      result: { text: 'Rewritten text.' }, text: 'Rewritten text.',
      usage: { promptTokens: 10, completionTokens: 4, totalTokens: 14 },
    });
    expect(JSON.stringify(result)).not.toContain(SECRET);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://ai.example.com/v1/chat/completions');
    expect(init.headers.authorization).toBe(`Bearer ${SECRET}`);
    const payload = JSON.parse(init.body);
    expect(payload.model).toBe('test-model-1');
    expect(payload.messages[1].content).toContain('original text');
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(SECRET);
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain('original text');
  });

  it('maps provider errors without leaking the key or provider body', async () => {
    configureProvider();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
      text: async () => `upstream exploded with key ${SECRET}`,
    });
    const { service } = makeService();
    await expect(service.officeAssistant(user, { action: 'sheet.ask', prompt: 'total?', context: 'A1\t2' }))
      .rejects.toMatchObject({ status: 502 });
    try {
      await service.officeAssistant(user, { action: 'sheet.ask', prompt: 'total?', context: 'A1\t2' });
      throw new Error('should have thrown');
    } catch (error: any) {
      expect(String(error.message)).not.toContain(SECRET);
      expect(String(error.message)).not.toContain('upstream exploded');
    }
  });

  it('treats a non-https base URL as misconfigured local mode and never calls it', async () => {
    configureProvider();
    process.env.AI_BASE_URL = 'http://ai.example.com/v1';
    expect(resolveOfficeAiProvider()).toMatchObject({ configured: false, reason: 'provider_misconfigured' });
    const { service } = makeService();
    const result: any = await service.officeAssistant(user, { action: 'show.outline', prompt: 'Q3 results' });
    expect(result).toMatchObject({ mode: 'local', generative: false, reason: 'provider_misconfigured' });
    expect(global.fetch).not.toHaveBeenCalled();
    // Localhost http is allowed for dev outside production.
    process.env.AI_BASE_URL = 'http://localhost:11434/v1';
    expect(resolveOfficeAiProvider({ ...process.env, NODE_ENV: 'development' })).toMatchObject({ configured: true });
    expect(resolveOfficeAiProvider({ ...process.env, NODE_ENV: 'production' })).toMatchObject({ configured: false });
  });

  it('enforces the per-user rate limit', async () => {
    process.env.AI_RATE_LIMIT_PER_MINUTE = '2';
    const { service } = makeService();
    await service.officeAssistant(user, { action: 'writer.grammar', input: 'one' });
    await service.officeAssistant(user, { action: 'writer.grammar', input: 'two' });
    await expect(service.officeAssistant(user, { action: 'writer.grammar', input: 'three' }))
      .rejects.toMatchObject({ status: 429 });
    // A different user in the same org is not limited by the first user's bucket.
    await expect(service.officeAssistant({ ...user, sub: 'user-2' }, { action: 'writer.grammar', input: 'ok' }))
      .resolves.toMatchObject({ mode: 'local' });
  });

  it('rejects oversized input with 413 instead of truncating', async () => {
    const { service } = makeService();
    await expect(service.officeAssistant(user, { action: 'writer.summarise', input: 'x'.repeat(OFFICE_AI_CAPS.input + 1) }))
      .rejects.toMatchObject({ status: 413 });
    await expect(service.officeAssistant(user, { action: 'writer.draft', prompt: 'x'.repeat(OFFICE_AI_CAPS.prompt + 1) }))
      .rejects.toMatchObject({ status: 413 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects unknown actions and empty requests', async () => {
    const { service } = makeService();
    await expect(service.officeAssistant(user, { action: 'writer.poem', input: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(service.officeAssistant(user, { action: 'writer.rewrite' })).rejects.toMatchObject({ status: 400 });
  });

  it('checks file access in the caller tenant before any provider call', async () => {
    configureProvider();
    const denied = makeService({ canRead: false });
    await expect(denied.service.officeAssistant(user, { action: 'writer.rewrite', input: 'x', fileId: 'file-1' }))
      .rejects.toMatchObject({ status: 403 });
    expect(denied.prisma.file.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 'file-1', orgId: 'org-1' }) }),
    );
    const missing = makeService({ file: null });
    await expect(missing.service.officeAssistant(user, { action: 'writer.rewrite', input: 'x', fileId: 'nope' }))
      .rejects.toMatchObject({ status: 404 });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
