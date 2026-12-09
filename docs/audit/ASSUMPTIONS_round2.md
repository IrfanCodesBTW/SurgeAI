# Round 2 assumptions

1. **License.** The repository had no license. MIT is added because it is the most common permissive choice for a college demo; the author may replace it.
2. **Branching.** Batch 0 landed on the existing `feat/ui-rovr-redesign` branch. Batch 1 is `fix/batch-1-truth`; later batches use `fix/batch-N-<topic>`. No history rewrite and no push from this session.
3. **Replay.** The rename changed the `uuid5` namespace to `surgeai:`. S2 was re-recorded and committed as `chore(replay)`; the hero ETA must remain 209,936 ms and the detour edge sequence unchanged.
4. **Agent claims.** The code has five role narrators over one deterministic engine, not five autonomous agents. Documentation is rewritten to say that. The bus stub is deleted rather than implementing an unused bus.
5. **Dead code.** `surgeai_mode` and `validate_facts_json` had no consumers and are removed. The five narrator subclasses stay because tests and the decision trace depend on their names.
6. **Weather.** The dry S2 fixture stays at 0 mm. Any precipitation rule is opt-in above a threshold and must not change the recorded hero run.
7. **Google.** A Gemini judging profile may preselect `live_gemini` when a Google key exists, but Groq remains the demo default and offline remains the no-key default. Cloud Run deployment requires the user's account and stays a human step.
8. **Scope.** Out-of-scope items from the README (payments, real suppliers, real dispatch, mobile, authentication, official incident feeds) remain out of scope and are not penalised as missing product features.
9. **Evidence.** Every claim in the round 2 summary must point at a command output under `docs/audit/evidence/round2/` or a committed test. Unrun live calls stay labelled unverified.
