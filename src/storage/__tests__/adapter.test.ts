import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine/defaults";
import type { SavedPlan } from "../../lib/pb";
import { getErrorMessage, isUnauthorizedError } from "../adapter";
import { toStoredPlan } from "../pocketbase";

describe("getErrorMessage", () => {
  it("extracts nested PocketBase field validation messages", () => {
    const pbError = {
      message: "Failed to create record.",
      data: {
        data: {
          email: { code: "validation_not_unique", message: "Value must be unique." },
          password: { code: "validation_min_text_constraint", message: "Must be at least 8 character(s)." },
        },
      },
    };

    expect(getErrorMessage(pbError, "Fallback")).toBe(
      "Failed to create record. (email: Value must be unique. password: Must be at least 8 character(s).)",
    );
  });

  it("falls back cleanly on plain strings, objects, and unknown values", () => {
    expect(getErrorMessage("Network offline", "Fallback")).toBe("Network offline");
    expect(getErrorMessage({ message: "Invalid login" }, "Fallback")).toBe("Invalid login");
    expect(getErrorMessage(null, "Fallback")).toBe("Fallback");
  });
});

describe("isUnauthorizedError", () => {
  it("matches only status 401 errors", () => {
    expect(isUnauthorizedError({ status: 401 })).toBe(true);
    expect(isUnauthorizedError({ status: 400 })).toBe(false);
    expect(isUnauthorizedError(null)).toBe(false);
  });
});

describe("a plan from the server", () => {
  const record: SavedPlan = { ...getDefaultPlan(), id: "a", name: "Plan", created: "", updated: "" };
  it("brings its versions along", () => {
    const versions = [{ id: "v", name: "Later", changes: { retirementAge: 66 } }];
    expect(toStoredPlan({ ...record, versions }).plan.versions).toEqual(versions);
  });
  it("from before there were versions has none", () => {
    expect(toStoredPlan({ ...record, versions: null }).plan).not.toHaveProperty("versions");
    expect(toStoredPlan({ ...record, versions: null }).plan).toEqual(getDefaultPlan());
  });
});
