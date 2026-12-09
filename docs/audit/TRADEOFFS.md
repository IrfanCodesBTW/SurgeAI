# Deliberate trade-offs — round 2

1. **The bus is removed, not built.** Nothing imported `backend/app/bus`, and the deterministic engine already owns every transition. Implementing a broker would add moving parts without changing a decision. Documentation now says so, and `scripts/check_claims.sh` guards the wording.
2. **No fake agent specialisation.** The five role narrators remain one `RoleAgent` class with distinct names, facts and fallback sentences. They do not negotiate. Prompting five separate ADK agents for the same explanation would add cost and latency without changing state, so it is documented rather than simulated.
3. **`engine.py` is not split yet.** Extracting orders/routing/hazards is a multi-commit refactor with real regression risk for S2. The round 2 effort went to measured fixes instead. This remains the largest structural debt.
4. **Graph data is not compressed yet.** `hyderabad-musi.graphml` (19 MB) and `roads.geojson` (11 MB) overlap. Deriving one from the other needs a reproducible build step and a routing-equivalence proof; skipping it avoids risking the 209,936 ms S2 ETA.
5. **Cloud Run is documented, not deployed.** Deployment needs the author's Google project, billing and IAM. The repository ships the Docker image, smoke script and copy-paste commands; it does not claim a live URL.
6. **Groq remains the demo default.** Gemini is the judging profile when a Google key exists. Making Gemini the unconditional default would risk free-tier 429s during a live demo.
7. **Coverage gate is ratcheted.** The backend starts at 74%; the gate is set at the measured level and raised as tests land. A 90% gate would fail today and block unrelated work.
8. **Screenshots are reused.** The 1280×720 live screenshot was captured against the redesigned UI before the final fixes. It is reused as the README hero image and is not presented as a post-fix capture.
