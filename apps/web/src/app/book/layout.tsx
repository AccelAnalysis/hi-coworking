import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Book a desk | Hi Coworking",
  description:
    "Book a desk for a morning, afternoon, or full day. Half-day desks from $29. The conference room is $249 for a weekday 4-hour block.",
  path: "/book",
});

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return children;
}
