# Architecture decisions

These records explain why a boundary exists and what would justify changing it. They focus on operational correctness and the scope of one local operator environment.

| Record                                                  | Decision                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| [001 · Persistence](./001-persistence.md)               | Relational uniqueness and an atomic history/current-state transaction    |
| [002 · Transport](./002-transport.md)                   | MQTT collection plus a retained Kafka processing log                     |
| [003 · Runtime modes](./003-runtime-modes.md)           | A lightweight executable control plane alongside distributed services    |
| [004 · Advisory intelligence](./004-intelligence.md)    | Independent causal feature preparation and operator-led actions          |
| [005 · Workload authority](./005-workload-authority.md) | Named workload mapping, scoped access, and observed rollout verification |
