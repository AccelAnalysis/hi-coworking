import type { Metadata } from "next";
import { HomePage } from "./HomePage";
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  publicPageMetadata,
} from "@/lib/publicSite";

const homeMeta = publicPageMetadata({
  title: `${HOME_TITLE} | Carrollton, VA`,
  description: HOME_DESCRIPTION,
  path: "/",
});

export const metadata: Metadata = {
  title: homeMeta.title,
  description: homeMeta.description,
  alternates: homeMeta.alternates,
  openGraph: homeMeta.openGraph,
  twitter: homeMeta.twitter,
};

export default function Page() {
  return <HomePage />;
}
