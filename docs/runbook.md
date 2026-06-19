# Operator runbook

Start with evidence from the failing boundary. A successful health endpoint does not prove an observation was persisted, and a growing Kafka lag is not a latency measurement.

## Local console does not start

1. Check `node --version` is at least 22.14.
2. Run `npm ci`, then `npm run dev` from the repository root.
3. Wait for **NexusGrid API** and the Vite address in the terminal.
4. Request `http://127.0.0.1:8080/api/health`.
5. If port 8080 or 5173 is already occupied, stop the other project instance before starting a second one against the same database.

The initial history load is a single transaction. `.local/nexusgrid.db` is persistent. Stop the runtime before copying its database files; use SQLite's backup facilities for a live copy. Removing the database resets local observations and operations.

## A node is stale

Read its selected run, source time, expected interval, and last successful observation. Freshness expires after three expected intervals. Node19 is deliberately silent in the local workload so this state can be inspected.

In distributed mode, follow the event:

1. Establish that the agent produced the expected run/node/sequence/metric identity.
2. Inspect MQTT connection and pending publication. Broker PUBACK is a transport handoff.
3. Inspect gateway validation, retry count, inflight gauge, and Kafka acknowledgement.
4. Inspect consumer progress and database acceptance.
5. Query latest sequence and compare the API's active run.

```sh
docker compose logs --tail=100 agent gateway processor management
docker compose exec postgres psql -U nexusgrid -d nexusgrid -c "SELECT run_id,node_id,metric,sequence,observed_at FROM node_metric_latest WHERE node_id='node07';"
```

The same observation may be in history and correctly absent from latest state because it is older. Workload readiness remains a separate check.

## Duplicate or conflicting observation

Equivalent duplicates should not create additional history rows or repeat the latest-state effect. Query the exact event ID and compare immutable fields. A same-ID value change is a conflict; preserve the original row and inspect quarantine.

```sql
SELECT * FROM telemetry_event WHERE event_id = 'run01-node07-841-cpu_pct';
SELECT source,event_id,reason,created_at FROM quarantine ORDER BY created_at DESC LIMIT 30;
```

Do not repair a conflict by silently changing an accepted row. Correct the source namespace or emit a new linked identity. Replaying equivalent records retains their IDs.

## Backlog is growing

Inspect gateway inflight work, publication retries, consumer lag, transaction duration, and database pressure. Queue capacity is finite; increasing worker count against a saturated database may worsen the condition.

```sh
docker compose exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group nexusgrid-persistence-v1
```

For arrival rate `A`, processing rate `P`, and backlog `L`, an approximate steady drain time is `L/(P−A)` only when `P>A`. At `P≤A`, the backlog will not drain under the same conditions. Kafka retention must exceed the interruption plus recovery duration.

## PostgreSQL is unavailable

The processor retries the unresolved record without committing ahead. Valid observations remain in Kafka while retention and capacity allow. The gateway continues only while Kafka accepts work. Restore database availability, watch the backlog drain, then reconcile expected identities and latest sequences.

Use `docker compose ps` and PostgreSQL logs to distinguish an unavailable container, storage issue, credential error, or exhausted connection pool. Do not quarantine valid records merely because persistence is down.

## Deployment is progressing or unknown

Read the operation's target UID, intended image/replicas, target generation, marker, and verification reason. Inspect the mapped Deployment:

```sh
kubectl --context kind-nexusgrid -n nexusgrid-workloads get deployment ng-node07 -o yaml
kubectl --context kind-nexusgrid -n nexusgrid-workloads describe deployment ng-node07
```

`202` or an accepted update is not completed readiness. The controller must observe the relevant generation, intended spec must still match, and updated/available replicas must reach the desired count. `ProgressDeadlineExceeded` needs a workload diagnosis. A changed UID means the target was replaced.

If the dispatch response was lost, inspect the operation annotation before retrying. A matching marker can be reconciled. An absent or superseded marker remains `UNKNOWN`; review intent and current state before releasing that target for a new mutation. The unique active-operation index intentionally blocks competing uncertain work.

## Intelligence is unavailable or old

1. Check the node's resource data is current and complete.
2. Check the selected run and `MODEL_VERSION` agree across management and intelligence.
3. Request `http://127.0.0.1:8000/health` and inspect the worker logs.
4. Confirm the local artifact exists and matches the current feature schema.
5. Allow sixty minutes of complete source history plus window grace for hourly context features.

Incomplete windows are excluded. The worker does not zero-fill missing resources. Ingestion remains independent of model processing. Use the feature-window time and calculation time to judge a result, rather than the fact that a numerical prediction exists.

## Metrics and traces

Prometheus scrapes gateway `/metrics` and processor `/actuator/prometheus`. The provisioned Grafana dashboard shows confirmed handoffs, retries, bounded inflight work, persistence outcomes, and ingestion p95.

```promql
histogram_quantile(
  0.95,
  sum by (le) (rate(nexusgrid_ingestion_duration_seconds_bucket[5m]))
)
```

The histogram measures gateway receipt to confirmed Kafka publication, including queue waiting. Failed publication attempts are reported separately by retry and inflight signals. Review errors and completed population alongside p95; a good percentile over a surviving subset does not establish reliable ingestion.

Spring Kafka observations export through OpenTelemetry to the optional Collector and Jaeger. Current tracing starts at the processor; gateway-to-processor trace propagation is a handoff extension. Event identity remains the primary cross-stage reconciliation key.

## Recovery exercise

With the distributed Compose stack already running:

```sh
node scripts/fault-check.mjs
```

The runner stops the project processor, publishes an independent workload containing duplicates and an older observation, restarts processing, and compares exact expected event identities and values. It verifies the maximum sequence remains latest. Its `finally` path restarts the processor if an assertion fails. The report is written to `reports/distributed-fault-check.json`.
