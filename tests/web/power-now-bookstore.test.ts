import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BOOKSTORE_CATALOG_SEED,
  BOOKSTORE_CATALOG_SEED_IDS,
  POWER_NOW_AMAZON_URLS,
  POWER_NOW_CLARITY_ID,
  POWER_NOW_START_QUICKER_ID,
  affiliateCtaLabel,
  bookFormatNote,
  frontDeskOrderCopy,
  mergeBookstoreCatalog,
} from "../../apps/web/src/lib/bookstoreCatalog";
import { STATIC_BOOKSTORE_IDS } from "../../apps/web/src/app/bookstore/staticBookIds";
import type { BookDoc } from "../../packages/shared/src/index";

function source(path: string) {
  return readFileSync(path, "utf8");
}

describe("Power NOW bookstore catalog", () => {
  it("seeds both series titles with Jonathan Holman, local covers, and clean Amazon links", () => {
    expect(BOOKSTORE_CATALOG_SEED).toHaveLength(2);

    const clarity = BOOKSTORE_CATALOG_SEED.find((book) => book.id === POWER_NOW_CLARITY_ID);
    const start = BOOKSTORE_CATALOG_SEED.find((book) => book.id === POWER_NOW_START_QUICKER_ID);
    if (!clarity || !start) throw new Error("Missing Power NOW catalog titles");

    expect(clarity.title).toBe('Clarity Creates Speed: Know what actually deserves your "NOW."');
    expect(start.title).toBe('Start Quicker: Move from "I should" to "I did."');
    expect(clarity.author).toBe("Jonathan Holman");
    expect(start.author).toBe("Jonathan Holman");
    expect(clarity.seriesTitle).toBe("Power NOW");
    expect(start.seriesTitle).toBe("Power NOW");
    expect(clarity.seriesOrder).toBe(1);
    expect(start.seriesOrder).toBe(2);

    expect(clarity.affiliateUrl).toBe(POWER_NOW_AMAZON_URLS.clarityCreatesSpeed);
    expect(start.affiliateUrl).toBe(POWER_NOW_AMAZON_URLS.startQuicker);
    expect(clarity.affiliateUrl).toBe("https://www.amazon.com/dp/B0H3PJ8GT8");
    expect(start.affiliateUrl).toBe("https://www.amazon.com/dp/B0HKBJ976G");
    expect(clarity.affiliateNetwork).toBe("amazon");
    expect(start.affiliateNetwork).toBe("amazon");

    expect(clarity.salesChannel).toBe("affiliate");
    expect(start.salesChannel).toBe("affiliate");
    expect(clarity.priceCents).toBe(1299);
    expect(start.priceCents).toBe(1299);
    expect(clarity.stripePriceId).toBeUndefined();
    expect(start.stripePriceId).toBeUndefined();
    expect(clarity.inPersonOrder).toBe("front_desk");
    expect(start.inPersonOrder).toBe("front_desk");
    expect(clarity.published).toBe(true);
    expect(start.published).toBe(true);

    expect(existsSync("apps/web/public/bookstore/covers/clarity-creates-speed.jpg")).toBe(true);
    expect(existsSync("apps/web/public/bookstore/covers/start-quicker.jpg")).toBe(true);
    expect(clarity.coverImageUrl).toBe("/bookstore/covers/clarity-creates-speed.jpg");
    expect(start.coverImageUrl).toBe("/bookstore/covers/start-quicker.jpg");
    expect(clarity.coverImageUrl).not.toMatch(/amazon\.com|media-amazon/);
    expect(start.coverImageUrl).not.toMatch(/amazon\.com|media-amazon/);
  });

  it("records confirmed Amazon formats only, without inventing a Start Quicker paperback", () => {
    expect(bookFormatNote({ id: POWER_NOW_CLARITY_ID } as BookDoc)).toBe(
      "Paperback and Kindle, $12.99 on Amazon.",
    );
    expect(bookFormatNote({ id: POWER_NOW_START_QUICKER_ID } as BookDoc)).toBe(
      "Kindle, $12.99 on Amazon.",
    );
    expect(bookFormatNote({ id: POWER_NOW_START_QUICKER_ID } as BookDoc)).not.toMatch(/Paperback/i);
  });

  it("lets Firestore override a seeded book and keeps other seeded titles", () => {
    const override = {
      ...BOOKSTORE_CATALOG_SEED[0],
      title: "Staff override",
      published: false,
    };
    const merged = mergeBookstoreCatalog([override]);
    const clarity = merged.find((book) => book.id === POWER_NOW_CLARITY_ID);
    const start = merged.find((book) => book.id === POWER_NOW_START_QUICKER_ID);
    expect(clarity?.title).toBe("Staff override");
    expect(clarity?.published).toBe(false);
    expect(start?.title).toBe('Start Quicker: Move from "I should" to "I did."');
    expect(merged).toHaveLength(2);
  });

  it("uses Buy on Amazon and front-desk copy for these titles", () => {
    const clarity = BOOKSTORE_CATALOG_SEED[0];
    expect(affiliateCtaLabel(clarity)).toBe("Buy on Amazon");
    expect(frontDeskOrderCopy(clarity)).toBe(
      "You can also order a copy at the Hi Coworking front desk.",
    );
  });

  it("keeps seeded IDs in the static bookstore export list", () => {
    for (const id of BOOKSTORE_CATALOG_SEED_IDS) {
      expect(STATIC_BOOKSTORE_IDS).toContain(id);
    }
  });

  it("merges the catalog into public and admin book loaders and does not charge online for these titles", () => {
    const firestore = source("apps/web/src/lib/firestore.ts");
    expect(firestore).toContain("mergeBookstoreCatalog");
    expect(firestore).toContain("getCatalogBook");

    const list = source("apps/web/src/app/bookstore/page.tsx");
    const item = source("apps/web/src/app/bookstore/item/BookstoreItemClient.tsx");
    expect(list).toContain("affiliateCtaLabel");
    expect(list).toContain("frontDeskOrderCopy");
    expect(list).toContain("text-[#101D4B]");
    expect(item).toContain("affiliateCtaLabel");
    expect(item).toContain("frontDeskOrderCopy");
    expect(item).toContain("bg-[#101D4B]");
    expect(item).toContain("max-w-7xl");

    const catalog = source("apps/web/src/lib/bookstoreCatalog.ts");
    expect(catalog).not.toMatch(/stripePriceId|price_/);
    expect(catalog).not.toContain("createBookstoreCheckoutFn");
  });
});
