import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StepIndicator } from "@/components/clarix/step-indicator";
import { loadOnboardingContext } from "@/lib/supabase/onboarding-state";
import { DetailsForm } from "./details-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "About you" };

export default async function DetailsPage() {
  const context = await loadOnboardingContext();
  if (!context) redirect("/login");

  return (
    <>
      <StepIndicator current="details" />
      <DetailsForm name={context.name} phone={context.phone} />
    </>
  );
}
