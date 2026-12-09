# Product requirements

Surge AI helps a simulated relief coordinator send essential supplies to camps while road conditions change. The coordinator sees which vehicles, orders and routes are affected and can approve orders above the configured value. The field supervisor can spot a held delivery and see why it stopped.

## Requirements and acceptance

| ID | Challenge requirement | User outcome and acceptance |
| --- | --- | --- |
| R1 | Continuously monitor weather | The coordinator sees each sample's time and source. A failed weather refresh uses labeled cached data. The simulated closure has its own provenance. |
| R2 | Monitor vehicle locations | The dashboard shows each simulated truck's status, location and currently assigned route. A breakdown stops its movement and triggers a decision. |
| R3 | Identify supplies from regional suppliers | Supplier stock and reservations are queryable per SKU. A stock-out triggers a partial fill or re-source without overbooking. |
| R4 | Determine safe delivery routes around affected areas | A path excludes every blocked directed edge. When every path is blocked, the truck holds with a visible reason. Keep the exact route edge keys through ETA and map display. |
| R5 | Coordinate relief orders and deliveries | The five agents exchange typed events. A coordinator can follow demand through allocation, order, dispatch and delivery. Duplicates cannot apply state twice. |
| R6 | Adapt during emergencies | In S2, a bridge closure immediately invalidates the old route and reroutes the vehicle or holds it if disconnected. Valid-plan changes respect debounce and the minimum gain. |
| R7 | Control high-value orders | An order strictly above ₹50,000 requires explicit approval. Rejection releases unneeded reserved resources. Every outcome is visible and auditable. |
| R8 | AI-powered collaboration | Groq is the primary live explanation provider, Command Code DeepSeek is the automatic secondary, and direct Gemini remains the separate judging path. Decision records expose the provider and model actually used, and label fallback. Hard constraints hold with any model result. |
| R9 | Demonstrate the workflow | The dashboard shows the map, agent feed, order approval, scenarios, and before/after scorecard. Controls and notices remain usable at 1280×720. |
| R10 | Reliable demo and recovery | Interactive offline S2 runs from local fixtures. A separate immutable replay plays with external networking disabled. |
| R11 | Course-ready package | A clean-clone run follows documented commands. Deliver a submission, architecture diagram, reproducible scenario guide, and both demo lengths. |

## MVP boundary

Include one bounded Hyderabad region, four essential supply types, five collaborating agents, S1–S5, the dashboard, manual approval, and the live/recovery modes. Real supplier, payments, dispatch, mobile, and multi-user authentication fall outside the demo. Voice intake, a natural-language search, additional regions, and PDF export follow only after MVP acceptance.

## Measures and traceability

[Build tasks](10_BUILD_PLAN.md) and [tests](08_TEST_PLAN.md) use the requirement IDs above. [Demo moments](12_DEMO_SCRIPT.md) connect user-visible requirements to the live walkthrough or scenario picker. [Metrics](09_METRICS.md) defines projected coverage and realized fulfilment separately and uses the same post-hazard snapshot for comparisons.

The [research note](planning/Surge%20AI%20Research%20and%20API%20Requirements.md) supports the route-data and demand-metric boundaries. The flood study motivates distinct impact and closure data. The [emergency logistics objective study](https://onlinelibrary.wiley.com/doi/10.1016/j.jom.2013.06.002) motivates reporting missed demand by priority. The tests check those boundaries without treating the demo weights as field estimates.
