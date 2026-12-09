import { describe, expect, it } from "vitest";
import { computePermissions, type PermissionInput } from "./permissions";

function input(overrides: Partial<PermissionInput> = {}): PermissionInput {
  return {
    mode: "offline_sim",
    scenarioId: "S2",
    runActive: true,
    status: "paused",
    apiReady: true,
    recovering: false,
    pending: {},
    ...overrides,
  };
}

describe("command permission matrix", () => {
  it("allows all interactive commands when ready and paused", () => {
    const permissions = computePermissions(input());
    expect(permissions.start).toBe(true);
    expect(permissions.play).toBe(true);
    expect(permissions.pause).toBe(false);
    expect(permissions.reset).toBe(true);
    expect(permissions.speed).toBe(true);
    expect(permissions.flood).toBe(true);
    expect(permissions.addDemand).toBe(true);
    expect(permissions.approve).toBe(true);
    expect(permissions.reject).toBe(true);
    expect(permissions.readOnly).toBe(false);
  });

  it("permits only play, pause and speed in recorded replay", () => {
    const paused = computePermissions(input({ mode: "replay" }));
    expect(paused.start).toBe(true);
    expect(paused.play).toBe(true);
    expect(paused.pause).toBe(false);
    expect(paused.speed).toBe(true);
    expect(paused.reset).toBe(false);
    expect(paused.flood).toBe(false);
    expect(paused.addDemand).toBe(false);
    expect(paused.approve).toBe(false);
    expect(paused.reject).toBe(false);
    expect(paused.readOnly).toBe(true);
    expect(paused.mutationsReason).toContain("read-only");

    const running = computePermissions(
      input({ mode: "replay", status: "running" }),
    );
    expect(running.play).toBe(false);
    expect(running.pause).toBe(true);
  });

  it("blocks every command while the snapshot is recovering", () => {
    const permissions = computePermissions(
      input({ recovering: true, status: "running" }),
    );
    expect(permissions.start).toBe(false);
    expect(permissions.play).toBe(false);
    expect(permissions.pause).toBe(false);
    expect(permissions.speed).toBe(false);
    expect(permissions.flood).toBe(false);
    expect(permissions.approve).toBe(false);
    expect(permissions.reason).toContain("Recovering");
  });

  it("blocks commands until the API snapshot is ready", () => {
    const permissions = computePermissions(input({ apiReady: false }));
    expect(permissions.start).toBe(false);
    expect(permissions.play).toBe(false);
    expect(permissions.reason).toContain("dashboard API");
  });

  it("blocks the command already in flight", () => {
    const permissions = computePermissions(
      input({ pending: { start: true, flood: true, approval: true } }),
    );
    expect(permissions.start).toBe(false);
    expect(permissions.flood).toBe(false);
    expect(permissions.approve).toBe(false);
    expect(permissions.reject).toBe(false);
  });

  it("requires a run and S2 for the medical demand extension", () => {
    expect(
      computePermissions(input({ scenarioId: "S3" })).addDemand,
    ).toBe(false);
    expect(
      computePermissions(input({ runActive: false })).addDemand,
    ).toBe(false);
  });

  it("disables plan mutations but keeps reset after completion", () => {
    const permissions = computePermissions(input({ status: "completed" }));
    expect(permissions.play).toBe(false);
    expect(permissions.pause).toBe(false);
    expect(permissions.flood).toBe(false);
    expect(permissions.addDemand).toBe(false);
    expect(permissions.reset).toBe(true);
  });

  it("keeps replay play/pause disabled without a run", () => {
    const permissions = computePermissions(
      input({ mode: "replay", runActive: false, status: null }),
    );
    expect(permissions.play).toBe(false);
    expect(permissions.pause).toBe(false);
    expect(permissions.start).toBe(true);
  });
});
