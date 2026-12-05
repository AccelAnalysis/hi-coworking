import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Book a desk | Hi Coworking",
  description:
    "Book a desk for a morning, afternoon, or full day. Half-day desks from $29. Conference Room weekday block $249, evenings and weekends $299. Private Meeting Office from $49 an hour. Members save 10% and Plus saves 15% on meeting space.",
  path: "/book",
});

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return children;
}
