import type { RunMode, Snapshot } from "../api/types";
import { modeLabel } from "./format";

export interface ModeAvailabilityView {
  available: boolean;
  reason: string | null;
}

const READINESS_KEY: Partial<Record<RunMode, string>> = {
  live_groq: "groq",
  live_deepseek: "command_code",
  live_gemini: "gemini",
};

/**
 * Mode availability comes from `available_modes`, with `provider_readiness`
 * as a fallback for older snapshots. An empty state is treated as unknown, not
 * as a claim that live providers work.
 */
export function modeAvailability(
  snapshot: Snapshot | null,
  mode: RunMode,
): ModeAvailabilityView {
  const entry = snapshot?.available_modes.find((item) => item.mode === mode);
  if (entry) {
    return { available: entry.available, reason: entry.reason ?? null };
  }
  const key = READINESS_KEY[mode];
  if (!key) {
    return { available: true, reason: null };
  }
  const readiness = snapshot?.provider_readiness[key];
  if (readiness === undefined) {
    return { available: true, reason: null };
  }
  if (typeof readiness === "boolean") {
    return {
      available: readiness,
      reason: readiness ? null : `${modeLabel(mode)} is not configured.`,
    };
  }
  const available = readiness.available ?? readiness.configured ?? true;
  return {
    available,
    reason: available
      ? null
      : (readiness.reason ?? `${modeLabel(mode)} is not configured.`),
  };
}

export function providerStatus(
  snapshot: Snapshot | null,
  mode: RunMode | null,
): { label: string; available: boolean | null; detail: string | null } {
  if (!mode) {
    return { label: "No provider", available: null, detail: null };
  }
  if (mode === "offline_sim") {
    return {
      label: "Offline rules",
      available: true,
      detail: "No outbound model calls",
    };
  }
  if (mode === "replay") {
    return {
      label: "Recorded",
      available: true,
      detail: "No new provider calls",
    };
  }
  const key = READINESS_KEY[mode];
  if (!key) {
    return { label: modeLabel(mode), available: null, detail: null };
  }
  const readiness = snapshot?.provider_readiness[key];
  if (readiness === undefined) {
    return {
      label: modeLabel(mode),
      available: null,
      detail: "Readiness unknown",
    };
  }
  if (typeof readiness === "boolean") {
    return {
      label: modeLabel(mode),
      available: readiness,
      detail: readiness ? "Configured" : "Not configured",
    };
  }
  return {
    label: modeLabel(mode),
    available: readiness.available ?? readiness.configured ?? null,
    detail: readiness.model_id ?? readiness.reason ?? null,
  };
}
