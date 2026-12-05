import Link from "next/link";

/** Same callout under membership plans, Book a desk, and Book for Meetings. */
export function ExclusiveDeskCallout() {
  return (
    <section
      data-testid="exclusive-desk-callout"
      className="mt-8 rounded-2xl border border-[#C5CADB] bg-white px-6 py-6 sm:flex sm:items-center sm:justify-between sm:gap-6"
      aria-labelledby="exclusive-desk-heading"
    >
      <h2 id="exclusive-desk-heading" className="font-display text-2xl font-semibold tracking-tight text-[#101D4B]">
        Looking for an exclusive desk all month?
      </h2>
      <Link
        href="/contact"
        className="mt-4 inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-[#101D4B] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B2A63] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B] sm:mt-0"
      >
        Contact Us
      </Link>
    </section>
  );
}
