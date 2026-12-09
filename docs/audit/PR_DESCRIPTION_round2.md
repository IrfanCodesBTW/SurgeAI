## Summary

Round 2 hardening of Surge AI for the seven-parameter audit. This PR makes the documentation truthful, closes the security and CI gaps, reduces the initial bundle, puts Gemini in the judging path, makes weather affect routing, and adds browser-level testing and accessibility checks.

## Changes

- **Truth:** removed the unused bus stub; rewrote README, architecture and role specs; added `scripts/check_claims.sh`.
- **Security:** headers, rate limit, body/key/ID caps, non-root container, pinned actions, Dependabot, CodeQL, gitleaks, `pip-audit`, `npm audit`.
- **Efficiency:** lazy map chunk, unused axe asset removed, one transaction per command, bundle-size gate.
- **Google:** Gemini judging profile, ADK structured output, Cloud Run/Secret Manager commands.
- **Alignment:** weather sample selection by simulated time, bridge risk, routing cost, decision trace.
- **Testing:** Playwright S2 hero flow, axe on two states, keyboard map panning, adapter and stream tests, coverage gates.

## Verification

```sh
make check          # 65 backend + 69 frontend tests, coverage gates
make e2e            # Playwright + axe
docker build -t surge-ai:round2 .
BASE_URL=http://127.0.0.1:8000 python3 scripts/smoke.py
```

## Evidence

- `docs/audit/GRADE_round_2.md`
- `docs/audit/SUMMARY_round2.md`
- `docs/audit/evidence/round2/`
- `docs/audit/HUMAN_STEPS_round2.md`

## Risks

- Cloud Run is not deployed; the SQLite filesystem is ephemeral.
- Colour contrast is verified from tokens because axe cannot resolve translucent card layers.
- The engine remains a single large module.
