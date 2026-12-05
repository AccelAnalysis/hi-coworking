import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Membership and prices | Hi Coworking",
  description:
    "Coworking Connect is $69 a month, Coworking Member is $159 a month, and Coworking Plus is $289 a month. Half-day desks from $29.",
  path: "/pricing",
});

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
