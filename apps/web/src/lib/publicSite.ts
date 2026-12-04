import type { Metadata } from "next";

/**
 * Customer-facing Hi Coworking pages. Product routes (RFx Exchange and the
 * old platform) are not listed here and are not part of the Next.js build.
 */

export const PUBLIC_SITE_ORIGIN = "https://hi-coworking.com";

export const HOME_TITLE = "Hi Coworking";

export const HOME_DESCRIPTION =
  "Big ideas. Intimate space. A micro-coworking space designed for focus, flexibility, and real local use.";

/** Existing brand mark. Square, so link previews use a summary card. */
export const OG_IMAGE_PATH = "/brand/hi-coworking/hi-coworking-mark-512.png";

/**
 * The pin MapComponent already draws on the home map.
 * Reused here so structured data matches that pin. Not a new survey.
 */
export const PUBLIC_MAP_LATITUDE = 36.92904282704385;
export const PUBLIC_MAP_LONGITUDE = -76.52067450742162;

const OG_IMAGE = {
  url: OG_IMAGE_PATH,
  width: 512,
  height: 512,
  alt: "Hi Coworking",
} as const;

export function publicPageMetadata(input: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const url = input.path === "/" ? `${PUBLIC_SITE_ORIGIN}/` : `${PUBLIC_SITE_ORIGIN}${input.path}`;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      title: input.title,
      description: input.description,
      siteName: HOME_TITLE,
      type: "website",
      url,
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary",
      title: input.title,
      description: input.description,
      images: [OG_IMAGE_PATH],
    },
  };
}

/** Facts already published on the site. Geo is the existing map pin. */
export function localBusinessJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: "Hi Coworking",
    description: HOME_DESCRIPTION,
    url: PUBLIC_SITE_ORIGIN,
    image: `${PUBLIC_SITE_ORIGIN}${OG_IMAGE_PATH}`,
    telephone: "+1-757-236-0651",
    email: "hicoworking@accelanalysis.com",
    address: {
      "@type": "PostalAddress",
      streetAddress: "15373 Carrollton Blvd",
      addressLocality: "Carrollton",
      addressRegion: "VA",
      postalCode: "23314",
      addressCountry: "US",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: PUBLIC_MAP_LATITUDE,
      longitude: PUBLIC_MAP_LONGITUDE,
    },
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "08:00",
      closes: "17:00",
    },
  };
}

export const PUBLIC_HI_PAGES = [
  "/",
  "/spaces",
  "/pricing",
  "/events",
  "/bookstore",
  "/about",
  "/contact",
  "/book",
  "/privacy",
  "/terms",
  "/sms-terms",
] as const;

export function publicPageUrl(path: (typeof PUBLIC_HI_PAGES)[number]): string {
  return path === "/" ? `${PUBLIC_SITE_ORIGIN}/` : `${PUBLIC_SITE_ORIGIN}${path}`;
}
