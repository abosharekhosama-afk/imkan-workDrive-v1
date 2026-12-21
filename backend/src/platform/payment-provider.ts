import { ServiceUnavailableException } from '@nestjs/common';
import {
  normalizePaymentEvent,
  verifyWebhookHmac,
  type NormalizedPaymentEvent,
} from './platform-ops-logic';

/**
 * Switchable payment-gateway interface (plan §8). No provider is chosen
 * or invented here: until the owner picks one and supplies its keys via
 * environment variables, the registry returns the disabled provider and
 * every gateway write fails honestly with PAYMENT_PROVIDER_NOT_CONFIGURED.
 * Manual bank-transfer activation remains the launch path.
 *
 * A concrete provider implements this interface (hosted checkout — card
 * data never touches our DB), verifies its own webhook signature, and
 * maps payloads onto NormalizedPaymentEvent. Activation depends on the
 * signed webhook, never on the browser returning.
 */
export interface PaymentProvider {
  readonly code: string;
  configured(): boolean;
  createCheckoutSession(input: {
    orgId: string;
    subscriptionId?: string | null;
    invoiceId?: string | null;
    amountMinor: number;
    currency: string;
    description: string;
    successUrl?: string;
    cancelUrl?: string;
  }): Promise<{ checkoutUrl: string; providerRef: string }>;
  refund(input: {
    paymentProviderRef: string;
    amountMinor: number;
    currency: string;
    reason: string;
  }): Promise<{ providerRef: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED' }>;
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, unknown>): boolean;
  parseWebhookEvent(payload: unknown): NormalizedPaymentEvent;
}

export const PAYMENT_NOT_CONFIGURED_CODE = 'PAYMENT_PROVIDER_NOT_CONFIGURED';

export class DisabledPaymentProvider implements PaymentProvider {
  readonly code = 'disabled';
  constructor(private readonly reason: string) {}
  configured(): boolean {
    return false;
  }
  private fail(): never {
    throw new ServiceUnavailableException({
      code: PAYMENT_NOT_CONFIGURED_CODE,
      message: `Online payment gateway is not configured (${this.reason}). Manual bank transfer remains available.`,
    });
  }
  async createCheckoutSession(): Promise<never> {
    return this.fail();
  }
  async refund(): Promise<never> {
    return this.fail();
  }
  verifyWebhookSignature(): boolean {
    return false;
  }
  parseWebhookEvent(payload: unknown): NormalizedPaymentEvent {
    return normalizePaymentEvent(payload);
  }
}

/**
 * Generic HMAC provider shell: when the owner sets PAYMENT_PROVIDER to a
 * concrete code plus PAYMENT_WEBHOOK_SECRET, webhook signature checks and
 * event normalization work immediately; checkout/refund still require
 * that provider's API implementation + keys and stay disabled until then
 * (never faked).
 */
export class GenericHmacPaymentProvider implements PaymentProvider {
  constructor(
    readonly code: string,
    private readonly webhookSecret: string | null,
  ) {}
  configured(): boolean {
    return Boolean(this.webhookSecret);
  }
  private fail(): never {
    throw new ServiceUnavailableException({
      code: PAYMENT_NOT_CONFIGURED_CODE,
      message: `Payment provider "${this.code}" has no API implementation/keys configured yet.`,
    });
  }
  async createCheckoutSession(): Promise<never> {
    return this.fail();
  }
  async refund(): Promise<never> {
    return this.fail();
  }
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, unknown>): boolean {
    const header =
      headers['x-webhook-signature'] ??
      headers['x-signature'] ??
      headers['stripe-signature'] ??
      headers['signature'];
    return verifyWebhookHmac({
      rawBody,
      signatureHeader: typeof header === 'string' ? header : null,
      secret: this.webhookSecret,
    });
  }
  parseWebhookEvent(payload: unknown): NormalizedPaymentEvent {
    return normalizePaymentEvent(payload);
  }
}

export type GatewayStatus = {
  configured: boolean;
  provider: string | null;
  mode: 'disabled' | 'webhook-only' | 'live';
  status: string;
  webhookSecretConfigured: boolean;
  apiKeysConfigured: boolean;
};

export function resolvePaymentProvider(env: Record<string, string | undefined>): {
  provider: PaymentProvider;
  status: GatewayStatus;
} {
  const code = (env.PAYMENT_PROVIDER ?? '').trim().toLowerCase();
  const webhookSecret = env.PAYMENT_WEBHOOK_SECRET?.trim() || null;
  const apiKey = env.PAYMENT_PROVIDER_API_KEY?.trim() || null;
  if (!code) {
    return {
      provider: new DisabledPaymentProvider('PAYMENT_PROVIDER is not set'),
      status: {
        configured: false,
        provider: null,
        mode: 'disabled',
        status: 'DISABLED_NOT_CONFIGURED',
        webhookSecretConfigured: Boolean(webhookSecret),
        apiKeysConfigured: Boolean(apiKey),
      },
    };
  }
  const provider = new GenericHmacPaymentProvider(code, webhookSecret);
  return {
    provider,
    status: {
      // Checkout/refund need the concrete provider implementation; a
      // webhook secret alone is "webhook-only", not live charging.
      configured: false,
      provider: code,
      mode: webhookSecret ? 'webhook-only' : 'disabled',
      status: webhookSecret ? 'WEBHOOK_ONLY_API_NOT_CONFIGURED' : 'DISABLED_NOT_CONFIGURED',
      webhookSecretConfigured: Boolean(webhookSecret),
      apiKeysConfigured: Boolean(apiKey),
    },
  };
}
