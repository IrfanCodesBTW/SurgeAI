# Trade-offs

- **Runtime data dominates the image.** The graph (20 MB), map layer (11 MB) and replay (5 MB) are required to run S2, the dashboard and replay. Excluding them would break the demo; converting formats is a feature change, not cleanup.
- **The image is still 347 MB on disk** because the `uv:python3.12-bookworm-slim` base is large. The application payload is 58 MB. A distroless or Alpine Python base could shrink it further but risks binary compatibility with `networkx`, `pydantic-core` and `google-adk`.
- **Third-party test files remain inside `.venv`.** Pruning `site-packages/*/tests` saves under 1 MB and can break packages; not worth the risk.
- **The README ships in the image** because `pyproject.toml` references it. Removing it would require changing project metadata.
- **Two screenshots were deleted.** They had zero references and were superseded by newer captures; the audit trail remains in git history.
- **No history rewrite.** The duplicate replay blob costs ~5 MB of clone size but rewriting history is riskier than the benefit.
