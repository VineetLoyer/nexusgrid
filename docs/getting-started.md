# Run NexusGrid

The fastest route is the local control plane. It runs a persistent event store, twenty logical node identities, resource history, advisory forecasts, and reporting-policy operations using Node.js alone.

## Local control plane

Use Node.js 22.14 or later. The runtime uses the built-in `node:sqlite` module; Node 22 may print its experimental-module notice.

```sh
npm ci
npm run dev
```

| Address                              | Purpose                                |
| ------------------------------------ | -------------------------------------- |
| `http://127.0.0.1:5173`              | Vite development console               |
| `http://127.0.0.1:8080/api/health`   | Runtime health and selected run        |
| `http://127.0.0.1:8080/api/overview` | Fleet read model                       |
| `http://127.0.0.1:8080/metrics`      | Local event count and stale-node gauge |

Initialization prepares an hour of history in one transaction. Live observations arrive in bounded five-second batches. Restarting preserves event identities and existing configuration. Node19 stops reporting so the stale-state workflow is available from the first session. The data is a local agent workload; it does not describe physical host utilization.

The default database is `.local/nexusgrid.db`. To use a different path, set `DATABASE_PATH` before starting. Set `RUN_ID` to select another independent event namespace. Keep run IDs alphanumeric with `_` or `-`, at most 48 characters.

### One-process build

```sh
npm run build
npm start
```

The local API serves the built console at **http://127.0.0.1:8080**. Development polling defaults to five seconds. Use **Live / Paused** to stop browser refresh without stopping collection. The server binds loopback by default.

## Distributed pipeline

Prerequisites: Docker Engine / Docker Desktop with Compose v2 and at least 6 GB available to containers. Builds download open-source images and packages. No hosted services or cloud accounts are needed.

```sh
docker compose config
docker compose up --build -d
docker compose ps
```

Open **http://127.0.0.1:8080**. First-time builds compile the Go services, Java processor, React console, and Python models. Allow several minutes for images, dependencies, and training. Python outputs appear after enough complete windows have accumulated for fifteen-minute lag features.

| Service                 | Local address                    | Notes                              |
| ----------------------- | -------------------------------- | ---------------------------------- |
| Console                 | `127.0.0.1:8080`                 | nginx → management API             |
| PostgreSQL              | `127.0.0.1:5432`                 | Local database `nexusgrid`         |
| MQTT                    | `127.0.0.1:1883`                 | QoS 1 agent collection             |
| Kafka external listener | `127.0.0.1:19092`                | Internal services use `kafka:9092` |
| Processor               | `127.0.0.1:8082/actuator/health` | Spring health and metrics          |
| Intelligence            | `127.0.0.1:8000/health`          | Worker / artifact status           |

All published ports bind `127.0.0.1`. The development database password and operator token are local defaults. Set `OPERATOR_TOKEN` to a fresh value before use outside a private local machine. The browser requests the operator token only when submitting distributed mutations; it is held in component memory.

### Monitoring profile

```sh
docker compose --profile observability up -d
```

Prometheus is at `http://127.0.0.1:9090`, Grafana at `http://127.0.0.1:3000`, and Jaeger at `http://127.0.0.1:16686`. Local Grafana credentials are `nexusgrid` / `local-observer`. The provisioned **NexusGrid / Pipeline health** dashboard tracks throughput, retries, inflight work, and persistence outcomes.

### Stop and resume

```sh
docker compose stop
docker compose start
```

Named volumes preserve PostgreSQL, MQTT sessions, Kafka records, and the agent checkpoint. `docker compose down` removes containers while retaining volumes. Removing volumes discards those records and must be an intentional reset.

## Engineering documentation site

```sh
npm run docs
npm run docs:build
```

VitePress supplies local search, responsive navigation, syntax highlighting, and the visual architecture/walkthrough pages. No external documentation host is required.

## First operator workflow

1. Inspect **Fleet overview**, including the reporting and attention counters.
2. Open a node row and compare its resource values with its observation time.
3. Open **Configuration**, update a threshold, and apply the policy.
4. Read the verified result in **Operations**.
5. Review **Intelligence** and check the model version and input window before interpreting its forecast.

Continue with the [visual walkthrough](./walkthrough.md).
