# Control plane design system

The terminal combines the information density of an infrastructure workstation with the clarity and polish of a financial product console. Resource data stays compact; primary actions and state changes remain easy to distinguish.

![NexusGrid interface](./screenshots/overview.png)

## Visual language

| Token           | Value               | Role                                   |
| --------------- | ------------------- | -------------------------------------- |
| Canvas          | `#0b0e18`           | Main workspace                         |
| Surface         | `#121622`           | Data panels                            |
| Structural line | `#242939`           | Panel and table separation             |
| Main text       | `#e8eaf4`           | Primary data and headings              |
| Secondary text  | `#9299ae`           | Metadata and helper text               |
| Accent          | `#968aff`           | Selection, charts, primary interaction |
| Healthy         | `#57d1ac`           | Current reporting / verified outcome   |
| Attention       | `#edb66c`           | Resource pressure and warning          |
| Primary type    | Geist Variable      | Product labels and narrative           |
| Numeric type    | Geist Mono Variable | Resource values, timestamps, identity  |

Fonts are self-hosted through npm assets. No font CDN or external asset request is required. Phosphor supplies one consistent icon family. Radix Dialog provides focus management for the inspector. Recharts renders the resource visualizations from API data.

## Density and hierarchy

The desktop shell uses a 218-pixel navigation rail, a 65-pixel workspace header, and a 31-pixel signal strip. A restrained nine-pixel panel radius and five-pixel control radius keep surfaces visually related. Panel edges and inset highlights separate layers without a decorative glow.

The heading establishes context once. Numeric summaries scan left to right. The resource chart occupies the larger half of an asymmetric chart/attention layout; the inventory spans the full content width. Monospaced values use tabular numbers so updates do not shift columns.

## State communication

- **Healthy:** recent telemetry with no resource threshold breach.
- **Warning:** a recent CPU or memory observation above its configured threshold.
- **Stale:** no observation inside three expected reporting intervals.
- **UNBOUND:** no Kubernetes workload attached to the active management runtime.
- **UNKNOWN:** workload state or operation outcome cannot currently be established.

Color always has a text label. Telemetry and workload state have separate surfaces. A paused browser does not stop collection. Missing model output receives a waiting state rather than a numerical zero.

## Interaction rules

Rows open the node inspector. The primary policy action displays progress, errors, and the persisted verification result. Configuration validation uses native numeric bounds and server enforcement. Optimistic versions prevent silently overwriting another accepted policy.

Search, combined filters, sorting, pagination, exports, live pause, chart range selection, and operation inspection are implemented controls. Empty filters include a reset action. Failed refreshes retain visible data and show the error explicitly.

## Responsive layout

At 1000 pixels the rail reduces to icons. At 768 pixels summary metrics become two columns and chart panels stack. Intelligence cards collapse to one column. The inventory has its own horizontal scrolling container, while the document remains within viewport width.

The inspector occupies up to 510 pixels on desktop and the available viewport on smaller screens. It scrolls independently and keeps closing available. Reduced-motion settings remove transitions and spinner animation.

## Screenshot maintenance

The project browser walkthrough saves seven images in `docs/screenshots`. Run `npm run screenshots` against a built local application after a visible behavior changes. Screenshots capture actual application state, including the selected run, persisted operation result, model version, and observation age.
