import { beforeEach, describe, expect, it, vi } from "vitest";

const created = vi.hoisted(() => [] as Array<Record<string, any>>);

vi.mock("stripe", () => {
  class FakeStripe {
    checkout = {
      sessions: {
        create: async (params: Record<string, any>) => {
          created.push(params);
          return { id: "cs_test_fake", url: "https://checkout.stripe.com/c/pay/cs_test_fake" };
        },
      },
    };
  }
  return { default: FakeStripe };
});

import { StripeProvider } from "../../apps/functions/src/payments/stripeProvider";
import {
  EMPTY_SEAT_MAP_PRICING_CONFIG,
  priceSeatMapBooking,
  seatMapReceiptLines,
} from "../../apps/functions/src/payments/seatMapPricing";

const base = {
  uid: "guest:hold_1",
  currency: "usd",
  purpose: "booking" as const,
  purposeRefId: "hold_1",
  successUrl: "https://example.test/book/complete",
  cancelUrl: "https://example.test/book",
  mode: "payment" as const,
  metadata: { paymentId: "pay_1" },
};

describe("seat-map itemized Stripe Checkout", () => {
  beforeEach(() => {
    created.length = 0;
  });

  it("sends one inline price_data line per component with metadata, and no catalog prices", async () => {
    const price = priceSeatMapBooking({
      resourceId: "seat-5",
      duration: "morning",
      dates: ["2026-12-01"],
      config: {
        ...EMPTY_SEAT_MAP_PRICING_CONFIG,
        demandPremiums: [
          { id: "rush", name: "Rush", startDate: "2026-12-01", endDate: "2026-12-01", kind: "percent", percent: 20, active: true },
        ],
      },
    });
    const lines = seatMapReceiptLines(price);
    const provider = new StripeProvider("sk_test_fake", "whsec_fake");
    await provider.createCheckoutSession({
      ...base,
      amount: price.totalCents,
      lineItemLabel: "Equipped seat · Morning",
      itemizedLines: lines.map((line) => ({
        label: line.label,
        amount: line.cents,
        metadata: { component: line.component, tier: line.tierId, date: line.date },
      })),
    });
    const items = created[0].line_items;
    expect(items).toEqual([
      {
        price_data: {
          currency: "usd",
          product_data: { name: "Equipped · Half day · Tue Dec 1", metadata: { component: "tier", tier: "equipped", date: "2026-12-01" } },
          unit_amount: 4900,
        },
        quantity: 1,
      },
      {
        price_data: {
          currency: "usd",
          product_data: { name: "High-demand day · Tue Dec 1", metadata: { component: "premium", tier: "equipped", date: "2026-12-01" } },
          unit_amount: 980,
        },
        quantity: 1,
      },
    ]);
    expect(items.every((item: Record<string, any>) => !item.price)).toBe(true);
    expect(price.totalCents).toBe(5880);
  });

  it("refuses lines that do not add up to the amount", async () => {
    const provider = new StripeProvider("sk_test_fake", "whsec_fake");
    await expect(provider.createCheckoutSession({
      ...base,
      amount: 5000,
      itemizedLines: [{ label: "Basic · Full day · Tue Dec 1", amount: 4900 }],
    })).rejects.toThrow(/do not match/);
    expect(created).toHaveLength(0);
  });

  it("keeps the single line for existing checkouts", async () => {
    const provider = new StripeProvider("sk_test_fake", "whsec_fake");
    await provider.createCheckoutSession({ ...base, amount: 2900, lineItemLabel: "Basic seat · Morning" });
    expect(created[0].line_items).toEqual([
      { price_data: { currency: "usd", product_data: { name: "Basic seat · Morning" }, unit_amount: 2900 }, quantity: 1 },
    ]);
  });
});
