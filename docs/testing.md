# Testing and measurement

Correctness is defined at observable boundaries: exact accepted identities, immutable values, atomic projections, causal features, and verified operations. A working process or a matching row count alone is insufficient evidence.

## Validation layers

| Layer                 | Command                                           | Coverage                                                                                                                                             |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local domain and HTTP | `npm test`                                        | Duplicate equivalence, conflict rejection, late arrival, transaction rollback, configuration concurrency, quarantine, query bounds, origin rejection |
| TypeScript and bundle | `npm run typecheck` / `npm run build`             | Strict types and production asset build                                                                                                              |
| Operator workflow     | `npm run test:ui`                                 | Fleet inspection, policy update, verified operation, search/empty reset, intelligence, topology, mobile width                                        |
| Go                    | `go test ./...` in `services/go`                  | Contract decoding and rollout generation/readiness invariants; all binaries compile                                                                  |
| Java                  | `mvn test` in `services/processor`                | Event contract plus real PostgreSQL duplicate/late/rollback test when Docker is available                                                            |
| Python                | `python -m pytest services/intelligence/tests -q` | No future feature access, split eligibility, missing-minute lags, exact window endpoints, completeness and deduplication                             |
| Distributed recovery  | `node scripts/fault-check.mjs`                    | Processor interruption, broker redelivery workload, exact identity/value reconciliation, latest-sequence verification                                |
| Documentation         | `npm run docs:build`                              | Static site, linked pages, screenshot/diagram assets                                                                                                 |

## Local persistence invariants

The SQLite tests use real transactions and constraints rather than an in-memory collection. The controlled fault gate throws after history insertion and before projection update. The assertion checks that both tables remain unchanged. Equivalent redelivery produces one row; a different immutable value under the same ID raises conflict.

API tests create a temporary in-memory store, send HTTP requests to a real local server, and verify durable quarantine. Configuration tests exercise equivalent key reuse, conflicting key reuse, and stale optimistic versions.

## Distributed failure checks

The Java PostgreSQL integration test is a Testcontainers test. If Docker is unavailable it is explicitly skipped. The local SQLite test does not replace that external-database check.

The Compose recovery runner records its expected identities independently of the processor, stops the project processor, publishes a bounded workload, restarts it, and compares every committed ID and value. It also derives the expected latest sequence independently. It does not rely on a green container or row count alone.

Additional protocol checks before deployment:

- Stop the consumer after a confirmed database commit but before offset acknowledgement; prove actual redelivery with one durable effect.
- Lose a gateway confirmation after Kafka accepts publication; verify the original observation identity is retried.
- Interrupt PostgreSQL long enough to create lag, then restore it and reconcile the exact event set.
- Exercise MQTT session recovery, broker persistence, queue capacity, disk exhaustion, and agent checkpoint restart.
- Lose a Kubernetes update response and reconcile marker, UID, spec, generation, and available replicas.

The repository includes the transaction gate, persistence tests, checkpoint, and controlled recovery runner. A deterministic Kafka post-commit crash gate and full broker-host loss exercise remain on the deployment checklist.

## Workload arithmetic

```text
20 nodes × 3 metrics × (86,400 / 5) intervals = 1,036,800 events / logical day
1,036,800 / 86,400 = 12 distinct events / second
10× replay = 120 offered events / second
```

Those are logical source observations. Transport retries, broker replication, derived windows, and duplicate deliveries do not add new logical events. A logical-day volume and a latency percentile describe different properties.

## Local benchmark

Start the local runtime, then:

```sh
npm run benchmark
```

Defaults: 600 observations at 120 offered events per second. `EVENT_COUNT`, `EVENT_RATE`, and `NEXUSGRID_URL` override the bounded run. The runner uses an arrival schedule independent of request completion, records failed requests, and waits for outstanding work before reporting.

The output report is `reports/local-benchmark.json`. Its boundary is **HTTP client request to local durable acknowledgement**. It includes scheduling, HTTP, validation, and a SQLite commit. It is not a measurement of MQTT receipt, Kafka publication, Java persistence, ML inference, or dashboard visibility.

The verified short local run offered and accepted 600 distinct observations at 120 events/second with zero request errors. Elapsed time was 5.004 seconds; client-observed p50 was 6.542 ms, p95 37.817 ms, and p99 65.892 ms. This short local result is scoped to that boundary and machine; it is not a sustained distributed capacity claim.

## Gateway ingestion latency

`nexusgrid_ingestion_duration_seconds` measures monotonic elapsed time from the gateway callback's receipt to confirmed Kafka publication, including bounded queue waiting. Bucket boundaries include 100 ms, 150 ms, and 250 ms. Permanent rejected inputs are counted separately; publication retries and inflight work must be examined alongside successful duration samples.

Use Prometheus bucket-rate aggregation with `le` preserved. Do not average p95s from separate processes. An approximate histogram quantile is different from the empirical percentile of retained benchmark samples.

## Verified model run

The Python training command with **seed 73**, twenty nodes, fourteen logical days, and the checked-in causal feature schema produced:

| Measure                                    |                    Result |
| ------------------------------------------ | ------------------------: |
| Eligible train / validation / test windows | 286,500 / 57,300 / 57,300 |
| Anomaly precision                          |                    0.8663 |
| Anomaly recall                             |                    0.7366 |
| Anomaly F1                                 |                    0.7962 |
| True negatives / false positives           |              56,154 / 117 |
| False negatives / true positives           |                 271 / 758 |
| Fifteen-minute CPU forecast MAE            |  1.8475 percentage points |
| Persistence baseline MAE                   |  2.2735 percentage points |
| Forecast RMSE                              |  3.7867 percentage points |

These measurements describe the supplied labelled workload and selected seed. They do not establish performance on another infrastructure estate. The forecast and anomaly detector have different targets and evaluation units. The command regenerates the artifact and report; use the new report after changing a feature, seed, model, or dataset.

## Verification status

The checked-in implementation has passed six local event/API tests, the strict TypeScript check and production build, two headless operator/mobile walkthroughs, Go compile and unit checks, four Python feature tests, model training/evaluation, the Java build/contract test, Compose configuration validation, and the documentation build. The npm audit reports zero known advisories for the locked frontend/documentation dependencies. The real PostgreSQL Testcontainers test requires a running Docker engine and was skipped. Full Compose recovery, live Kubernetes mutation, Terraform apply, and long-duration capacity tests require their local services and are part of the deployment handoff.

The operator walkthrough saves actual application screenshots. Its assertions cover the configuration-to-ledger flow and a 390-pixel viewport. Test reports, databases, model artifacts, and benchmark outputs remain excluded from Git.

## Compute policy

Pushes do not trigger hosted CI. The supplied GitHub workflow uses `workflow_dispatch` and `runs-on: self-hosted`; it runs only when a local runner is registered and explicitly started. Local scripts are the default verification path.
