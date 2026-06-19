# The operator walkthrough

Follow one complete workflow: orient yourself, inspect a node, change a reporting policy, verify the outcome, and review its resource outlook. These views come from the running local application.

## 1. Read the fleet before opening a node

![Fleet overview](./screenshots/overview.png)

The top strip keeps the selected environment, reporting count, observation rate, and fleet CPU average visible. Four summary metrics answer the immediate operator questions: how many nodes report, how much history has persisted, how long local store commits take, and which nodes need attention.

The resource chart aggregates CPU observations by minute. Its **15m / 1h** control changes the visible time range. The attention panel opens the relevant node inspector. **Live / Paused** controls browser refresh; collection continues while the view is paused.

The reporting badge concerns telemetry freshness and resource pressure. It is independent of Kubernetes workload readiness. A stale node keeps its last value and observation age so an old sample cannot silently appear current.

## 2. Narrow the inventory

Search accepts node ID, workload name, and role. Region and status filters combine with the search. The CPU column toggles utilization sorting; the table paginates the result set. Press `/` to focus node search, or `Ctrl+K` / `⌘K` from the overview and fleet views.

Try `node07`, filter a region, or choose **Stale**. An empty result includes **Clear filters**, which restores the full inventory. **Export report** downloads a JSON snapshot of the last successful fleet read and operation ledger.

## 3. Inspect source evidence

![Node inspector](./screenshots/node-inspector.png)

Open a row to inspect its CPU, memory, network throughput, and sixty-minute CPU history. The panel retains node identity, region, role, source, observation time, and reporting state.

The capacity card names its model version. In local mode it uses `rolling-baseline-v1`; the distributed worker returns `resource-v1` after training and sufficient complete history. The workload section shows an actual binding state. An unbound node does not imply a ready Kubernetes Deployment.

`Escape` closes the inspector and returns focus to the initiating control. The dialog traps keyboard focus while open. Charts have text labels, status labels accompany color, and reduced-motion preferences disable entrance animation.

## 4. Change a reporting policy

![Configuration policy editor](./screenshots/configuration.png)

Choose **Configuration**. Set the expected reporting interval between one and sixty seconds, or a utilization alert threshold between fifty and one hundred percent. The expected interval controls freshness policy; it does not change the agent's five-second collection cadence.

The API checks configuration version before applying the change. If another update has already advanced the version, refresh and review the new state. A unique request key makes equivalent retries refer to the same logical operation; conflicting key reuse is rejected.

The local operation succeeds after the policy and operation record commit together. In distributed mode, the form also requires the configured operator token. The token stays in component memory and is not stored in local storage or exported reports.

## 5. Verify the operation record

![Operation ledger](./screenshots/operations.png)

Open **Operations** to see the target, kind, status, verification reason, and creation time. Policy persistence completes within its database transaction. Deployment operations use asynchronous verification and retain their operation ID through reconciliation.

For bound workloads, the **Workload** tab accepts only the approved image and zero to three replicas. Success requires the target UID, matching operation marker, intended spec, observed generation, and available replicas. `UNKNOWN` remains visible when the outcome cannot be established.

## 6. Read a forecast with its context

![Resource intelligence](./screenshots/intelligence.png)

**Intelligence** presents a fifteen-minute CPU outlook for each displayed node, alongside its model version, input window, and coverage. Local cards use the rolling baseline. Python-trained output uses Isolation Forest for resource-pressure scoring and gradient boosting for CPU forecasting.

A forecast is advisory. Use it to inspect possible capacity pressure; workload actions remain an operator decision. A model service delay does not stop telemetry ingestion. Review the window age and telemetry freshness before relying on a result.

## 7. Follow the collection path

![Telemetry topology](./screenshots/telemetry.png)

**Telemetry** shows the active local collection topology and observation identity. The engineering architecture expands this into MQTT, the bounded gateway, Kafka, the transactional processor, and PostgreSQL. The local store's measured commit time and the distributed gateway's ingestion handoff are separate latency boundaries.

## Small-screen behavior

![Mobile console](./screenshots/mobile.png)

The sidebar collapses to an icon rail, resource panels stack, and the inventory scrolls within its own table container. Filters, the inspector, and reporting-policy changes remain available. Large charts and table columns do not force the page itself beyond the viewport.

## When a refresh fails

The console retains the last successful read and displays a refresh error with **Retry**. A green value from an earlier poll is not a successful current read. Use the source observation time and API health to investigate the interruption. The [runbook](./runbook.md) follows the failure path from agent to operator.
