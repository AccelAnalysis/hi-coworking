import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Page not found | Hi Coworking",
  description: "That address is not a page on Hi Coworking.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <h1 className="font-display text-4xl font-semibold text-[#101D4B]">Page not found</h1>
        <p className="mt-4 text-lg text-slate-600">That address is not a page on Hi Coworking.</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#101D4B] px-6 py-3 text-sm font-semibold text-white hover:bg-[#3A4675]"
          >
            Back to home
          </Link>
          <Link
            href="/book"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#C5CADB] bg-white px-6 py-3 text-sm font-semibold text-[#101D4B] hover:bg-[#EEF0F6]"
          >
            Book a desk
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
