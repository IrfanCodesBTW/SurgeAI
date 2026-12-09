# Phase 4 verification

This checkpoint adds the five role agents and the bounded live-model narrator. Deterministic decisions remain authoritative; model output can only explain facts already validated by the engine.

## Implemented

- Explicit Hazard, Fleet, Supplier, Route, and Dispatcher role agents.
- Strict JSON `Advice` output model with a 250-character summary limit and role-specific advisory fields.
- Groq HTTP adapter as the primary live path, Command Code DeepSeek through LiteLLM/ADK as the automatic secondary, and direct Gemini through the Google API for judging.
- Four-second attempt bound, one retry, strict validation, and deterministic fallback.
- Live success records source `llm` with `command_code` or `gemini`; failed output records `fallback` with no provider/model label.
- Offline/replay roles record source `rule` and make zero outbound calls.
- Separate LLM attempt, valid-response, and fallback counters.
- Hero S2 closure/replan explanations now flow through Hazard, Route, Dispatcher, and Fleet agents; replacement resourcing and S4 transfer use Supplier and Fleet roles.

## Verification

```text
ruff check --no-cache app tests        PASS
mypy                                   PASS (37 source files)
pytest                                 31 passed
```

Focused tests prove successful model attribution, provider/model presence, attempt and response counters, two-attempt fallback, invalid-JSON rejection, and all five role names.

## Live gate

The real provider acceptance test is **not run**. The machine has no Command Code or Google credential, and the optional ADK/LiteLLM install did not complete. Unit tests use injected narrators and do not masquerade as live evidence. `make preflight` and the gated T15 rehearsal remain release dependencies.
