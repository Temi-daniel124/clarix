import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, Landmark, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Logo } from "@/components/clarix/logo";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingNav } from "@/components/landing/landing-nav";
import { siteUrl } from "@/lib/site";

/**
 * Landing Page (employee blueprint 1.1).
 *
 * The only screen in the employee journey where marketing language is appropriate. Its hero
 * visual is a real, running miniature of the eligibility check rather than an illustration,
 * which is both the blueprint's instruction and the strongest argument the page can make.
 *
 * Deliberately absent, per DESIGN_SYSTEM.md § Concrete anti-generic-design checklist: any
 * testimonial (no real consented quotes exist yet), any "trusted by" logo row, any stock
 * photography, any gradient headline treatment.
 */

const TITLE = "Clarix · Cooperative finance, clearly";
const DESCRIPTION =
  "Clarix shows cooperatives and their members what a member can truly afford across every " +
  "cooperative they belong to, before a loan is approved, without any cooperative seeing another's records.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", type: "website", siteName: "Clarix" },
};

/** Structured data for search engines (D047): who publishes Clarix, and what it is. */
function StructuredData() {
  const url = siteUrl();
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Clarix",
      url,
      logo: `${url}/icons/icon-512.png`,
      areaServed: "NG",
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Clarix",
      url,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web, Android, iOS",
      description: DESCRIPTION,
      publisher: { "@type": "Organization", name: "Clarix", url },
    },
  ];

  return (
    <script
      type="application/ld+json"
      // JSON.stringify output with "<" escaped, so no string in it can close the script tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

const SECTIONS = [
  {
    icon: Landmark,
    heading: "What you see",
    body: "Every cooperative you belong to in one place, savings, loans and what you repay each month, added up correctly across all of them.",
  },
  {
    icon: Building2,
    heading: "What your cooperative sees",
    body: "Before approving a loan, your cooperative sees one figure: how much of your repayment limit is already committed, and how much room is genuinely left.",
  },
  {
    icon: ShieldCheck,
    heading: "What stays private",
    body: "No cooperative ever sees another's records. Only the combined monthly total the limit calculation needs crosses between them, never savings balances, never anyone else's loan.",
  },
];

const FAQ = [
  {
    question: "Does Clarix take money from my income?",
    answer:
      "No. Clarix never holds, moves or deducts money. It records the repayments your cooperatives already arrange with you, so that the total can be checked against your limit before another loan is added.",
  },
  {
    question: "Is Clarix connected to my employer's payroll or my bank?",
    answer:
      "No. There is no live payroll or bank connection. Your income figure comes from proof of income you upload yourself and confirm on screen, and your cooperative obligations come from Clarix's own records.",
  },
  {
    question: "Can one cooperative see what I owe another one?",
    answer:
      "No. A cooperative deciding on your loan sees only the combined monthly amount already committed and the capacity left over. It never sees which cooperative holds what, or any savings balance but its own.",
  },
  {
    question: "Where does the repayment limit come from?",
    answer:
      "From your cooperative, or the institution it belongs to. Where repayments come out of wages, the Labour Act caps total deductions at one third, so a third of gross pay is the common figure. Whoever sets it chooses the exact percentage and whether it applies to gross or net income, and the limit always covers every cooperative you belong to at once.",
  },
  {
    question: "How does a cooperative join Clarix?",
    answer:
      "Cooperatives do not sign up themselves. A cooperative is set up during its own onboarding, and its head is invited by email to complete the setup, profile, loan products and an import of the existing member roster from a spreadsheet.",
  },
];

export default function LandingPage() {
  return (
    <main className="flex flex-1 flex-col">
      <StructuredData />
      <LandingNav />
      <LandingHero />

      {/* Three short sections: a heading and one sentence each (blueprint 1.1). */}
      <section
        id="how-it-works"
        className="mx-auto w-full max-w-[1160px] scroll-mt-24 px-5 py-16 md:px-8 md:py-24"
      >
        <h2 className="type-page-title max-w-[520px] text-text">
          A shared limit, made visible to everyone it affects.
        </h2>

        <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {SECTIONS.map(({ icon: Icon, heading, body }) => (
            <div key={heading} className="border-t border-border pt-6">
              <Icon
                aria-hidden
                strokeWidth={1.75}
                className="size-6 text-emerald"
              />
              <h3 className="type-section mt-4 text-text">{heading}</h3>
              <p className="type-body mt-3 text-text-secondary">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* For cooperatives: no self-registration, per ROLES-AND-PERMISSIONS.md. */}
      <section
        id="for-cooperatives"
        className="border-y border-border bg-surface"
      >
        <div className="mx-auto w-full max-w-[1160px] scroll-mt-24 px-5 py-16 md:px-8 md:py-20">
          <div className="grid gap-8 md:grid-cols-[1fr_1.1fr] md:items-center md:gap-16">
            <div>
              <p className="type-caption uppercase tracking-[0.08em] text-text-muted">
                For cooperatives
              </p>
              <h2 className="type-page-title mt-3 text-text">
                Approve the loan knowing what is already committed.
              </h2>
            </div>

            <div>
              <p className="type-body text-text-secondary">
                Cooperatives do not register themselves on Clarix. Each one is set up during its
                own onboarding, and its head is invited by email to complete it: the cooperative
                profile members see, its loan products, and an import of the existing member
                roster straight from the spreadsheet it already lives in.
              </p>
              <p className="type-body mt-4 text-text-secondary">
                From then on, every loan decision carries the same capacity figure the member
                sees, and submitting an application holds that capacity so a second cooperative
                cannot approve against the same room in the same week.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ (blueprint 1.1). */}
      <section
        id="faq"
        className="mx-auto w-full max-w-[760px] scroll-mt-24 px-5 py-16 md:px-8 md:py-24"
      >
        <h2 className="type-page-title text-text">Questions people actually ask</h2>

        <Accordion className="mt-8" multiple={false}>
          {FAQ.map((entry) => (
            <AccordionItem key={entry.question} value={entry.question}>
              <AccordionTrigger>{entry.question}</AccordionTrigger>
              <AccordionContent>{entry.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* Footer, repeating the single call to action (blueprint 1.1). */}
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto w-full max-w-[1160px] px-5 py-16 md:px-8">
          <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
            <div>
              <h2 className="type-section text-text">Know before you borrow.</h2>
              <p className="type-secondary mt-2 max-w-[420px] text-text-secondary">
                Create your account, join your cooperatives, and see every one you belong to in
                one place.
              </p>
            </div>

            <Button render={<Link href="/signup" />} className="w-full md:w-auto">
              Get started
              <ArrowRight className="size-4" aria-hidden strokeWidth={2.5} />
            </Button>
          </div>

          <div className="mt-12 flex flex-col gap-4 border-t border-border pt-8 md:flex-row md:items-center md:justify-between">
            <Logo />
            <p className="type-caption text-text-muted">
              Built for Nigerian cooperatives and the people who belong to them.
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}
