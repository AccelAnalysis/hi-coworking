import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Spaces | Hi Coworking",
  description:
    "Book a desk at Hi Coworking. Choose a time, then choose a desk on the layout. Conference Room weekday block $249, evenings and weekends $299. Private Meeting Office from $49 an hour. Members save 10% and Plus saves 15% on meeting space.",
  path: "/spaces",
});

export default function SpacesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
