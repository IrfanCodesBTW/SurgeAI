# Security policy

## Supported versions

The `main` branch and the latest tagged release are supported. This is a college demonstration, not an emergency service; do not deploy it as one.

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private vulnerability reporting on the repository (**Security → Report a vulnerability**) and include:

- the affected endpoint or file,
- reproduction steps,
- impact and whether credentials or personal data are involved.

You can expect an acknowledgement within 5 working days. Please do not test against a deployment you do not own.

## Scope

In scope: the FastAPI API, SSE stream, the compiled dashboard, the container image, and the deployment scripts in `scripts/`.

Out of scope: provider outages or quotas, the accuracy of OpenStreetMap or weather data, the simulated scenario outcomes, and any deployment that exposes the demo as a real emergency service.

## Secrets

Provider keys live only in the ignored local `.env`, in the deployment platform's secret manager, or in the process environment. They are never committed, baked into an image, logged, or sent to the browser. The CI secret scan checks tracked history; rotate any key that has ever been pasted into a shared channel.
