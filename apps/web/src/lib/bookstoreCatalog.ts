import type { BookDoc } from "@hi/shared";

export const POWER_NOW_CLARITY_ID = "power-now-clarity-creates-speed";
export const POWER_NOW_START_QUICKER_ID = "power-now-start-quicker";

/** Clean Amazon product URLs confirmed November 30, 2026. */
export const POWER_NOW_AMAZON_URLS = {
  clarityCreatesSpeed: "https://www.amazon.com/dp/B0H3PJ8GT8",
  startQuicker: "https://www.amazon.com/dp/B0HKBJ976G",
} as const;

export const BOOKSTORE_CATALOG_SEED_IDS = [
  POWER_NOW_CLARITY_ID,
  POWER_NOW_START_QUICKER_ID,
] as const;

const CATALOG_CREATED_AT = Date.parse("2026-11-30T00:00:00-05:00");

export const BOOKSTORE_CATALOG_SEED: BookDoc[] = [
  {
    id: POWER_NOW_CLARITY_ID,
    title: 'Clarity Creates Speed: Know what actually deserves your "NOW."',
    author: "Jonathan Holman",
    description:
      "Book 1 of the Power NOW series. Get clear on what success looks like and which work actually moves you toward it, so you can spend today on the few actions that matter.",
    coverImageUrl: "/bookstore/covers/clarity-creates-speed.jpg",
    availabilityMode: "physical",
    salesChannel: "affiliate",
    priceCents: 1299,
    variants: [],
    bundleIds: [],
    affiliateUrl: POWER_NOW_AMAZON_URLS.clarityCreatesSpeed,
    affiliateNetwork: "amazon",
    requireLoginToView: false,
    requireLoginToPurchase: false,
    requireLoginToAccessContent: false,
    seriesTitle: "Power NOW",
    seriesOrder: 1,
    tags: ["power-now"],
    featuredRank: 1,
    inPersonOrder: "front_desk",
    published: true,
    createdBy: "catalog",
    createdAt: CATALOG_CREATED_AT,
  },
  {
    id: POWER_NOW_START_QUICKER_ID,
    title: 'Start Quicker: Move from "I should" to "I did."',
    author: "Jonathan Holman",
    description:
      "Book 2 of the Power NOW series. Close the gap between knowing what deserves your attention and actually starting it today.",
    coverImageUrl: "/bookstore/covers/start-quicker.jpg",
    availabilityMode: "physical",
    salesChannel: "affiliate",
    priceCents: 1299,
    variants: [],
    bundleIds: [],
    affiliateUrl: POWER_NOW_AMAZON_URLS.startQuicker,
    affiliateNetwork: "amazon",
    requireLoginToView: false,
    requireLoginToPurchase: false,
    requireLoginToAccessContent: false,
    seriesTitle: "Power NOW",
    seriesOrder: 2,
    tags: ["power-now"],
    featuredRank: 2,
    inPersonOrder: "front_desk",
    published: true,
    createdBy: "catalog",
    createdAt: CATALOG_CREATED_AT + 1,
  },
];

export function getCatalogBook(bookId: string): BookDoc | null {
  return BOOKSTORE_CATALOG_SEED.find((book) => book.id === bookId) ?? null;
}

/** Firestore records win when the same id already exists, so staff can override a seeded title. */
export function mergeBookstoreCatalog(books: BookDoc[]): BookDoc[] {
  const byId = new Map<string, BookDoc>();
  for (const book of BOOKSTORE_CATALOG_SEED) {
    byId.set(book.id, book);
  }
  for (const book of books) {
    if (book?.id) byId.set(book.id, book);
  }
  return [...byId.values()];
}

export function isAmazonAffiliate(book: BookDoc): boolean {
  const network = (book.affiliateNetwork || "").toLowerCase();
  if (network === "amazon") return true;
  try {
    if (!book.affiliateUrl) return false;
    const host = new URL(book.affiliateUrl).hostname.toLowerCase();
    return host === "amazon.com" || host.endsWith(".amazon.com");
  } catch {
    return false;
  }
}

export function affiliateCtaLabel(book: BookDoc): string {
  if (isAmazonAffiliate(book)) return "Buy on Amazon";
  return `Buy from ${book.affiliateNetwork || "partner"}`;
}

export function frontDeskOrderCopy(book: BookDoc): string | undefined {
  if (book.inPersonOrder === "front_desk") {
    return "You can also order a copy at the Hi Coworking front desk.";
  }
  return undefined;
}

/** Confirmed Amazon formats and prices only. Gaps are omitted. */
export function bookFormatNote(book: BookDoc): string | undefined {
  if (book.id === POWER_NOW_CLARITY_ID) return "Paperback and Kindle, $12.99 on Amazon.";
  if (book.id === POWER_NOW_START_QUICKER_ID) return "Kindle, $12.99 on Amazon.";
  return undefined;
}
