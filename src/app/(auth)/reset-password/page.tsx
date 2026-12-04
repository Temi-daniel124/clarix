import type { Metadata } from "next";
import { ResetRequestForm } from "./reset-request-form";
import { PRIVATE_ROBOTS } from "@/lib/site";

export const metadata: Metadata = { title: "Forgot your password", robots: PRIVATE_ROBOTS };

/**
 * Forgot password, first half. Shares the two-panel auth shell with sign-in and sign-up, because
 * it is the same moment in the same journey rather than a separate place.
 */
export default function ResetPasswordPage() {
  return <ResetRequestForm />;
}
