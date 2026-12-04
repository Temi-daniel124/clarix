import { describe, expect, it } from "vitest";
import { isOnboardingComplete, matchesEmployeeIdPattern, nextOnboardingStep } from "./onboarding";

describe("matchesEmployeeIdPattern", () => {
  it("checks an ID against the cooperative's pattern", () => {
    expect(matchesEmployeeIdPattern("204817", "^[0-9]{6}$")).toBe(true);
    expect(matchesEmployeeIdPattern("20481", "^[0-9]{6}$")).toBe(false);
  });

  it("accepts any non-empty ID when there is no pattern (D034)", () => {
    expect(matchesEmployeeIdPattern(" B-012 ", null)).toBe(true);
    expect(matchesEmployeeIdPattern("   ", null)).toBe(false);
  });

  it("fails closed on a malformed pattern", () => {
    expect(matchesEmployeeIdPattern("204817", "([")).toBe(false);
  });
});

describe("onboarding without income (BUILD-PLAN 3.3)", () => {
  const fresh = {
    hasName: false,
    hasMembership: false,
    missingRequiredMemberId: false,
    hasUploadedPayslip: false,
    salaryConfirmed: false,
  };

  it("asks for a name first, then cooperatives", () => {
    expect(nextOnboardingStep(fresh)).toBe("details");
    expect(nextOnboardingStep({ ...fresh, hasName: true })).toBe("cooperatives");
  });

  it("reaches home with a name alone: no member ID, no cooperative, no income", () => {
    expect(isOnboardingComplete({ ...fresh, hasName: true })).toBe(true);
    expect(nextOnboardingStep({ ...fresh, hasName: true, hasMembership: true })).toBeNull();
  });

  it("holds a member back only for a member ID a cooperative requires", () => {
    const state = { ...fresh, hasName: true, hasMembership: true, missingRequiredMemberId: true };
    expect(isOnboardingComplete(state)).toBe(false);
    expect(nextOnboardingStep(state)).toBe("member-id");
  });

  it("never requires proof of income", () => {
    const state = { ...fresh, hasName: true, hasMembership: true };
    expect(isOnboardingComplete(state)).toBe(true);
    expect(isOnboardingComplete({ ...state, salaryConfirmed: true })).toBe(true);
  });
});
