# ReliefSwarm

A college demo for coordinating flood relief across a simulated fleet and regional suppliers near Hyderabad. The five agents, routing and simulation behavior are specified in the [build plan](docs/10_BUILD_PLAN.md).

## Local development

Requires Python 3.12 through uv and a Node release supported by the frontend manifests.

```sh
make setup
make check
make dev
```

The developer shell opens at http://127.0.0.1:5173. The local API health route is http://127.0.0.1:8000/healthz. Phase 1 provides the scaffold and input checks. The simulation and judge dashboard are later phases.

For a live model preflight, copy `.env.example` to `.env` if it does not already exist and set `COMMAND_CODE_API_KEY` and `GOOGLE_API_KEY` locally. Set `GEMINI_MODEL` if your project uses a specific supported Gemini model. Run `make preflight` to check the same structured response through ADK for both providers. The command reports model, status, elapsed time and package versions without printing the credentials or provider responses.

See [API requirements](ReliefSwarm%20Research%20and%20API%20Requirements.md) and the [Phase 1 report](docs/reports/phase_1.md) for the input sources, validation output, and pending work.
