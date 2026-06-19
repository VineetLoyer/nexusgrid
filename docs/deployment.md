# Deployment handoff

NexusGrid is packaged for local development and later deployment. The repository contains the application services, contracts, container builds, PostgreSQL migration, kind definition, workload generator, scoped RBAC, Terraform setup, monitoring profile, and verification runners. It creates no paid cloud resource.

## Choose a starting point

| Goal                                          | Path                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Resume UI and policy development immediately  | `npm ci` → `npm run dev`                                                                         |
| Exercise transport and persistence boundaries | `docker compose up --build -d`                                                                   |
| Inspect local monitoring                      | Add the `observability` Compose profile                                                          |
| Enable verified workload operations           | Create kind, apply Terraform, create mapped Deployments, bind management with scoped credentials |
| Move beyond one computer                      | Review the network, identity, storage, recovery, and measurement steps below                     |

## Local distributed bring-up

1. Start Docker Engine / Docker Desktop.
2. Run `docker compose config` and inspect published loopback ports.
3. Run `docker compose up --build -d`.
4. Confirm PostgreSQL health, topic initialization, processor logs, and API health.
5. Open the console at `http://127.0.0.1:8080`.
6. Allow sufficient complete source history for hourly intelligence context.
7. Run `node scripts/fault-check.mjs` before relying on interruption recovery.

Local Compose uses one Kafka broker, one PostgreSQL instance, and one MQTT broker. Named volumes retain state across normal stops. Image building and model training use local CPU, memory, network download, and disk. No cloud provisioning or paid APIs are configured.

## Bind Kubernetes workloads

The local kind cluster has one Kubernetes node and twenty logical workload Deployments. Terraform establishes the namespaces, service account, role, role binding, and aggregate resource quota. It does not own Deployment replicas or image fields.

```sh
kind create cluster --config infrastructure/kubernetes/kind.yml
terraform -chdir=infrastructure/terraform init
terraform -chdir=infrastructure/terraform plan
terraform -chdir=infrastructure/terraform apply
node scripts/workloads.mjs
kubectl --context kind-nexusgrid apply -f .local/workloads.json
kubectl --context kind-nexusgrid -n nexusgrid-workloads get deployments
```

Review the plan before apply. All resources target the local `kind-nexusgrid` context. The generated workloads use the approved local test image and bounded resource requests. A first image pull may take time; readiness is still verified from observed state.

### Management credentials

Use the `nexusgrid-management` service account in `nexusgrid-system`. Its Role grants `get` and `update` only on the twenty named Deployments in `nexusgrid-workloads`. It has no Secret, Pod-exec, or cluster-wide permission.

Run the Go management service inside the cluster using that service account, or supply a dedicated kubeconfig for that identity to a local management process. Set `KUBERNETES_ENABLED=true`, `KUBECONFIG` when outside the cluster, `DATABASE_URL`, `RUN_ID=run01`, and a fresh `OPERATOR_TOKEN`. Do not give the service the kind administrator kubeconfig as its normal runtime identity.

A host process can reach the Compose database through `127.0.0.1:5432`. An in-cluster management process needs an explicit route to its database and a configured UI proxy. These network bindings are intentionally left for deployment selection; the default Compose profile keeps Kubernetes management disabled.

Verify permitted and denied actions using the service account identity:

```sh
kubectl --context kind-nexusgrid auth can-i get deployment/ng-node07 -n nexusgrid-workloads --as=system:serviceaccount:nexusgrid-system:nexusgrid-management
kubectl --context kind-nexusgrid auth can-i get secrets -n nexusgrid-workloads --as=system:serviceaccount:nexusgrid-system:nexusgrid-management
```

The first should be allowed and the second denied. Use a time-bounded service-account credential if testing from outside the cluster; do not commit credentials or Terraform state.

## Configuration ownership

| Owner                       | Fields / resources                                      |
| --------------------------- | ------------------------------------------------------- |
| Terraform                   | Namespace, service account, named-resource RBAC, quota  |
| Workload manifest generator | Initial Deployment identity and resource template       |
| Management API              | Approved runtime image/replicas; operation annotation   |
| Kubernetes controller       | Observed generation, rollout conditions, replica status |
| PostgreSQL                  | Operator intent, reporting policy, verification record  |

Avoid reapplying initial manifests over later runtime changes without reviewing the intended field ownership. If adopting GitOps or Terraform-managed workloads, define how runtime operations reconcile with the declarative source.

## Before shared-network access

- Replace local database, Grafana, and operator defaults. Mount credentials through the chosen secret mechanism.
- Add HTTPS, authenticated read access, per-target authorization, rate limits, audit retention, and an ingress policy.
- Configure MQTT authentication, per-node topic ACLs, TLS, bounded session expiry, and persistent-spool capacity.
- Configure Kafka authentication/TLS and appropriate replication, ISR, acknowledgement, retention, and disk monitoring.
- Pin reviewed image digests and refresh dependency advisories for the deployment date.
- Scope service-to-service network access and remove development host-port publishing.

## Storage and recovery

Define database backup and restore procedures and run a restore exercise. Set finite history retention only after choosing the replay horizon; keep event identity deduplication at least as long as replay is supported. Kafka's twenty-four-hour local log retention is not an archive strategy.

The agent persists interval identity before publication and advances its checkpoint after broker confirmation for the complete interval. Broker-host loss, disk exhaustion, and extended disconnects still need explicit tests. Single-broker acknowledgements do not provide replicated durability.

## Intelligence and time

Promote model artifact and feature schema together. The active management model version must match the worker's version. Re-evaluate threshold, false-positive rate, recall, and forecast baseline against representative operational data before acting on its results.

The distributed console uses wall-clock freshness. `REPLAY_SPEED` preserves logical source time for transport exercises, but the management freshness view needs an explicit logical-clock contract before accelerated historical runs can be read as live health. A complete replay clock, late-correction scheduling beyond the bounded lookback, drift monitoring, and model rollback tooling are follow-up work.

## Acceptance before deployment

Run the local and language tests, PostgreSQL integration test, and exact-set Compose recovery runner. Then verify MQTT reconnect, gateway queue saturation, Kafka acknowledgement loss, database outage recovery, post-commit consumer interruption, and live Kubernetes rollout uncertainty. Record offered/completed events, errors, percentile population, model dataset/version, and exact measurement boundaries.

The local runtime, compiled services, unit checks, and model workflow are executable entry points. Full Compose execution, live Kubernetes binding, Terraform apply, and prolonged load are environment-dependent checks to complete when bringing the stack up. [Testing and measurement](./testing.md) identifies what has been verified.
