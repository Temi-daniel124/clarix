import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StepIndicator } from "@/components/clarix/step-indicator";
import { loadOnboardingContext } from "@/lib/supabase/onboarding-state";
import { MemberIdForm } from "./member-id-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your member ID" };

export default async function MemberIdPage() {
  const context = await loadOnboardingContext();
  if (!context) redirect("/login");
  if (!context.state.hasName) redirect("/onboarding/details");

  // A member ID belongs to a cooperative (D034): with none joined there is nothing to ask.
  if (context.memberIds.length === 0) redirect("/onboarding/payslip");

  return (
    <>
      <StepIndicator current="member-id" />
      <MemberIdForm needs={context.memberIds} />
    </>
  );
}
