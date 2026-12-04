import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Events | Hi Coworking",
  description:
    "Come work, learn, and meet people at Hi Coworking in Carrollton. Community mornings, workshops, and local gatherings.",
  path: "/events",
});

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
