# Management API

The console reads same-origin `/api` routes. Local mode serves these from the Node runtime; distributed mode routes through nginx to Go. Both expose the same fleet and policy shapes. Distributed deployment operations require Kubernetes binding and an operator token.

## Read routes

| Method / route                                          | Response                                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /api/health`                                       | Runtime status, mode, active run                                                  |
| `GET /api/overview`                                     | Fleet counts, event count/rate, CPU history, latency boundary                     |
| `GET /api/nodes`                                        | Twenty configured nodes with current metrics, policy, freshness, workload binding |
| `GET /api/nodes/{id}`                                   | One node; local runtime also includes its advisory result                         |
| `GET /api/nodes/{id}/history?minutes=60&metric=cpu_pct` | Time-ordered, minute-aggregated points                                            |
| `GET /api/nodes/{id}/intelligence`                      | Latest selected-model result, or `null` if unavailable                            |
| `GET /api/operations`                                   | Most recent 100 operations                                                        |
| `GET /api/operations/{id}`                              | Operation identity, intent, status, verification reason                           |

History bounds: `minutes` is an integer from 1 through 1440; metrics use the telemetry contract names. At most 1441 minute buckets are returned. Fleet size is fixed at twenty configured identities; filtering and inventory pagination happen in the browser.

### Node read model

```json
{
  "id": "node07",
  "name": "ng-worker-07",
  "region": "us-east-1",
  "role": "worker",
  "cpu": 72.4,
  "memory": 68.2,
  "network": 3145728,
  "lastSeen": "2026-06-10T12:00:05Z",
  "ageSeconds": 2,
  "status": "healthy",
  "workload": { "status": "UNBOUND", "image": null, "replicas": null },
  "config": { "reportingInterval": 5, "alertThreshold": 85 },
  "configVersion": 1,
  "source": "local-agent"
}
```

Unavailable metrics remain `null`; missing resource data is not zero-filled. A node may have stale telemetry and an independently observed ready workload. Network units are bytes per second; the console formats MiB-scale values as MB/s for compact display.

## Reporting-policy change

```http
PATCH /api/nodes/node07/config
Content-Type: application/json
Idempotency-Key: node07-policy-20260610-01
Authorization: Bearer <operator-token>

{
  "config": {"reportingInterval": 10, "alertThreshold": 90},
  "expectedVersion": 1
}
```

Only `reportingInterval` (1–60 integer seconds) and `alertThreshold` (50–100 integer percent) are permitted. This changes the expected observation policy, not the agent cadence. The version must match the stored configuration. The local response uses `202`; Go returns the committed operation with `200`.

```json
{
  "id": "93ec1d8d-6a87-4f55-a049-72960cfb8ac8",
  "nodeId": "node07",
  "kind": "configuration",
  "status": "SUCCEEDED",
  "desired": { "reportingInterval": 10, "alertThreshold": 90 },
  "reason": "Reporting policy persisted and verified",
  "createdAt": "2026-06-10T12:00:10Z",
  "updatedAt": "2026-06-10T12:00:10Z"
}
```

Equivalent key reuse returns the existing operation. Changing the intended payload under the same key returns conflict. Keep the request key when retrying after an uncertain network result.

## Deployment operation

```http
POST /api/nodes/node07/operations
Content-Type: application/json
Idempotency-Key: node07-rollout-20260610-01
Authorization: Bearer <operator-token>

{"image": "nginx:1.27-alpine", "replicas": 2}
```

The approved image is fixed and replica count is limited to zero through three. The API uses a stored node-to-Deployment mapping and `resourceVersion`-bearing update. Intent is persisted before dispatch. Poll the returned operation ID until its status becomes `SUCCEEDED`, `FAILED`, or remains `UNKNOWN` pending investigation.

Local mode returns `409` for deployment operations because no Kubernetes workload is bound. Go also rejects these when Kubernetes management is disabled.

## Authentication and origin

Distributed mutations require `Authorization: Bearer <OPERATOR_TOKEN>`, at least 24 characters in the server configuration. Read routes are available to the single local operator. The Node runtime binds loopback and rejects mutation origins outside its local console addresses. Go checks mutation origin against its public same-origin Host header.

This is a local operator model. Add authentication, per-target authorization, HTTPS, and audit retention before exposing any endpoint on a shared network. The environment contains no cloud identity provider integration.

## Error shapes

```json
{ "error": "Configuration changed; refresh before applying" }
```

| Status        | Meaning                                                                                 |
| ------------- | --------------------------------------------------------------------------------------- |
| `400`         | Invalid envelope, query bounds, policy, or allowed operation                            |
| `401`         | Missing or invalid distributed operator token                                           |
| `403`         | Mutation origin not allowed                                                             |
| `404`         | Unknown node, operation, or API route                                                   |
| `409`         | Identity/key/version conflict, unresolved target operation, or missing workload binding |
| `413`         | Local request exceeds 4096 bytes                                                        |
| `500` / `503` | Service or persistence unavailable; inspect server logs                                 |

Internal database errors are not copied into browser responses. Malformed telemetry is quarantined before an acknowledgement can advance its source boundary.

## Local ingestion interface

`POST /api/events` accepts one telemetry-v1 event and responds with `{"outcome":"accepted"}` or `{"outcome":"duplicate"}`. Conflicting reuse returns `409` and preserves the original row. This route supports local contract exercises and benchmarks; the distributed ingress is MQTT.
