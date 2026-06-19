# ADR 001: Let persistence own logical event correctness

**Status:** Accepted · **Area:** Telemetry consistency

## Context

An agent, broker, gateway, or consumer can retry an observation after an uncertain handoff. An older observation may arrive after a newer one. A unique transport delivery does not imply a unique durable effect.

## Decision

Use a stable immutable event ID and PostgreSQL uniqueness. Insert raw history and conditionally advance the latest-state projection inside one transaction. Commit the Kafka offset only after the transaction completes. Compare immutable fields when an existing identity is encountered; quarantine conflicting reuse.

## Consequences

Equivalent retries can be repeated safely. A consumer stopped after commit can process the same record again without regressing state. Late observations remain queryable in history. Raw-history retention also becomes part of the replay/deduplication contract.

## Alternatives

An in-memory seen-ID cache cannot arbitrate multiple processes or survive a restart. Committing offsets before database completion can lose logical work. Kafka transactions alone cannot make a separate JDBC commit atomic with the log offset.
