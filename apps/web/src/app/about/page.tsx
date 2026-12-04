"use client";

import { AppShell } from "@/components/AppShell";
import { BackgroundGradients } from "@/components/BackgroundGradients";
import { MicroCoworkingSection } from "@/components/sections/MicroCoworkingSection";
import { SpaceFacts } from "@/components/sections/SpaceFacts";
import { PublicSiteGate } from "@/components/PublicSiteGate";

export default function AboutPage() {
  return (
    <PublicSiteGate>
      <AppShell>
      <div className="relative">
        <BackgroundGradients />

      {/* Hero */}
      <section className="py-20 md:py-32 px-6 md:px-12 max-w-7xl mx-auto text-center relative z-10">
        <h1 className="font-display text-4xl md:text-6xl font-semibold tracking-tight text-slate-900 mb-6">
          Big ideas.<br /><span className="text-slate-400">Intimate space.</span>
        </h1>
        <p className="text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed font-light">
          Hi Coworking is a micro-coworking space designed for focus, flexibility, and real local use—not massive floors or long contracts.
        </p>
      </section>

        <SpaceFacts />
        <MicroCoworkingSection />
      </div>
      </AppShell>
    </PublicSiteGate>
  );
}
