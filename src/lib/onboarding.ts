/**
 * Member onboarding (BUILD-PLAN 3.3, D034/D035): the step sequence and where an account belongs.
 *
 * About you (name and phone), then the cooperatives you belong to, then the member ID each of them
 * knows you by, then proof of income. Only the first is required to reach home. A member ID is
 * required only by a cooperative that says so; proof of income is never required, and without it
 * the repayment limit reads "Not assessed yet" and an application is stored for review (D040).
 * The Welcome Tour sits outside the numbered steps: it is skippable orientation, not a step.
 *
 * Which step someone lands on is derived from their record rather than stored as a cursor, so a
 * member who stops on one device resumes in the right place on another.
 */

export const ONBOARDING_STEPS = [
  { slug: "account", label: "Account created", href: null },
  { slug: "details", label: "About you", href: "/onboarding/details" },
  { slug: "cooperatives", label: "Your cooperatives", href: "/onboarding/cooperatives" },
  { slug: "member-id", label: "Member ID", href: "/onboarding/member-id" },
  { slug: "payslip", label: "Proof of income", href: "/onboarding/payslip" },
] as const;

export type OnboardingStepSlug = (typeof ONBOARDING_STEPS)[number]["slug"];

export type OnboardingState = {
  hasName: boolean;
  hasMembership: boolean;
  /** A cooperative they belong to requires a member ID and does not have one from them yet. */
  missingRequiredMemberId: boolean;
  hasUploadedPayslip: boolean;
  salaryConfirmed: boolean;
};

/** The step a returning account resumes on, or null when there is nothing left to ask. */
export function nextOnboardingStep(state: OnboardingState): OnboardingStepSlug | null {
  if (!state.hasName) return "details";
  if (!state.hasMembership) return "cooperatives";
  if (state.missingRequiredMemberId) return "member-id";
  return null;
}

/** True once home can stand on its own: a name, and every member ID a cooperative insists on. */
export function isOnboardingComplete(state: OnboardingState): boolean {
  return state.hasName && !state.missingRequiredMemberId;
}

export function stepIndex(slug: OnboardingStepSlug): number {
  return ONBOARDING_STEPS.findIndex((step) => step.slug === slug);
}

/**
 * Validates a member ID against the pattern its cooperative (or institution) sets, if any.
 * The pattern is data, not code, so a cooperative's rule is a row rather than a release.
 */
export function matchesEmployeeIdPattern(value: string, pattern: string | null): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  // No pattern: any non-empty ID (D034, a cooperative's pattern is optional).
  if (pattern === null) return true;

  try {
    return new RegExp(pattern).test(trimmed);
  } catch {
    // A malformed pattern must not let anything through: fail closed, and let the Super Admin
    // screen that sets it be where a bad pattern surfaces.
    return false;
  }
}

/** Strips anything the pattern would reject anyway, so the field stays tidy as it is typed. */
export function normaliseEmployeeId(value: string): string {
  return value.replace(/[^0-9A-Za-z-]/g, "").toUpperCase();
}
