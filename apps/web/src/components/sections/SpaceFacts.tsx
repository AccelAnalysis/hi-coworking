const FACTS = [
  { label: "Hours", value: "Monday–Friday, 8 AM–5 PM" },
  { label: "Internet", value: "High-speed Internet" },
  { label: "Address", value: "15373 Carrollton Blvd, Carrollton, VA 23314" },
  { label: "Phone", value: "757-236-0651" },
] as const;

/** Hours, internet, address, and phone. Prices stay on Membership. */
export function SpaceFacts() {
  return (
    <section className="px-6 py-16 md:px-12 md:py-24" aria-labelledby="space-facts-heading">
      <div className="mx-auto max-w-3xl">
        <h2 id="space-facts-heading" className="font-display text-3xl font-semibold tracking-tight text-[#101D4B] md:text-4xl">
          At the space
        </h2>
        <dl className="mt-8 grid gap-6 sm:grid-cols-2">
          {FACTS.map((fact) => (
            <div key={fact.label}>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-[#3A4675]">{fact.label}</dt>
              <dd className="mt-1 text-lg text-slate-800">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
