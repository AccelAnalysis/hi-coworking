import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Contact and hours | Hi Coworking",
  description:
    "15373 Carrollton Blvd, Carrollton, VA 23314. Call 757-236-0651 or email hicoworking@accelanalysis.com. Open Monday–Friday, 8:00 AM–5:00 PM.",
  path: "/contact",
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
