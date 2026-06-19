# ADR 004: Keep intelligence causal, versioned, and advisory

**Status:** Accepted · **Area:** Resource models

## Context

Telemetry is time-dependent and can be late or incomplete. A model service can fail independently. A predictive score does not establish that changing a workload is operationally safe.

## Decision

Prepare complete event-time windows outside ingestion. Share feature code between training and inference, preserve elapsed-time lags across missing minutes, and split chronologically with target-boundary checks. Use Isolation Forest for relative resource pressure and gradient boosting for a fifteen-minute CPU target. Record version, cutoff, completeness, horizon, and calculation time. Keep workload actions under operator control.

## Consequences

Model delay cannot block raw acceptance. Old results remain attributable and their age inspectable. Anomaly F1 and forecast error are evaluated separately against the supplied labelled workload and baseline. Missing telemetry and negative utilization changes are outside the resource-pressure detector's current class definition.

## Alternatives

Static thresholds are transparent and remain part of fleet reporting. More complex sequence models add compute and tuning needs. Automatic remediation requires a separate authority, policy, and safety design beyond an advisory forecast.
