import type { Decision, ProviderId, RunMode } from "../api/types";

export type BadgeTone =
  | "groq"
  | "deepseek"
  | "gemini"
  | "fallback"
  | "rule"
  | "live"
  | "unknown";

export interface ProvenanceBadge {
  label: string;
  tone: BadgeTone;
  title: string;
  recorded: boolean;
}

const PROVIDER_LABELS: Record<ProviderId, string> = {
  groq: "Groq",
  command_code: "DeepSeek",
  gemini: "Gemini",
};

export function providerLabel(provider: string | null | undefined): string {
  if (provider === "groq" || provider === "command_code" || provider === "gemini") {
    return PROVIDER_LABELS[provider];
  }
  return provider ? provider : "unknown provider";
}

/**
 * Resolve the displayed provenance badge. DeepSeek and Gemini are shown only
 * for an LLM decision whose provider matches exactly. A replay run keeps the
 * original source badge and also carries `recorded: true` so the panel can
 * show the explicit recorded-content banner.
 */
export function decisionBadge(
  decision: Pick<Decision, "source" | "provider" | "model_id">,
  runMode: RunMode | null = null,
): ProvenanceBadge {
  const recorded = runMode === "replay";
  const modelNote = decision.model_id ? ` · ${decision.model_id}` : "";

  if (decision.source === "llm") {
    if (decision.provider === "groq") {
      return {
        label: "Groq",
        tone: "groq",
        title: `Live Groq response${modelNote}`,
        recorded,
      };
    }
    if (decision.provider === "command_code") {
      return {
        label: "DeepSeek",
        tone: "deepseek",
        title: `Live model response via Command Code${modelNote}`,
        recorded,
      };
    }
    if (decision.provider === "gemini") {
      return {
        label: "Gemini",
        tone: "gemini",
        title: `Live model response via Google Gemini${modelNote}`,
        recorded,
      };
    }
    return {
      label: "Live model",
      tone: "live",
      title: `Live model response from ${providerLabel(decision.provider)}${modelNote}`,
      recorded,
    };
  }

  if (decision.source === "fallback") {
    return {
      label: "Fallback",
      tone: "fallback",
      title: "Deterministic local fallback; no live model response was used",
      recorded,
    };
  }

  if (decision.source === "rule") {
    return {
      label: "Rule",
      tone: "rule",
      title: "Deterministic local rule; no outbound model call",
      recorded,
    };
  }

  return {
    label: "Unattributed",
    tone: "unknown",
    title: `Unknown decision source: ${String(decision.source)}`,
    recorded,
  };
}
