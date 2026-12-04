import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StepIndicator } from "@/components/clarix/step-indicator";
import { loadOnboardingContext } from "@/lib/supabase/onboarding-state";
import { PayslipUpload } from "./payslip-upload";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proof of income" };

export default async function PayslipPage() {
  const context = await loadOnboardingContext();
  if (!context) redirect("/login");

  if (!context.state.hasName) redirect("/onboarding/details");

  // Optional (BUILD-PLAN 3.3): without it the limit reads "Not assessed yet" and an application
  // is still stored, for the cooperative to review by hand (D040).
  return (
    <>
      <StepIndicator current="payslip" />
      <PayslipUpload
        userId={context.userId}
        heading="Add proof of income"
        intro="Optional. Upload your most recent payslip and Clarix works out your repayment limit from it. It is stored privately and no cooperative can browse it. Without it you can still save and apply for loans; your cooperative reviews each application by hand."
        skipHref="/dashboard"
      />
    </>
  );
}
