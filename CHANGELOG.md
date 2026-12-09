# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-09

### Added

- Full-bleed Surge AI operations dashboard with floating cards, context-aware truck/camp/road detail, Live/Risk/Routes layers, compact scorecard and decision dock.
- Locally bundled Plus Jakarta Sans and JetBrains Mono; light map palette, truck clustering, selected-entity halo, hazard pulse and local fonts.
- Recorded-event replay from committed per-tick snapshots and event envelopes, with provider-free playback and read-only mutation rejection.
- `/readyz` readiness endpoint, production security headers, explicit CORS configuration and `APP_ENV` switch.
- Non-root production image honouring `PORT`, read-only Compose runtime, `make smoke`, and a behavioural smoke script usable against Cloud Run.

### Changed

- Renamed the product and repository assets from ReliefSwarm to Surge AI. Architecture, scenarios, provider contracts and recording format are unchanged.
- Replaced the dark grid shell with the Rovr-style light floating-panel layout at 1280×720 and 1440×900.

### Fixed

- Replay no longer recomputes the scenario or calls a provider.
- Gemini judging path verified with a real schema-valid live S2 trace.
- Contrast failures in the brand mark and camp markers found by axe.
