"use client";

import { useActionState } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDetailsAction, type StepState } from "../actions";

const INITIAL: StepState = {};

/**
 * About you (BUILD-PLAN 3.3, step 1): name and phone, and nothing else.
 *
 * Two fields a member knows by heart, so this step takes seconds. The name is what each
 * cooperative sees on its list; the phone is how it reaches them.
 */
export function DetailsForm({ name, phone }: { name: string | null; phone: string | null }) {
  const [state, formAction, pending] = useActionState(saveDetailsAction, INITIAL);

  return (
    <div className="pt-10">
      <h1 className="type-page-title text-text">About you</h1>
      <p className="type-body mt-3 text-text-secondary">
        Your cooperatives see your name on their member list, and use your phone number to reach
        you.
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

      <form action={formAction} className="mt-10 flex flex-col gap-5" noValidate>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            name="name"
            defaultValue={name ?? ""}
            autoComplete="name"
            autoFocus
            required
            aria-invalid={Boolean(state.fieldErrors?.name)}
            aria-describedby={state.fieldErrors?.name ? "name-error" : undefined}
          />
          <FieldError id="name-error" message={state.fieldErrors?.name} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="phone">Phone number</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            defaultValue={phone ?? ""}
            autoComplete="tel"
            placeholder="0803 123 4567"
            required
            aria-invalid={Boolean(state.fieldErrors?.phone)}
            aria-describedby={state.fieldErrors?.phone ? "phone-error" : undefined}
          />
          <FieldError id="phone-error" message={state.fieldErrors?.phone} />
        </div>

        <Button type="submit" disabled={pending} className="mt-5 w-full">
          {pending ? "Saving…" : "Continue"}
          {pending ? null : <ArrowRight className="size-4" aria-hidden strokeWidth={2.5} />}
        </Button>
      </form>
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="type-caption text-danger">
      {message}
    </p>
  );
}
