# Contributing

Run the local control plane before changing a service boundary. Keep event identity, transaction semantics, missing-data behavior, and operation verification intact.

Use focused Conventional Commits: `feat(gateway): preserve ordered MQTT acknowledgements`, `fix(processor): reject conflicting event identity`, `docs(architecture): explain commit boundary`. A commit should express one reviewable behavior and include the relevant validation. Keep generated databases, model binaries, tokens, and runtime reports out of Git.

Before submitting a change:

1. Run `npm run check`.
2. Run `go test ./...` in `services/go` for Go changes.
3. Run `mvn test` in `services/processor` for persistence changes. Docker enables the PostgreSQL integration test.
4. Run `PYTHONPATH=services/intelligence python -m pytest services/intelligence/tests -q` for intelligence changes.
5. Update the contract and documentation together when an interface changes.

Architecture changes belong in `docs/decisions`. Add an ADR when changing a source of truth, durability boundary, model feature schema, or authority to mutate workloads.
