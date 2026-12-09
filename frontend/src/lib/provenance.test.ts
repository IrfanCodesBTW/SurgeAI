import { describe, expect, it } from "vitest";
import { decisionBadge } from "./provenance";

describe("decision provenance badges", () => {
  it("shows Groq only for an LLM decision from groq", () => {
    const badge = decisionBadge({
      source: "llm",
      provider: "groq",
      model_id: "openai/gpt-oss-20b",
    });
    expect(badge.label).toBe("Groq");
    expect(badge.tone).toBe("groq");
    expect(badge.recorded).toBe(false);
  });

  it("shows DeepSeek only for an LLM decision from command_code", () => {
    const badge = decisionBadge({
      source: "llm",
      provider: "command_code",
      model_id: "deepseek/deepseek-v4.1-flash",
    });
    expect(badge.label).toBe("DeepSeek");
    expect(badge.tone).toBe("deepseek");
    expect(badge.title).toContain("Command Code");
    expect(badge.recorded).toBe(false);
  });

  it("shows Gemini only for an LLM decision from gemini", () => {
    const badge = decisionBadge({ source: "llm", provider: "gemini" });
    expect(badge.label).toBe("Gemini");
    expect(badge.tone).toBe("gemini");
  });

  it("does not borrow a provider label for another live provider", () => {
    const badge = decisionBadge({ source: "llm", provider: "local_endpoint" });
    expect(badge.label).toBe("Live model");
    expect(badge.tone).toBe("live");
  });

  it("labels fallback and rule decisions without a model claim", () => {
    expect(
      decisionBadge({ source: "fallback", provider: null }).label,
    ).toBe("Fallback");
    expect(decisionBadge({ source: "rule", provider: null }).label).toBe(
      "Rule",
    );
    expect(
      decisionBadge({ source: "rule", provider: "gemini" }).label,
    ).toBe("Rule");
  });

  it("keeps the original badge and adds recorded state in replay", () => {
    const badge = decisionBadge(
      { source: "llm", provider: "command_code" },
      "replay",
    );
    expect(badge.label).toBe("DeepSeek");
    expect(badge.recorded).toBe(true);
  });

  it("does not attribute an unknown source", () => {
    expect(decisionBadge({ source: "mystery", provider: null }).label).toBe(
      "Unattributed",
    );
  });
});
