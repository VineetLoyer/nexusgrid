# ADR 005: Verify workload outcomes through a fixed authority boundary

**Status:** Accepted · **Area:** Management consistency

## Context

A Kubernetes update can be accepted before Pods become ready, and an API timeout can occur after acceptance. A logical telemetry identity should not grant arbitrary cluster administration.

## Decision

Map configured logical nodes to named Deployments in one namespace. Allow one approved image and zero through three replicas. Restrict the service account to `get` and `update` on those names. Persist operation intent before dispatch, carry operation identity, and reconcile UID, generation, intended spec, and available replicas before success. Keep Terraform responsible for access and environment setup.

## Consequences

Unknown outcomes remain visible and block competing uncertain mutations. A stale resource version is rejected. Recreated targets cannot be treated as the original Deployment. Workload availability and telemetry freshness remain independent states.

## Alternatives

Declaring success at HTTP acceptance hides rollout failures. Blind retry after a timeout can repeat a change. Giving the operator API a general Kubernetes patch endpoint would move too much authority into a small control plane. A future GitOps model must define ownership of fields also changed at runtime.
