import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "About | Hi Coworking",
  description:
    "Big ideas. Intimate space. Hi Coworking is a micro-coworking space in Carrollton, Virginia, for focus, flexibility, and real local use.",
  path: "/about",
});

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
