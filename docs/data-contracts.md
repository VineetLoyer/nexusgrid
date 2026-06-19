# Event contract and data model

One event is one metric sample. A source sample containing CPU, memory, and network observations produces three logical events, each with its own immutable identity.

## Telemetry v1

```json
{
  "eventId": "run01-node07-841-cpu_pct",
  "runId": "run01",
  "nodeId": "node07",
  "sequence": 841,
  "observedAt": "2026-06-10T12:00:05Z",
  "metric": "cpu_pct",
  "value": 72.4,
  "schemaVersion": 1
}
```

The executable JSON schema is [`contracts/telemetry.schema.json`](https://github.com/VineetLoyer/nexusgrid/blob/main/contracts/telemetry.schema.json). Language validators also enforce cross-field identity and metric bounds.

| Field           | Contract                                                                       |
| --------------- | ------------------------------------------------------------------------------ |
| `eventId`       | Exactly `{runId}-{nodeId}-{sequence}-{metric}`                                 |
| `runId`         | 1–48 letters, numbers, `_` or `-`; independent workload namespace              |
| `nodeId`        | Configured identity `node01` through `node20`                                  |
| `sequence`      | Source-assigned integer, non-negative and within JavaScript safe-integer range |
| `observedAt`    | UTC ISO timestamp ending in `Z`; source event time                             |
| `metric`        | `cpu_pct`, `memory_pct`, or `network_bytes_sec`                                |
| `value`         | Finite non-negative number; percentages cannot exceed 100                      |
| `schemaVersion` | Exactly 1                                                                      |

The gateway accepts payloads of at most 4096 bytes. Unknown fields and incompatible versions are rejected. MQTT topic `nexusgrid/nodes/{nodeId}/telemetry` must match the event's node. The local development broker allows anonymous access on loopback; deployment credentials and topic ACLs are a separate configuration step.

## Identity and restart behavior

Retries retain observation time, sequence, metric, and value. A timeout does not establish rejection. The agent checkpoint records the next sequence and logical timestamp after a complete publication interval; an interrupted interval can be repeated safely. A new independent run must use a new run ID.

The management process selects `RUN_ID` explicitly. It never compares sequences from unrelated runs. Materially corrected observations need a new linked identity; an existing accepted history row is not rewritten.

## Acknowledgement sequence

```mermaid
sequenceDiagram
  autonumber
  participant A as Go agent
  participant M as MQTT broker
  participant G as Go gateway
  participant K as Kafka
  participant J as Java processor
  participant P as PostgreSQL
  A->>M: QoS 1 observation
  M-->>A: Publisher PUBACK
  M->>G: Persistent-session delivery
  G->>G: Validate + bounded worker queue
  G->>K: Produce with runId:nodeId key
  K-->>G: Publication acknowledged
  G-->>M: Ordered inbound delivery ACK
  K->>J: Consumer record
  J->>P: BEGIN / unique history insert
  J->>P: Latest upsert if greater sequence
  P-->>J: COMMIT
  J-->>K: Offset acknowledgement
  Note over J,P: Crash after commit yields safe redelivery
```

## Relational model

```mermaid
erDiagram
  managed_node ||--o{ telemetry_event : reports
  managed_node ||--o{ node_metric_latest : projects
  managed_node ||--o{ operation_request : targets
  managed_node ||--o{ ml_result : advises
  managed_node {
    string node_id PK
    string namespace
    string deployment_name
    json config
    int config_version
  }
  telemetry_event {
    string event_id PK
    string run_id
    bigint sequence
    string metric
    timestamp observed_at
    float value
  }
  node_metric_latest {
    string run_id PK
    string node_id PK
    string metric PK
    bigint sequence
  }
  operation_request {
    uuid operation_id PK
    string request_key UK
    json desired
    string status
    string target_uid
    bigint target_generation
  }
  ml_result {
    string run_id PK
    string node_id PK
    timestamp window_end PK
    string model_version PK
    string result_kind PK
    int horizon_minutes PK
    float completeness
  }
```

The migration is `infrastructure/postgres/001_schema.sql`. History is indexed by run, node, metric, and observation time. Latest state has a compact key independent of history size. Raw identities remain available for duplicate/conflict checks for as long as raw history is retained.

## Atomic acceptance

```sql
INSERT INTO telemetry_event
  (event_id, run_id, node_id, sequence, metric, observed_at, value)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (event_id) DO NOTHING;

INSERT INTO node_metric_latest
  (run_id, node_id, metric, sequence, observed_at, value)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (run_id, node_id, metric) DO UPDATE
SET sequence = EXCLUDED.sequence,
    observed_at = EXCLUDED.observed_at,
    value = EXCLUDED.value
WHERE EXCLUDED.sequence > node_metric_latest.sequence;
```

The second statement runs only after a newly accepted immutable insert. On duplicate identity, compare the immutable fields. A mismatch raises a conflict and preserves the original history. Both required writes belong to the same database transaction.

## Time and completeness

Source time describes the observation. Receipt time describes persistence arrival. Monotonic elapsed time measures processing duration. Trace identity links diagnostic spans; it does not replace event identity.

Python uses one-minute windows `(t−60s,t]`, with twelve nominal observations per metric. The exact minute endpoint belongs to the interval ending at that endpoint. Deduplicate first, then aggregate. Missing values stay missing; coverage below 100% prevents the model from treating an outage as zero utilization.

The distributed management UI currently uses wall-clock freshness and is intended for real-time agents. Accelerated replay can exercise transport and persistence, but the console freshness rule must be switched to an explicit logical clock before interpreting accelerated historical runs. This separation is included in [the handoff](./deployment.md).

## Quarantine and retention

Quarantine records store source location, bounded payload, category, optional event identity, and receipt time. Equivalent quarantine entries may repeat after uncertain acknowledgement; repair tooling must preserve original evidence.

No automatic deletion of PostgreSQL or local history is configured. Kafka retains local records for twenty-four hours. Before enabling database retention, define the supported replay horizon and retain logical identities for at least that long. Deleting raw history also removes its identity backstop unless a compact registry is introduced.
