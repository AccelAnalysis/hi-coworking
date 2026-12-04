"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import {
  ArrowRight,
  CalendarClock,
  Presentation,
  UserPlus,
} from "lucide-react";
import { MicroCoworkingSection } from "@/components/sections/MicroCoworkingSection";
import { SpaceFacts } from "@/components/sections/SpaceFacts";
import { PublicSiteGate } from "@/components/PublicSiteGate";
import { useAuth } from "@/lib/authContext";
import { MY_HI_HREF } from "@/lib/myHiNav";
import { SAYHI_FLOW } from "@/lib/sayhiFlags";

const HomeHeroMap = dynamic(
  () => import("@/components/home/HomeHeroMap").then((m) => m.HomeHeroMap),
  { ssr: false },
);

export function HomePage() {
  return (
    <PublicSiteGate>
      <AppShell fullWidth>
        <div className="relative overflow-hidden">
        <header className="relative h-[100dvh] min-h-[640px] w-full bg-[#eef0f6]">
          <div className="absolute inset-0">
            <HomeHeroMap />
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-4 sm:p-8">
            <div className="pointer-events-auto max-w-3xl rounded-3xl bg-white/90 px-6 py-6 shadow-xl shadow-[#101D4B]/10 backdrop-blur-sm md:px-8 md:py-8">
              <h1 className="font-display text-5xl font-semibold tracking-tight text-[#101D4B] leading-[1.05] md:text-7xl">
                Big ideas.<br />
                <span className="text-slate-400">Intimate space.</span>
              </h1>
              <p className="mt-4 max-w-xl text-lg text-slate-600 md:text-xl">
                A micro-coworking space designed for focus, flexibility, and real local use—not massive floors or long contracts.
              </p>
              {SAYHI_FLOW ? (
                <SayHiHomeActions />
              ) : (
                <div className="mt-6 flex flex-col gap-4 sm:flex-row">
                  <Link
                    href="/book"
                    className="group inline-flex items-center justify-center rounded-full bg-[#101D4B] px-6 py-3 font-medium text-white hover:bg-[#3A4675]"
                  >
                    Book a desk <ArrowRight size={18} className="ml-2 group-hover:translate-x-1 transition-transform" />
                  </Link>
                  <Link
                    href="/pricing"
                    className="inline-flex items-center justify-center rounded-full border border-[#C5CADB] bg-white px-6 py-3 font-medium text-[#101D4B] hover:bg-[#EEF0F6]"
                  >
                    View Membership
                  </Link>
                </div>
              )}
            </div>
          </div>
        </header>

        <SpaceFacts />

        <MicroCoworkingSection />

        {/* CTA */}
        <section className="py-20 md:py-32 px-6 md:px-12 max-w-7xl mx-auto">
          <div className="bg-[#EEF0F6]/50 backdrop-blur-md rounded-2xl p-8 md:p-12 text-center max-w-4xl mx-auto border border-[#C5CADB] shadow-xl shadow-slate-200/50">
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#101D4B] mb-4">Ready to find your workspace?</h2>
            <p className="text-[#101D4B] mb-8 max-w-2xl mx-auto">
              Hi Coworking is an intimate workspace—built intentionally for the way work actually happens. Join today or explore our spaces.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <HomeAccountLink />
              <Link
                href="/spaces"
                className="inline-flex items-center justify-center px-6 py-3 rounded-full font-medium bg-white/80 backdrop-blur-sm text-[#101D4B] border border-[#C5CADB] hover:bg-white hover:shadow-md transition-all duration-300"
              >
                Explore Spaces
              </Link>
            </div>
          </div>
        </section>

        {/* Footer is now provided by AppShell */}
        </div>
      </AppShell>
    </PublicSiteGate>
  );
}

/** Home page decision (Jonathan, Oct 30, 2026, 6:30 PM): three actions, each
 * with its own next step, then the map. Behind NEXT_PUBLIC_SAYHI_FLOW. */
const HOME_ACTIONS = [
  { href: "/pricing", label: "Join", detail: "Membership plans", icon: UserPlus },
  { href: "/book", label: "Book a desk", detail: "Pick a date and time for a desk", icon: CalendarClock },
  { href: "/book?resource=mode-conference", label: "Book the Conference Room", detail: "Weekday 4-hour block", icon: Presentation },
] as const;

function HomeAccountLink() {
  const { user } = useAuth();
  if (user) {
    return (
      <Link
        href={MY_HI_HREF}
        className="inline-flex items-center justify-center px-6 py-3 rounded-full font-medium bg-[#101D4B] hover:bg-[#3A4675] text-white border-transparent shadow-lg shadow-[#101D4B]/20 transition-all duration-300"
      >
        Go to your SayHi page
      </Link>
    );
  }
  return (
    <Link
      href="/pricing"
      className="inline-flex items-center justify-center px-6 py-3 rounded-full font-medium bg-[#101D4B] hover:bg-[#3A4675] text-white border-transparent shadow-lg shadow-[#101D4B]/20 transition-all duration-300"
    >
      Create an Account
    </Link>
  );
}

function SayHiHomeActions() {
  return (
    <div className="pt-6" data-testid="sayhi-home-actions">
      <ul className="grid gap-3 sm:grid-cols-3">
        {HOME_ACTIONS.map((action) => (
          <li key={action.href}>
            <Link
              href={action.href}
              className="group flex min-h-24 h-full flex-col items-center justify-center gap-1 rounded-2xl bg-[#101D4B] px-5 py-5 text-white shadow-lg shadow-[#101D4B]/15 transition hover:bg-[#3A4675] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B]"
            >
              <action.icon aria-hidden="true" className="h-6 w-6" />
              <span className="text-lg font-semibold">{action.label}</span>
              <span className="text-sm text-[#C5CADB]">{action.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
