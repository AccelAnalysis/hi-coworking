import Link from "next/link";

const FACTS = [
  "Monday–Friday, 8 AM–5 PM",
  "High-speed Internet",
  "15373 Carrollton Blvd, Carrollton, VA 23314",
  "757-236-0651",
  "Half-day desks from $29",
  "Conference room, $249 for a weekday 4-hour block",
  "SayHi Connect $69, Coworking Member $159, Coworking Plus $289 a month",
  "Private office: Coming soon",
] as const;

/** Approved operating facts. No capacity, parking, or entry instructions. */
export function SpaceFacts() {
  return (
    <section className="px-6 py-16 md:px-12 md:py-24" aria-labelledby="space-facts-heading">
      <div className="mx-auto max-w-3xl">
        <h2 id="space-facts-heading" className="font-display text-3xl font-semibold tracking-tight text-[#101D4B] md:text-4xl">
          At the space
        </h2>
        <ul className="mt-8 space-y-3 text-lg text-slate-700">
          {FACTS.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
          <li>
            <Link href="/book" className="font-semibold text-[#101D4B] underline decoration-[#101D4B]/30 underline-offset-4 hover:decoration-[#101D4B]">
              Book a desk
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}
