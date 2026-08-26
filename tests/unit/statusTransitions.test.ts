import { describe, expect, it } from "vitest";
import { assertValidTransition } from "../../src/services/ticket/statusTransitions.js";

describe("assertValidTransition", () => {
  it.each([
    ["OPEN", "IN_PROGRESS"],
    ["IN_PROGRESS", "RESOLVED"],
    ["IN_PROGRESS", "OPEN"],
    ["RESOLVED", "CLOSED"],
    ["RESOLVED", "IN_PROGRESS"],
    ["CLOSED", "OPEN"],
  ] as const)("allows %s -> %s", (from, to) => {
    expect(() => assertValidTransition(from, to)).not.toThrow();
  });

  it.each([
    ["CLOSED", "IN_PROGRESS"],
    ["CLOSED", "RESOLVED"],
    ["OPEN", "RESOLVED"],
    ["OPEN", "CLOSED"],
    ["RESOLVED", "OPEN"],
    ["IN_PROGRESS", "CLOSED"],
  ] as const)("rejects %s -> %s", (from, to) => {
    expect(() => assertValidTransition(from, to)).toThrow(/INVALID_STATUS_TRANSITION|cannot transition/);
  });

  it("rejects a no-op transition to the same status", () => {
    expect(() => assertValidTransition("OPEN", "OPEN")).toThrow();
  });
});
