# Provider override — Groq primary, Command Code secondary

The user superseded the earlier DeepSeek-primary provider decision on 9 December 2026.

## Decision

| Priority | Provider | Model | Role |
| --- | --- | --- | --- |
| Primary | Groq OpenAI-compatible API | `qwen/qwen3.8-27b` | First live explanation attempt |
| Secondary | Command Code Provider API | `deepseek/deepseek-v4.1-flash` | Automatic fallback if Groq fails schema or transport |
| Judging path | Direct Google Gemini API | configured `GEMINI_MODEL` (`gemini-2.5-flash` alias) | Same ADK workflow; verified live |
| Recovery | Local deterministic rules | none | Offline/replay and final safe fallback |

`live_groq` is the demo default. When `GOOGLE_API_KEY` is configured, the dashboard preselects the `live_gemini` **judging profile** on load; the presenter can switch back to `live_groq`. `live_deepseek` remains available for a Command Code-only comparison. The deterministic route, capacity, stock, and approval checks remain authoritative in every mode.

The Gemini path uses ADK's `LlmAgent` with `GenerateContentConfig(response_mime_type="application/json", response_schema=Advice)`, so the provider is asked for the same strict schema the runtime validates locally. The schema still forbids extra keys and caps the summary at 250 characters.

## Observed evidence

- Groq model discovery returned GPT-OSS 20B/120B and Qwen/allam variants for the configured account.
- GPT-OSS 20B/120B exhausted daily token allowances or returned reasoning without usable `content`, so `qwen/qwen3.8-27b` became the primary model.
- A real Groq S2 explanation run produced four schema-valid `llm` decisions, all attributed to `groq / qwen/qwen3.8-27b`, with zero deterministic fallbacks.
- A separate live run exercised Command Code DeepSeek auto-fallback when Groq failed; those decisions were labeled `command_code`, not `fallback`.
- The preflight reports Groq, Command Code, and Gemini separately. All three passed; Gemini reported `gemini-3.5-flash-lite` for the configured `gemini-2.5-flash` alias.
- A live `live_gemini` S2 run produced four schema-valid decisions with zero deterministic fallbacks.

## Safety boundaries

- Groq and Command Code credentials exist only in the ignored local `.env`; they are never committed or sent through Vite variables.
- Provider-side JSON mode was removed for Groq because it rejected complex Route/Dispatcher/Fleet prompts; strict Pydantic validation still happens locally before any decision is accepted.
- A provider failure is retried within the bounded budget. If both live providers fail, the decision is labeled `fallback` and records no provider/model.
- A model response can never add a blocked edge, change stock, exceed capacity, approve an order, or move a vehicle.
