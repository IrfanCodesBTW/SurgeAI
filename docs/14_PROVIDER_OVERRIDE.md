# Provider override — Groq primary, Command Code secondary

The user superseded the earlier DeepSeek-primary provider decision on 9 December 2026.

## Decision

| Priority | Provider | Model | Role |
| --- | --- | --- | --- |
| Primary | Groq OpenAI-compatible API | `openai/gpt-oss-20b` | First live explanation attempt |
| Secondary | Command Code Provider API | `deepseek/deepseek-v4.1-flash` | Automatic fallback if Groq fails schema or transport |
| Judging path | Direct Google Gemini API | configured `GEMINI_MODEL` | Same ADK workflow; remains unavailable without a Google key |
| Recovery | Local deterministic rules | none | Offline/replay and final safe fallback |

`live_groq` is the primary live run mode. `live_deepseek` remains available for a Command Code-only comparison. The deterministic route, capacity, stock, and approval checks remain authoritative in every mode.

## Observed evidence

- Groq model discovery returned `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, and Qwen/allam variants for the configured account.
- A real Groq S2 explanation run produced four schema-valid `llm` decisions, all attributed to `groq / openai/gpt-oss-20b`, with zero deterministic fallbacks.
- A real Command Code S2 run produced four schema-valid decisions attributed to `command_code / deepseek/deepseek-v4.1-flash`.
- The preflight reports Groq, Command Code, and Gemini separately. Gemini remains blocked by a missing Google credential.

## Safety boundaries

- Groq and Command Code credentials exist only in the ignored local `.env`; they are never committed or sent through Vite variables.
- Provider-side JSON mode was removed for Groq because it rejected complex Route/Dispatcher/Fleet prompts; strict Pydantic validation still happens locally before any decision is accepted.
- A provider failure is retried within the bounded budget. If both live providers fail, the decision is labeled `fallback` and records no provider/model.
- A model response can never add a blocked edge, change stock, exceed capacity, approve an order, or move a vehicle.
