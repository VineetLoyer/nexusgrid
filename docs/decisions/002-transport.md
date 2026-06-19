# ADR 002: Separate edge delivery from the retained processing log

**Status:** Accepted · **Area:** Collection and replay

## Context

Intermittently connected producers need a modest publication protocol. Independent processing needs replayable progress and durable buffering. At this fleet size, a single ingress protocol would also be practical.

## Decision

Use MQTT QoS 1 for agent collection and Kafka for the retained processing stream. The gateway validates a delivery, publishes with `runId:nodeId` partition affinity, waits for Kafka confirmation, and then acknowledges MQTT in delivery order. Bound inflight work rather than starting one goroutine per message.

## Consequences

The two handoffs can fail independently and are explicitly testable. Redelivery remains possible between them, so application identity is mandatory. Two brokers add operating and retention costs in local resources; one local broker per role remains a single point of failure.

## Alternatives

Direct HTTP or MQTT-to-PostgreSQL would reduce moving parts for a basic monitoring product. Kafka-only ingestion would simplify replay while changing the edge delivery model. Reconsider the second transport if independent edge and processing requirements no longer justify it.
