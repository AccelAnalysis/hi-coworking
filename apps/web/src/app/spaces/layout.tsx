import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Spaces | Hi Coworking",
  description:
    "Book a desk at Hi Coworking. Choose a time, then choose a desk on the layout. The conference room is $249 for a weekday 4-hour block.",
  path: "/spaces",
});

export default function SpacesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
