"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { matchesEmployeeIdPattern } from "@/lib/onboarding";
import { loadOnboardingContext } from "@/lib/supabase/onboarding-state";

export type StepState = { error?: string; fieldErrors?: Record<string, string> };

const detailsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "That name is longer than Clarix can store."),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9\s-]{6,18}[0-9]$/, "Enter a phone number, such as 0803 123 4567."),
});

/**
 * Onboarding step 1 (BUILD-PLAN 3.3): the member's name and phone number.
 *
 * The name is what each cooperative sees on its member list and what home greets them by; the
 * phone is how a cooperative reaches them. Nothing here touches income or a member ID.
 */
export async function saveDetailsAction(
  _previous: StepState,
  formData: FormData,
): Promise<StepState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = detailsSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    phone: String(formData.get("phone") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key) fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }

  const { error } = await supabase
    .from("users")
    .update({ name: parsed.data.name, phone: parsed.data.phone })
    .eq("id", user.id);

  if (error) return { error: "We could not save that just now. Please try again." };

  redirect("/onboarding/cooperatives");
}

/**
 * Onboarding step 3: the member ID each joined cooperative knows them by (D034).
 *
 * One field per membership, named `memberId:<membership id>`. Each goes through
 * `set_member_number`, which checks the cooperative's pattern and uniqueness in the database
 * and links any roster entry waiting under that number. A blank field is skipped unless that
 * cooperative requires an ID.
 *
 * Before migration 20261204090000 is applied the function does not exist yet; the R1 path,
 * one account-wide ID on `users.employee_id`, stands in so a Preview still works.
 */
export async function saveMemberIdsAction(
  _previous: StepState,
  formData: FormData,
): Promise<StepState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const context = await loadOnboardingContext();
  if (!context) redirect("/login");

  const fieldErrors: Record<string, string> = {};
  const toSave: { membershipId: string; value: string }[] = [];

  for (const need of context.memberIds) {
    const value = String(formData.get(`memberId:${need.membershipId}`) ?? "").trim();
    const field = `memberId:${need.membershipId}`;

    if (!value) {
      if (need.required && !need.current) {
        fieldErrors[field] = `${need.cooperativeName} needs your ${need.label} before it can find you.`;
      }
      continue;
    }
    if (!matchesEmployeeIdPattern(value, need.pattern)) {
      fieldErrors[field] = `That does not look like a ${need.label} ${need.cooperativeName} uses.`;
      continue;
    }
    if (value !== need.current) toSave.push({ membershipId: need.membershipId, value });
  }

  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  for (const { membershipId, value } of toSave) {
    const { error } = await supabase.rpc("set_member_number", {
      target_membership_id: membershipId,
      new_member_number: value,
    });

    if (!error) continue;

    // PGRST202: the function is not in the schema yet (migration not applied).
    if (error.code === "PGRST202" || error.code === "42883") {
      const fallback = await supabase
        .from("users")
        .update({ employee_id: value })
        .eq("id", user.id);
      if (!fallback.error) break;
      if (fallback.error.code === "23505") {
        return { fieldErrors: { [`memberId:${membershipId}`]: TAKEN } };
      }
      return { error: "We could not save that just now. Please try again." };
    }

    if (error.code === "23505") {
      return { fieldErrors: { [`memberId:${membershipId}`]: TAKEN } };
    }
    if (error.code === "23514") {
      return {
        fieldErrors: { [`memberId:${membershipId}`]: "That does not match the format this cooperative uses." },
      };
    }
    return { error: "We could not save that just now. Please try again." };
  }

  redirect("/onboarding/payslip");
}

const TAKEN =
  "This number is already linked to another account at this cooperative. Check it, or sign in to that account instead.";

const salarySchema = z.object({
  grossSalary: z.coerce
    .number({ message: "Enter your gross monthly income." })
    .positive("Gross income must be more than zero.")
    .max(99_999_999, "That figure looks too large, please check it."),
  netSalary: z.coerce
    .number({ message: "Enter your net monthly income." })
    .positive("Net income must be more than zero.")
    .max(99_999_999, "That figure looks too large, please check it."),
  payPeriod: z.string().trim().max(64).optional(),
  documentId: z.string().uuid(),
});

/**
 * Where to go once the figures are saved. An allowlist rather than a free-form redirect: this
 * value arrives in a form field, and anything reaching `redirect()` from a form field is an
 * open-redirect waiting to happen. Onboarding ends at home; the Profile
 * re-upload (blueprint 6.2) returns to Profile, which is the only difference between the two
 * journeys through this screen.
 */
const CONFIRM_DESTINATIONS = {
  onboarding: "/dashboard",
  profile: "/profile",
} as const;

type ConfirmDestination = keyof typeof CONFIRM_DESTINATIONS;

function resolveDestination(raw: string): string {
  return raw in CONFIRM_DESTINATIONS
    ? CONFIRM_DESTINATIONS[raw as ConfirmDestination]
    : CONFIRM_DESTINATIONS.onboarding;
}

/**
 * Proof of income: confirm or correct the income figures, then save them against the account.
 *
 * This is the human checkpoint DECISIONS.md D006 requires: nothing reaches `users.salary_gross`
 * without someone reading it on screen first. `salary_source_doc_id` records which payslip the
 * figure came from, so "Extracted from your payslip" stays traceable afterwards.
 */
export async function confirmSalaryAction(
  _previous: StepState,
  formData: FormData,
): Promise<StepState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = salarySchema.safeParse({
    grossSalary: String(formData.get("grossSalary") ?? "").replace(/,/g, ""),
    netSalary: String(formData.get("netSalary") ?? "").replace(/,/g, ""),
    payPeriod: String(formData.get("payPeriod") ?? ""),
    documentId: String(formData.get("documentId") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key) fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }

  const { grossSalary, netSalary, payPeriod, documentId } = parsed.data;
  const destination = resolveDestination(String(formData.get("destination") ?? ""));

  if (netSalary > grossSalary) {
    return {
      fieldErrors: { netSalary: "Net pay cannot be more than gross pay, please check both." },
    };
  }

  const { error: documentError } = await supabase
    .from("documents")
    .update({
      review_status: "confirmed",
      reviewed_at: new Date().toISOString(),
      pay_period: payPeriod || null,
    })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (documentError) {
    return { error: "We could not save your confirmation. Please try again." };
  }

  const { error } = await supabase
    .from("users")
    .update({
      salary_gross: grossSalary,
      salary_net: netSalary,
      salary_verified_at: new Date().toISOString(),
      salary_source_doc_id: documentId,
    })
    .eq("id", user.id);

  if (error) {
    return { error: "We could not save your income figures. Please try again." };
  }

  redirect(destination);
}
