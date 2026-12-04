import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Terms of Service | Hi Coworking",
  description: "Terms for using Hi Coworking accounts, memberships, bookings, and the space in Carrollton, Virginia.",
  path: "/terms",
});

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
