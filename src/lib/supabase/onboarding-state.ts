import { createClient, getRequestUser } from "@/lib/supabase/server";
import type { OnboardingState } from "@/lib/onboarding";

/** One cooperative the member has joined (or asked to join), and the member ID it asks for. */
export type MemberIdNeed = {
  membershipId: string;
  cooperativeName: string;
  /** What this cooperative calls the number ("Member ID" unless it says otherwise). */
  label: string;
  pattern: string | null;
  required: boolean;
  /** The number already on file with this cooperative, if any. */
  current: string | null;
};

export type OnboardingContext = {
  userId: string;
  name: string | null;
  phone: string | null;
  memberIds: MemberIdNeed[];
  state: OnboardingState;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The member ID each joined cooperative asks for (D034: a per-cooperative label, an optional
 * pattern, and whether it is required).
 *
 * Those columns arrive with migration 20261204090000. Until it is applied (a Preview runs
 * against the shared database before the chain merges), the read fails on the missing columns
 * and this falls back to the R1 rule: the institution's label and pattern, required where there
 * is an institution, and the account-wide ID as the number on file. That is exactly what the
 * migration backfills, so the screen means the same thing either side of it.
 */
async function loadMemberIdNeeds(
  supabase: Supabase,
  userId: string,
  accountId: string | null,
): Promise<MemberIdNeed[]> {
  const current = await supabase
    .from("cooperative_memberships")
    .select(
      "id, member_number, status, cooperatives(name, member_id_label, member_id_pattern, member_id_required)",
    )
    .eq("user_id", userId)
    .neq("status", "suspended")
    .order("created_at");

  if (!current.error) {
    return (current.data ?? []).map((row) => {
      const cooperative = Array.isArray(row.cooperatives) ? row.cooperatives[0] : row.cooperatives;
      return {
        membershipId: row.id,
        cooperativeName: cooperative?.name ?? "Your cooperative",
        label: cooperative?.member_id_label ?? "Member ID",
        pattern: cooperative?.member_id_pattern ?? null,
        required: Boolean(cooperative?.member_id_required),
        current: row.member_number ?? null,
      };
    });
  }

  const legacy = await supabase
    .from("cooperative_memberships")
    .select(
      "id, status, cooperatives(name, organizations(employee_id_label, employee_id_pattern))",
    )
    .eq("user_id", userId)
    .neq("status", "suspended")
    .order("created_at");

  return (legacy.data ?? []).map((row) => {
    const cooperative = Array.isArray(row.cooperatives) ? row.cooperatives[0] : row.cooperatives;
    const institution = Array.isArray(cooperative?.organizations)
      ? cooperative?.organizations[0]
      : cooperative?.organizations;
    return {
      membershipId: row.id,
      cooperativeName: cooperative?.name ?? "Your cooperative",
      label: institution?.employee_id_label ?? "Member ID",
      pattern: institution?.employee_id_pattern ?? null,
      required: Boolean(institution),
      current: accountId,
    };
  });
}

/**
 * Everything an onboarding screen needs about the signed-in member, in one place.
 *
 * Returns null when nobody is signed in, so each page can redirect rather than render a shell
 * around nothing. Every read goes through RLS on the anon key: a member sees their own rows
 * because the policy allows it, not because the query filters for it.
 */
export async function loadOnboardingContext(): Promise<OnboardingContext | null> {
  const supabase = await createClient();

  const user = await getRequestUser();
  if (!user) return null;

  const [{ data: profile }, { data: documents }] = await Promise.all([
    supabase
      .from("users")
      .select("name, phone, employee_id, salary_verified_at")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("documents").select("id").eq("user_id", user.id).limit(1),
  ]);

  if (!profile) return null;

  const memberIds = await loadMemberIdNeeds(supabase, user.id, profile.employee_id);

  return {
    userId: user.id,
    name: profile.name,
    phone: profile.phone,
    memberIds,
    state: {
      hasName: Boolean(profile.name?.trim()),
      hasMembership: memberIds.length > 0,
      missingRequiredMemberId: memberIds.some((need) => need.required && !need.current),
      hasUploadedPayslip: (documents?.length ?? 0) > 0,
      salaryConfirmed: Boolean(profile.salary_verified_at),
    },
  };
}
