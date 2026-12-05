import { Check } from "lucide-react";

const BENEFITS = [
  "Fewer desks, less distraction",
  "Short-term and flexible use",
  "Professional environment, no overhead",
  "Space designed for productivity, not spectacle",
];

export function MicroCoworkingSection() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-20 md:px-12 md:py-32">
      <div className="space-y-6">
        <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">What is a Micro-Coworking Space?</h2>
        <p className="text-lg leading-relaxed text-slate-600">
          It&apos;s intentionally intimate. Instead of hundreds of desks and constant noise, Hi Coworking offers a calm, efficient workspace built around how people actually work today.
        </p>
        <ul className="space-y-4 pt-4">
          {BENEFITS.map((item) => (
            <li key={item} className="flex items-center gap-3 text-slate-700">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-sm">
                <Check size={14} strokeWidth={3} />
              </div>
              {item}
            </li>
          ))}
        </ul>
        <div className="pt-4 font-medium italic text-slate-900">
          &ldquo;Big ideas don&apos;t require big buildings.&rdquo;
        </div>
      </div>
    </section>
  );
}
