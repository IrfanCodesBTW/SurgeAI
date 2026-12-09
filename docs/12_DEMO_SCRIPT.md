# Judge demo script

Use S2 **Flood the bridge** for the main story. Demonstrate that the five specialists turn one incident into a safe route, explain the result, and hold an expensive order for a human. Primary inference uses Groq with `openai/gpt-oss-20b`; Command Code DeepSeek is the automatic secondary. The second live run uses Gemini through the same Google ADK workflow. Run both in the same dashboard, with the scenario reset between them.

## Preflight

- Open the dashboard at 1280×720, set browser zoom to 100%, and verify the road network, marker labels, and forecast status.
- Start S2 briefly in each live mode and verify the current account can generate a model-labeled decision. Rehearse the actual flood-triggered decisions in both modes. Record latency from the rehearsals.
- Confirm the bound map fixture has a named bridge road, an open alternate route, and a pause milestone before the truck enters the edge. Use the expected bound-graph ETA from the rehearsal. The [synthetic test fixture](06_SCENARIOS.md) has exact timing for tests.
- Verify the large order is ₹60,000, that manual approval is active, and that the dashboard can inject the approval extension with **Add medical demand**. Keep a replay of the same scenario available.

## Three-minute run

| Wall time | Exact action and screen | Presenter words |
| --- | --- | --- |
| 0:00–0:23 | Select **S2 Flood the bridge**, choose **Live DeepSeek**, click **Start**, and show the weather chip and map legend. Point to supplier inventory, camp demand, and truck marker. | “ReliefSwarm coordinates simulated emergency deliveries on a real Hyderabad road network. We show the source of the weather, the available stock, and the truck position in one view.” |
| 0:23–0:48 | Click **Play**, keep 1×, and wait for the junction milestone to pause. Select the bridge edge on the map or with the road picker. Confirm the active route crosses that edge. | “The supplier has the requested water, and the truck is approaching this bridge. The scenario pauses just before it crosses so we can introduce a closure at the same point in every run.” |
| 0:48–1:15 | Click **Flood this road**. Show the blocked edge and replacement route. Open **Why?** on the route decision when its live model response appears. Point to the source badge. | “The hazard agent records the closure. The route engine excludes that exact road, and the dispatcher commits a valid detour. This explanation is from a live DeepSeek response through Command Code.” |
| 1:15–1:33 | Point to the same-snapshot scorecard. Show the old plan labeled **Infeasible**, its ETA unavailable, and the replacement's projected coverage. Click **Play** and then **5×** if required to reach delivery. | “The previous plan cannot deliver on the blocked road. The new route restores projected coverage. Delivered quantity changes when the truck actually arrives.” |
| 1:33–1:58 | Once the water arrives, click **Add medical demand** on the S2 scenario controls. Show the pending ₹60,000 order, then click **Approve** and show the recorded decision. | “The new medical order is above the ₹50,000 threshold. An operator has to approve it before dispatch. Here is the recorded approval.” |
| 1:58–2:42 | Select **Live Gemini** and click **Start** to reset S2. Click **Play** and let the same milestone pause the scenario. Select the bridge, click **Flood this road**, and open the corresponding **Why?** item. | “Now I’m running the same scenario through Google ADK with Gemini. The road checks and shipment rules are the same. The decision feed identifies the live Gemini response for this reroute.” |
| 2:42–3:00 | Point to the Gemini badge, scene data disclosure, and source label. If the response is still pending, report that status and use recovery after the time box. | “Both runs use the same road graph and safety checks. You can see which model responded, where the data comes from, and which entities and hazards are simulated.” |

The stage clock is wall time and flexible during rehearsal. The fixture clock and output assertions are in [scenarios](06_SCENARIOS.md). The routing update can appear before the model response. Wait for the provider-labeled decision before claiming a live model response.

## Ninety-second cut

Run the lead mode requested by the judges. Keep the second live configuration available for a follow-up.

| Wall time | Exact action | Presenter words |
| --- | --- | --- |
| 0:00–0:20 | Start S2 in the requested live mode and click **Play**. Show the truck, camp, and data labels. | “We coordinate simulated relief deliveries using real roads and a live model. Here is a truck carrying water to a camp.” |
| 0:20–0:47 | At the junction pause, select the bridge and click **Flood this road**. Open **Why?** when the model response arrives. | “A closure blocks the current route. The agents coordinate a detour, and the feed shows which live model explained the decision.” |
| 0:47–1:08 | Show the infeasible baseline and the projected coverage, then resume at 5×. | “The old plan is infeasible. The alternate route restores projected coverage and lets the delivery finish.” |
| 1:08–1:30 | Click **Add medical demand** after arrival and show **Approve** on the ₹60,000 order. | “High-value orders require a human decision before dispatch. The route rules and approval log are the same in both live configurations.” |

## Recovery

1. If a model is slow, keep the route and scorecard in view and describe only confirmed events. If the feed labels the response as fallback, say “This decision used the local fallback” and retry that live configuration once after the system recovers.
2. If a scenario or a connection drops, use the dashboard reconnect state. Fetch a fresh snapshot before injecting another flood. Restart S2 if the transport state cannot be recovered in the allotted time.
3. If internet access fails, select **Offline simulation** and repeat the interaction. If the simulator is unavailable, use **Recorded replay**, select S2, and click **Play**. Identify those modes to judges before presenting.
4. If the map panel fails, the keyboard-accessible road picker and decision feed can still show the incident. If a required live run fails, note that the live requirement still needs a successful demonstration.

## Requirement trace

| Requirement | Demo evidence |
| --- | --- |
| R1 Weather monitoring | 0:00, show weather source and age. |
| R2 Fleet state | 0:23, show V01 move and pause. For a breakdown follow-up, start S4 and show the reassignment after the vehicle breaks down. |
| R3 Inventory and supply | 0:00, show supplier stock for S2. For a resourcing follow-up, start S3 and show the stockout and replacement supplier. |
| R4 Routing | 0:48, show the blocked keyed edge and open alternative. |
| R5 Agent collaboration | 0:48, expand the feed around the reroute to show the hazard, route, and dispatch handoffs. |
| R6 Replanning | 1:15, show the infeasible baseline, new route and same-snapshot scorecard. |
| R7 Approval | 1:33, review the ₹60,000 order before release. |
| R8 Decision provenance | 0:48, show the live DeepSeek response. At 1:58 switch to Gemini and confirm its live response. |
| R9 Dashboard and controls | 0:00–3:00, operate the scenario controls, map, decisions, and approval through the dashboard. |
| R10 Offline recovery | Follow the offline simulation and recorded replay actions in [Recovery](#recovery). |
| R11 Packaging | Launch the project from the final [submission quickstart](13_SUBMISSION.md#how-to-run). |

## Evidence and checks

- The build brief requires live DeepSeek and live Gemini. A badge alone does not pass rehearsal. The selected model must actually return a validated result in its run.
- Use a simulated closure because forecast data cannot identify the exact blocked edge. Assert that the old and new scorecard use equal inputs from the same post-closure snapshot. [Research findings](../ReliefSwarm%20Research%20and%20API%20Requirements.md)
- Rehearse timing and placements using [dashboard behavior](07_UI_SPEC.md), the graph binding in [scenarios](06_SCENARIOS.md), and the [test plan](08_TEST_PLAN.md).
