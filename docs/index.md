---
layout: home
hero:
  name: NexusGrid
  text: From signal to certainty.
  tagline: A local-first infrastructure control plane for durable telemetry, resource intelligence, and verified workload operations.
  actions:
    - theme: brand
      text: Run the control plane
      link: /getting-started
    - theme: alt
      text: Explore the architecture
      link: /architecture
features:
  - title: Observe the whole fleet
    details: Twenty logical nodes, three resource signals, bounded history, and reporting freshness in one operator workspace.
  - title: Preserve every identity
    details: Stable observation IDs, transactional history and current state, recoverable redelivery, and explicit conflict quarantine.
  - title: Act with evidence
    details: Advisory forecasts, versioned results, scoped workload mutations, and verification against observed rollout state.
---

![NexusGrid fleet overview](./screenshots/overview.png)

## An engineering guide, organized around decisions

Start with a running system, follow one observation through persistence, and inspect the boundaries that make the operator view trustworthy.

| Your next step                               | Read                                       |
| -------------------------------------------- | ------------------------------------------ |
| Open the terminal locally                    | [Getting started](./getting-started.md)    |
| Follow the product workflow                  | [Visual walkthrough](./walkthrough.md)     |
| Understand services and failure boundaries   | [Architecture](./architecture.md)          |
| Inspect event identity and persistence rules | [Data contracts](./data-contracts.md)      |
| Reproduce model evaluation                   | [Resource intelligence](./intelligence.md) |
| Investigate an incident                      | [Operator runbook](./runbook.md)           |
| Prepare a deployment                         | [Deployment handoff](./deployment.md)      |

**Project:** June 2026 · **Owner:** Vineet Kumar Loyer · **Scope:** one operator, twenty logical nodes, local infrastructure.
