/**
 * Office AI assistant core: action catalogue, provider resolution from the
 * environment, and prompt construction. Kept separate from AiService so the
 * provider rules (https-only, key handling, local-mode reasons) are unit
 * testable without Nest/Prisma.
 *
 * The API key is only ever read here and handed to the caller for the
 * Authorization header; it is never logged or returned to clients.
 */

export const OFFICE_AI_ACTIONS = [
  'writer.rewrite',
  'writer.summarise',
  'writer.expand',
  'writer.translate',
  'writer.draft',
  'writer.grammar',
  'sheet.ask',
  'sheet.formula',
  'sheet.insights',
  'show.outline',
  'show.notes',
  'show.summarise',
  'show.layout',
] as const;
export type OfficeAiAction = (typeof OFFICE_AI_ACTIONS)[number];

export type OfficeAiRequest = {
  action?: unknown;
  /** Main text to work on (selection / document excerpt / slide text). */
  input?: unknown;
  /** Alias for input. */
  text?: unknown;
  /** Alias for input (editor selection). */
  selection?: unknown;
  /** Free-form instruction / question / drafting brief. */
  prompt?: unknown;
  /** Supporting context (e.g. sheet values as TSV/CSV, neighbouring slides). */
  context?: unknown;
  fileId?: unknown;
  language?: unknown;
  targetLanguage?: unknown;
  tone?: unknown;
  options?: { language?: unknown; targetLanguage?: unknown; tone?: unknown } | null;
};

export type OfficeAiLocalResponse = {
  mode: 'local';
  generative: false;
  action: OfficeAiAction;
  reason: 'provider_not_configured' | 'provider_disabled' | 'provider_misconfigured';
  setupNote: string;
};

export type OfficeAiProviderResponse = {
  mode: 'provider';
  generative: true;
  action: OfficeAiAction;
  model: string;
  result: { text: string };
  /** Convenience alias of result.text for simple clients. */
  text: string;
  usage: { promptTokens: number | null; completionTokens: number | null; totalTokens: number | null } | null;
};

export type OfficeAiStatus = {
  mode: 'provider' | 'local';
  providerConfigured: boolean;
  provider: string | null;
  model: string | null;
  generative: boolean;
  actions: readonly OfficeAiAction[];
};

/** Input caps (characters). Oversized requests are rejected, never truncated silently. */
export const OFFICE_AI_CAPS = {
  input: 16_000,
  prompt: 4_000,
  context: 16_000,
  total: 24_000,
  output: 20_000,
} as const;

export const OFFICE_AI_SETUP_NOTE =
  'Generative Office AI is not configured on this server. Set AI_PROVIDER, AI_API_KEY and AI_MODEL ' +
  '(and optionally AI_BASE_URL for an OpenAI-compatible endpoint) in the backend environment to enable it. ' +
  'Until then the client runs its local deterministic mode; no generated text is produced server-side.';

export type OfficeAiProviderConfig =
  | { configured: true; provider: string; apiKey: string; model: string; baseUrl: string }
  | { configured: false; reason: OfficeAiLocalResponse['reason']; provider: string | null; model: string | null };

function envValue(env: NodeJS.ProcessEnv, key: string): string {
  return typeof env[key] === 'string' ? env[key]!.trim() : '';
}

/**
 * Resolve the generative provider from the environment.
 * AI_PROVIDER: 'openai' | 'openai-compatible' | 'custom' enable the provider;
 * 'local' | 'none' | 'off' | 'disabled' force local mode. When AI_PROVIDER is
 * unset the provider is enabled iff AI_API_KEY and AI_MODEL are both present.
 * AI_BASE_URL must be https (plain http only for a localhost dev endpoint
 * outside production) and must not embed credentials.
 */
export function resolveOfficeAiProvider(env: NodeJS.ProcessEnv = process.env): OfficeAiProviderConfig {
  const providerRaw = envValue(env, 'AI_PROVIDER').toLowerCase();
  const apiKey = envValue(env, 'AI_API_KEY');
  const model = envValue(env, 'AI_MODEL');
  const baseUrlRaw = envValue(env, 'AI_BASE_URL');

  if (['local', 'none', 'off', 'disabled'].includes(providerRaw)) {
    return { configured: false, reason: 'provider_disabled', provider: null, model: model || null };
  }
  const provider = providerRaw || (apiKey && model ? 'openai-compatible' : '');
  if (!provider || !apiKey || !model) {
    return { configured: false, reason: 'provider_not_configured', provider: provider || null, model: model || null };
  }
  if (!['openai', 'openai-compatible', 'custom'].includes(provider)) {
    return { configured: false, reason: 'provider_misconfigured', provider, model };
  }

  const baseUrl = (baseUrlRaw || 'https://api.openai.com/v1').replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return { configured: false, reason: 'provider_misconfigured', provider, model };
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const httpsOk = url.protocol === 'https:';
  const localDevOk = url.protocol === 'http:' && isLocalhost && env.NODE_ENV !== 'production';
  if ((!httpsOk && !localDevOk) || url.username || url.password) {
    return { configured: false, reason: 'provider_misconfigured', provider, model };
  }
  return { configured: true, provider, apiKey, model, baseUrl };
}

const ACTION_INSTRUCTIONS: Record<OfficeAiAction, string> = {
  'writer.rewrite': 'Rewrite the text, preserving its meaning, facts and language unless a target language is given. Return only the rewritten text.',
  'writer.summarise': 'Summarise the text faithfully and concisely. Return only the summary.',
  'writer.expand': 'Expand the text with relevant detail while keeping its tone and facts. Return only the expanded text.',
  'writer.translate': 'Translate the text into the target language (or the language named in the instruction). Return only the translation.',
  'writer.draft': 'Draft the requested document text from the brief. Return only the drafted text.',
  'writer.grammar': 'Correct grammar, spelling and punctuation without changing meaning or tone. Return only the corrected text.',
  'sheet.ask': 'Answer the question about the spreadsheet data provided. Be precise and cite cell references when they are present in the data.',
  'sheet.formula': 'Write a single spreadsheet formula for the request. Return only the formula, starting with = and with no explanation or code fences.',
  'sheet.insights': 'Analyse the spreadsheet data provided and list the most important insights, trends and anomalies as short bullet points.',
  'show.outline': 'Create a presentation outline (slide titles with brief bullet points) from the topic or text provided. Return only the outline.',
  'show.notes': 'Write speaker notes for the slide content provided. Return only the notes.',
  'show.summarise': 'Summarise the presentation content provided faithfully and concisely. Return only the summary.',
  'show.layout': 'Suggest a concrete slide layout (structure, element placement and hierarchy) for the slide content provided. Return only the layout suggestion.',
};

export function buildOfficeAiMessages(
  action: OfficeAiAction,
  parts: { input: string; prompt: string; context: string; language: string; targetLanguage: string; tone: string },
): Array<{ role: 'system' | 'user'; content: string }> {
  const system = [
    'You are the IMKAN Office AI assistant inside a document, spreadsheet and presentation editor.',
    ACTION_INSTRUCTIONS[action],
    parts.targetLanguage ? `Target language: ${parts.targetLanguage}.` : '',
    parts.language ? `Respond in: ${parts.language}.` : '',
    parts.tone ? `Tone: ${parts.tone}.` : '',
    'Do not invent facts that are not in the provided material.',
  ]
    .filter(Boolean)
    .join(' ');
  const userContent = [
    parts.prompt ? `Instruction:\n${parts.prompt}` : '',
    parts.input ? `Text:\n${parts.input}` : '',
    parts.context ? `Context:\n${parts.context}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: userContent },
  ];
}
