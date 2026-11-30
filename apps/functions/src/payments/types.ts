/**
 * Payment Abstraction Layer — Types (PR-09)
 *
 * These types mirror the schemas in @hi/shared (PaymentDoc, WebhookEventDoc)
 * but are kept inline to avoid cross-package module issues in Cloud Functions.
 */

import type { BillingAddress } from "../sayhi/billingAddress";

// --- Payment Provider Enum ---

export const PAYMENT_PROVIDERS = [
  "stripe",
  "quickbooks_link",
  "quickbooks_invoice",
  "quickbooks_payments",
] as const;

export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "refunded", "partially_refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_PURPOSES = ["membership", "event", "rfx", "booking", "referral", "bookstore", "other"] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

// --- Payment Provider Interface ---

export interface CheckoutSessionInput {
  uid: string;
  amount: number;
  currency: string;
  purpose: PaymentPurpose;
  purposeRefId?: string;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
  mode?: "subscription" | "payment";
  lineItemLabel?: string; // For ad-hoc one-time payments
  /**
   * One-time payments only: itemized inline price_data lines (no Stripe
   * products or prices are created in the catalog). Must sum to `amount`;
   * replaces the single lineItemLabel line. Metadata goes on each line's
   * product_data so receipts and reports can itemize components.
   */
  itemizedLines?: Array<{ label: string; amount: number; metadata?: Record<string, string> }>;
  /** Ask Stripe Checkout for the billing address (SayHi step 6). */
  collectBillingAddress?: boolean;
  /** Extra recurring prices (virtual address add-on, off by default). */
  extraLineItems?: Array<{ price: string; quantity: number }>;
  optionalItems?: Array<{ price: string; quantity: number }>;
  /**
   * One-time payments only: keep the card on the Stripe customer so later
   * extra time can be charged to it (SAYHI_FLOW_ENABLED, off by default).
   */
  saveCardForLaterCharges?: boolean;
}

export interface CheckoutSessionResult {
  sessionId: string;
  url: string;
  provider: PaymentProviderName;
}

export interface WebhookResult {
  eventId: string;
  action:
    | "payment_succeeded"
    | "payment_failed"
    | "subscription_invoice_paid"
    | "subscription_invoice_failed"
    | "subscription_updated"
    | "refund"
    | "unknown";
  paymentId?: string;
  status?: PaymentStatus;
  metadata?: Record<string, string>;
  /** Present for action "refund": the charge's refund state read from Stripe. */
  refund?: StripeRefundSnapshot;
  /** checkout.session.completed: the billing address the customer entered. */
  billingAddress?: BillingAddress | null;
}

/** One Stripe refund on a charge. */
export interface StripeRefundLine {
  id: string;
  amountCents: number;
  /** pending | requires_action | succeeded | failed | canceled */
  status: string;
  createdMs: number;
}

/**
 * The current refund state of one Stripe charge, read from the Stripe API
 * when a refund event arrives (so out-of-order events converge on the same
 * state). Holds IDs and amounts only, never names, emails or card numbers
 * beyond the last four digits Stripe exposes.
 */
export interface StripeRefundSnapshot {
  /** The refund the event was about. */
  refundId: string;
  chargeId: string;
  paymentIntentId: string;
  customerId: string;
  currency: string;
  /** Captured amount of the charge. */
  amountCents: number;
  /** Total refunded on the charge (failed/canceled refunds excluded by Stripe). */
  amountRefundedCents: number;
  refunds: StripeRefundLine[];
  cardLast4?: string;
  cardBrand?: string;
  /** Ledger payments/{id} from charge or PaymentIntent metadata, when set. */
  paymentId?: string;
  /** Subscription invoice this charge paid, when it paid one. */
  invoiceId?: string;
  billingReason?: string;
  subscriptionId?: string;
  uid?: string;
  plan?: string;
}

/**
 * Abstract interface that every payment provider adapter must implement.
 * PR-10 implements StripeProvider, PR-11+ implement QuickBooks variants.
 */
export interface PaymentProvider {
  /** Unique provider identifier */
  readonly name: PaymentProviderName;

  /**
   * Create a checkout session (or payment link) and return a URL
   * the frontend can redirect the user to.
   */
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;

  /**
   * Parse and handle an incoming webhook from the provider.
   * Returns a structured result that the generic handler uses to
   * update the payments/{paymentId} doc.
   */
  handleWebhook(rawBody: Buffer, headers: Record<string, string>): Promise<WebhookResult>;

  /**
   * Reconcile the status of a payment by querying the provider API.
   * Useful for manual reconciliation or scheduled polling (QB invoices).
   */
  reconcileStatus(providerRefs: Record<string, string>): Promise<PaymentStatus>;
}

// --- PaymentDoc shape (mirrors @hi/shared) ---

export interface PaymentDocData {
  id: string;
  uid: string;
  orgId?: string;
  provider: PaymentProviderName;
  amount: number;
  currency: string;
  purpose: PaymentPurpose;
  purposeRefId?: string;
  status: PaymentStatus;
  providerRefs?: Record<string, string>;
  accountingRefs?: Record<string, string>;
  /** Cents refunded on the Stripe charge (refund webhook). */
  amountRefunded?: number;
  refundedAt?: number;
  stripeRefundIds?: string[];
  createdAt: number;
  updatedAt?: number;
}

// --- WebhookEventDoc shape (mirrors @hi/shared) ---

export type WebhookEventStatus = "processing" | "success" | "failed";

export interface WebhookEventDocData {
  eventId: string;
  provider: string;
  /** First time this event was claimed (kept for older readers). */
  processedAt: number;
  /** "success" or "error: ..."; written when an attempt finishes. */
  result?: string;
  /** Lease-based status (stripe_webhook). Older docs have no status. */
  status?: WebhookEventStatus;
  /** Number of processing attempts started. */
  attempts?: number;
  /** While status is "processing": when another delivery may take over. */
  leaseExpiresAt?: number | null;
  /** Random token of the attempt that holds the lease. */
  leaseToken?: string | null;
  startedAt?: number;
  completedAt?: number;
  failedAt?: number;
  lastError?: string;
}
