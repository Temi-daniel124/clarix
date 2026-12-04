import { redirect } from "next/navigation";

/** The R1 address of the member ID step, kept so an old link or bookmark still lands. */
export default function EmployeeIdRedirect() {
  redirect("/onboarding/member-id");
}
