# Assumptions

- The repository is being renamed from ReliefSwarm to Surge AI; code, container service, package names and docs now use Surge AI. Existing provider contracts and scenarios are unchanged.
- MIT is the licence unless the owner changes it. Bundled OpenStreetMap-derived data remains ODbL-attributed and Open-Meteo samples keep their attribution.
- The primary deployment target is Google Cloud Run with a single instance for the demo; SQLite durability is explicitly not claimed there.
- Cloud Run, Artifact Registry, Secret Manager, Workload Identity Federation, branch protection and the GitHub Release require the owner's credentials and are recorded as human steps, never as completed.
- Provider keys are supplied via the ignored `.env` locally or Secret Manager in the cloud. No keys are committed.
- The demo default mode is `offline_sim` with `live_gemini` available for the judged path; Groq remains the primary live provider when configured.
