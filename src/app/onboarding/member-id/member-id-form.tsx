"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { springStandard } from "@/lib/motion";
import { matchesEmployeeIdPattern, normaliseEmployeeId } from "@/lib/onboarding";
import type { MemberIdNeed } from "@/lib/supabase/onboarding-state";
import { saveMemberIdsAction, type StepState } from "../actions";

const INITIAL: StepState = {};

/**
 * Member ID (BUILD-PLAN 3.3, step 3): the number each joined cooperative knows the member by.
 *
 * One field per cooperative, labelled with that cooperative's own word for it (D034). Optional
 * unless the cooperative requires it; when none does, "Skip for now" is right beside Continue.
 * A field confirms itself with a check the moment it holds a valid value.
 */
export function MemberIdForm({ needs }: { needs: MemberIdNeed[] }) {
  const reduceMotion = useReducedMotion();
  const [state, formAction, pending] = useActionState(saveMemberIdsAction, INITIAL);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(needs.map((need) => [need.membershipId, need.current ?? ""])),
  );

  // Skipping is offered only when no cooperative is still waiting on a required ID.
  const anyRequired = needs.some((need) => need.required && !need.current);
  const blocked = needs.some((need) => {
    const value = values[need.membershipId] ?? "";
    if (!value) return need.required;
    return !matchesEmployeeIdPattern(value, need.pattern);
  });

  return (
    <div className="pt-10">
      <h1 className="type-page-title text-text">Your member ID</h1>
      <p className="type-body mt-3 text-text-secondary">
        The number your cooperative already knows you by. It links you to the records they hold
        about you, such as your savings.
        {anyRequired ? null : " If you do not have it to hand, skip this: your cooperative can add it for you."}
      </p>

      {state.error ? (
        <p
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-card border border-danger/30 px-4 py-3 type-secondary text-danger"
          style={{ backgroundColor: "color-mix(in srgb, var(--clarix-danger) 8%, transparent)" }}
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden strokeWidth={2} />
          {state.error}
        </p>
      ) : null}

      <form action={formAction} className="mt-10 flex flex-col gap-6" noValidate>
        {needs.map((need, index) => {
          const field = `memberId:${need.membershipId}`;
          const id = `member-id-${index}`;
          const value = values[need.membershipId] ?? "";
          const valid = value !== "" && matchesEmployeeIdPattern(value, need.pattern);
          const error = state.fieldErrors?.[field];

          return (
            <div key={need.membershipId} className="flex flex-col gap-2">
              <Label htmlFor={id} className="flex items-baseline justify-between gap-3">
                <span>
                  {need.cooperativeName}
                  <span className="text-text-muted"> · {need.label}</span>
                </span>
                <span className="shrink-0 type-caption text-text-muted">
                  {need.required ? "Required" : "Optional"}
                </span>
              </Label>

              <div className="relative">
                <Input
                  id={id}
                  name={field}
                  autoComplete="off"
                  autoFocus={index === 0}
                  value={value}
                  onChange={(event) =>
                    setValues((previous) => ({
                      ...previous,
                      [need.membershipId]: normaliseEmployeeId(event.target.value),
                    }))
                  }
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${id}-error` : undefined}
                  className="pr-12 tabular"
                />

                {valid && !error ? (
                  <motion.span
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.7 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={reduceMotion ? { duration: 0 } : springStandard}
                    className="absolute inset-y-0 right-4 flex items-center text-emerald"
                    aria-hidden
                  >
                    <Check className="size-4" strokeWidth={3} />
                  </motion.span>
                ) : null}
              </div>

              {error ? (
                <p id={`${id}-error`} role="alert" className="type-caption text-danger">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}

        <div className="mt-4 flex items-center gap-4">
          <Button type="submit" disabled={blocked || pending} className="flex-1">
            {pending ? "Saving…" : "Continue"}
            {pending ? null : <ArrowRight className="size-4" aria-hidden strokeWidth={2.5} />}
          </Button>

          {anyRequired ? null : (
            <Button variant="tertiary" render={<Link href="/onboarding/payslip" />}>
              Skip for now
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
