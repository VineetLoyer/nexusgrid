# System architecture

NexusGrid separates the observation path from the authority to change a workload. Telemetry can continue while intelligence is unavailable; Kubernetes readiness can remain healthy while a logical node stops reporting. The control plane brings these states together without collapsing their meanings.

![NexusGrid service architecture](./diagrams/architecture.svg)

## System context

The environment contains one operator and twenty logical node identities. Each agent identity emits three metric observations at a five-second cadence. A node identity maps to an approved Deployment when Kubernetes management is enabled. Those logical identities are independent of the number of physical machines or kind worker nodes.

The default environment stays on one computer. Docker provides process and network boundaries; kind provides Kubernetes workload semantics. Terraform owns namespace, access, and quota setup. Application manifests establish workloads, and the management service owns later approved runtime changes.

## Services and responsibilities

| Component           | Responsibility                                            | Owns                                                 | Failure effect                                               |
| ------------------- | --------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ |
| Go agent            | Produce resource observations with stable identity        | Run, source sequence, checkpoint                     | Reporting becomes stale; pending observations retry          |
| Mosquitto           | MQTT QoS 1 transport and persistent sessions              | Broker session state                                 | Agents retain uncertain handoffs; gateway reconnects         |
| Go gateway          | Validate, bound concurrency, publish, acknowledge         | MQTT → Kafka handoff                                 | Acknowledgement withheld when publication is unresolved      |
| Kafka               | Retained raw stream and independent consumer progress     | Partition log and offsets                            | Gateway backpressure; retained work remains replayable       |
| Java processor      | Transactional persistence and duplicate/conflict handling | History and latest-state transaction                 | Offset remains recoverable on persistence failure            |
| PostgreSQL          | Durable operational truth                                 | Events, current state, policies, operations, results | Consumers retry; read APIs report unavailability             |
| Go management       | Serve read models and approved workload actions           | Target mapping and operation lifecycle               | UI retains last successful read and displays refresh failure |
| Python intelligence | Build causal windows, train, score                        | Feature schema, model version, advisory outputs      | Telemetry still commits; existing results become old         |
| React terminal      | Inspect fleet and submit intentional changes              | Operator interaction and presentation                | Collection and processing continue                           |

## One observation, end to end

1. The agent creates an ID from `runId`, `nodeId`, `sequence`, and `metric`. A retry preserves every immutable field.
2. MQTT QoS 1 hands the observation to the broker. Publisher PUBACK describes that protocol boundary.
3. The gateway validates the topic against the payload, then publishes to Kafka with key `runId:nodeId` and waits for acknowledgement.
4. Four bounded workers may publish concurrently. A completion coordinator issues inbound MQTT acknowledgements in original delivery order. At most 64 handoffs occupy the queue and worker path.
5. A Java listener invokes a separate Spring transactional service. The service inserts immutable history and advances current state only for a greater sequence.
6. After the service returns through its transaction proxy, the listener acknowledges the Kafka offset on the consumer thread.
7. The API reads compact current state; the browser polls every five seconds. Python independently reads bounded committed history.

See [the event contract and sequence diagram](./data-contracts.md).

## Persistence and ordering

PostgreSQL uniqueness arbitrates concurrent duplicate attempts. An in-memory check cannot provide that guarantee across processes or restarts. The event insert and current-state upsert are one transaction; either both commit or neither changes.

The latest key is `(run_id,node_id,metric)`. A source sequence is meaningful only inside its run and node namespace. Kafka partition order does not establish event-time order: a delayed observation may be appended after a newer one. Its historical value is retained while the latest projection remains monotonic.

An equivalent duplicate is harmless. Reusing the same identity for a changed immutable value is a conflict. The processor rolls back that acceptance and persists a quarantine record before advancing the source offset. An infrastructure outage is retried as an outage, rather than converting every valid observation into a malformed record.

### Failure window

| Stop point                                           | Durable state                               | Recovery                                    |
| ---------------------------------------------------- | ------------------------------------------- | ------------------------------------------- |
| Before database commit                               | Neither required write committed            | Kafka record can be retried                 |
| After history insert, before latest update           | Transaction rolls back                      | Repeat the full transaction                 |
| After commit, before offset acknowledgement          | One accepted history row and current effect | Redelivery finds the same identity          |
| After Kafka publication, before MQTT acknowledgement | Kafka may contain a duplicate delivery      | Stable identity protects downstream effects |
| During quarantine persistence                        | Original record remains unresolved          | Retry without acknowledging ahead           |

This is at-least-once delivery with idempotent database effects. The system does not treat MQTT, Kafka, and PostgreSQL as a single atomic transaction.

## Control plane and sources of truth

The resource chart answers what the agent reported. Observation age answers how current that report is. Kubernetes answers whether the mapped workload matches its intended state. A missing observation supplies insufficient evidence of current resource health; it does not establish a failed Deployment.

The management API maps a logical identity to a fixed namespace and Deployment name. The operator cannot supply arbitrary resources, execute commands, enumerate Secrets, or request arbitrary images through this interface.

The operation lifecycle is:

```mermaid
stateDiagram-v2
  [*] --> ACCEPTED: persist intent
  ACCEPTED --> PROGRESSING: API returned target generation
  ACCEPTED --> UNKNOWN: dispatch response lost
  PROGRESSING --> SUCCEEDED: spec + generation + replicas verified
  PROGRESSING --> FAILED: rollout failure or target replaced
  PROGRESSING --> UNKNOWN: intent superseded
  UNKNOWN --> PROGRESSING: matching operation marker observed
  UNKNOWN --> SUCCEEDED: intended rollout verified
  UNKNOWN --> FAILED: target identity changed
```

One unresolved mutation may exist per target. An equivalent request key resolves to the same logical intent. Reconciliation checks UID, operation annotation, intended spec, observed generation, and updated/available replicas. A dispatch timeout leaves an uncertain result available for inspection; it does not trigger blind redispatch.

## Independent intelligence

The Python worker reads a ninety-minute lookback, closes windows after a grace interval, checks coverage per metric, and derives causal lags and rolling statistics. It recomputes a bounded trailing interval using stable result keys. Each result records model version, feature-window endpoint, completeness, horizon, and calculation time.

Forecasting and anomaly detection have separate evaluations. No inference or model availability sits inside the telemetry transaction. Model output never automatically resizes or restarts a workload. [Resource intelligence](./intelligence.md) documents training and validation in detail.

## Local runtime

The local path implements the event contract, atomic history/current-state writes, quarantine, optimistic policy versions, and operation records in SQLite. An agent scheduler prepares resource history and publishes new batches. A rolling baseline keeps the advisory view available without Python training or a database service.

The local runtime is a useful executable entry point and contract harness. MQTT/Kafka transport, Java processing, and Kubernetes verification belong to the distributed path and have their own tests. The UI labels the active environment and model version. Workload state remains `UNBOUND` until an actual Kubernetes mapping is observed.

## Capacity and boundaries

At twenty nodes, the nominal workload averages twelve distinct metric events per second. A logical day contains 1,036,800 observations. Six raw-topic partitions and three consumer threads provide independent node processing without requiring a highly available deployment.

The local single broker and database remain single points of failure. `acks=all` with one broker confirms one in-sync replica; it cannot protect against that broker's disk loss. Retention and replay are bounded by actual disk and session capacity. [Deployment handoff](./deployment.md) lists the steps required before expanding the environment.

## Why these choices

The [ADR index](./decisions/index.md) records the trade-offs behind relational persistence, MQTT plus Kafka, the lightweight runtime, advisory ML, and Kubernetes field ownership.
