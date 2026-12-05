import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/publicSite";

export const metadata: Metadata = publicPageMetadata({
  title: "Bookstore | Hi Coworking",
  description:
    "Books worth keeping close. Pick up books at Hi Coworking or order selected titles at the front desk.",
  path: "/bookstore",
});

export default function BookstoreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
