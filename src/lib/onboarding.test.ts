import { describe, expect, it } from "vitest";
import { matchesEmployeeIdPattern } from "./onboarding";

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
