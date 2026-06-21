<div align="center">

# NexusGrid

### Infrastructure intelligence. Operational clarity.

A distributed infrastructure control plane that brings telemetry, resource intelligence, and verified workload operations into one workspace.

**Go · Java 21 · React / TypeScript · Python · Kafka · MQTT · PostgreSQL · Kubernetes**

[Run locally](#run-locally) · [Architecture](docs/architecture.md) · [Visual walkthrough](docs/walkthrough.md) · [Operator runbook](docs/runbook.md)

</div>

![NexusGrid control plane](docs/screenshots/overview.png)

## What it does

NexusGrid connects twenty logical infrastructure nodes to an operator console. Agents publish CPU, memory, and network observations. A bounded Go gateway hands MQTT deliveries to Kafka; a Java consumer commits immutable history and monotonic current state to PostgreSQL. Python prepares complete resource windows and produces anomaly scores and fifteen-minute CPU forecasts independently of ingestion. The React control plane makes reporting freshness, resource pressure, and workload readiness visible together.

The collection cadence defines **1,036,800 logical observations per day**: `20 nodes × 3 metrics × 17,280 five-second intervals`. Retry copies retain their original identity. The platform keeps event volume, transport latency, persistence, and model quality as separate measurements.

## Run locally

Requires **Node.js 22.14+** and npm. No credentials, containers, paid APIs, or cloud resources are required for the local control plane.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. The API runs at **http://127.0.0.1:8080**. Local observations and configuration operations persist in `.local/nexusgrid.db`. The first start prepares an hour of resource history. One intentionally silent logical node exercises the stale-reporting workflow.

To serve the compiled application from one process:

```sh
npm run build
npm start
```

Open **http://127.0.0.1:8080**. `npm run docs` opens the engineering documentation site; `npm run docs:build` creates its static output.

## Two ways to work

|                     | Local control plane             | Distributed pipeline                          |
| ------------------- | ------------------------------- | --------------------------------------------- |
| Start               | `npm run dev`                   | `docker compose up --build -d`                |
| Event source        | Local agent scheduler           | Go agents over MQTT                           |
| Persistence         | SQLite, shared event invariants | Java / PostgreSQL transaction                 |
| Transport           | In-process acceptance           | Mosquitto → Go gateway → Kafka                |
| Intelligence        | Explicit rolling baseline       | Isolation Forest + gradient boosting          |
| Workload operations | Persisted reporting policies    | Allowlisted Kubernetes deployments when bound |
| Infrastructure      | Node.js only                    | Local Docker; optional kind / Terraform       |

The local runtime keeps the console immediately usable. The distributed stack exercises the service and protocol boundaries. [Setup and prerequisites](docs/getting-started.md) explain both paths.

## Architecture

![NexusGrid architecture](docs/diagrams/architecture.svg)

- **Identity follows the observation.** Run, node, sequence, and metric define an immutable event ID; equivalent retries have one durable effect.
- **Persistence owns correctness.** History and latest state commit together. Older observations enter history without regressing current state. Kafka offsets advance after commit.
- **ML stays outside ingestion.** Complete event-time windows feed versioned advisory results. Model delays do not block accepted telemetry.
- **Intent is separate from outcome.** Workload operations track identity, generation, expected spec, and observed readiness before success.

Read the [architecture narrative](docs/architecture.md), [sequence diagrams](docs/data-contracts.md), and [decision records](docs/decisions/index.md).

## Repository map

```text
apps/control-plane/       React operator terminal and component styles
contracts/               Versioned telemetry and HTTP contracts
services/
  go/                    Agents, bounded MQTT/Kafka gateway, management API
  processor/             Spring Kafka consumer and transactional persistence
  intelligence/          Causal features, model training, evaluation, window worker
  local/                 Zero-service local runtime and SQLite store
infrastructure/          PostgreSQL, brokers, nginx, kind, RBAC, Terraform, monitoring
scripts/                 Development, benchmark, workload and failure-check runners
tests/                   Local invariants, HTTP checks and browser walkthrough
docs/                    Architecture, screenshots, walkthrough, runbook and ADRs
```

## Verify the project

```sh
npm run check                     # TypeScript, local invariants, API checks, build
npm run test:ui                   # Browser walkthrough and mobile layout
cd services/go && go test ./...   # Go contracts and rollout verification
```

Java: `mvn test` in `services/processor`. Python: install `services/intelligence/requirements.txt` in a virtual environment, then run the [documented feature tests and training command](docs/intelligence.md). PostgreSQL integration tests require Docker. The distributed recovery runner is `node scripts/fault-check.mjs` against an already running Compose stack.

Measurements are written to ignored `reports/` files. [Testing and measurement](docs/testing.md) defines each boundary and records the validation status. GitHub verification is manual on a self-hosted runner; pushes do not start hosted compute.

## Continue development

Start with [the deployment handoff](docs/deployment.md). It covers credentials, Kubernetes binding, storage and retention, resource limits, TLS, and the remaining integration checks. Infrastructure definitions target this computer; no cloud provider configuration or provisioning is included.

**Vineet Kumar Loyer · June 2026**
