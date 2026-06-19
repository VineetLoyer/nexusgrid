# ADR 003: Keep an executable local control plane

**Status:** Accepted · **Area:** Developer workflow

## Context

A complete broker, database, Java, Go, Python, Kubernetes, and monitoring environment requires meaningful setup and local memory. UI and contract work should remain accessible before that environment is available.

## Decision

Provide a Node.js/SQLite local runtime exposing the operator API, stable event contract, atomic persistence, freshness policy, and configuration ledger. Keep Go/MQTT/Kafka/Java/PostgreSQL and Python as separate executable distributed services. Name the active mode and model version in the product.

## Consequences

The console runs with Node.js alone and no external credential. Local tests exercise real SQLite invariants and HTTP behavior. Distributed protocol and database correctness still need their own integration checks; a local green test cannot establish broker recovery.

## Alternatives

Requiring Compose for every edit increases setup friction. Browser-only fixture data cannot test persistence or operations. Replacing the distributed architecture with one runtime would remove the independently failing boundaries the project is intended to explore.
