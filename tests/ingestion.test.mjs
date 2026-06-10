import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../services/local/store.mjs';
import { createEvent, validateEvent } from '../services/local/domain.mjs';
const event = (seq) => createEvent('test', 0, seq, 'cpu_pct');
test('equivalent redelivery has one durable effect, conflicting reuse is rejected', () => {
  const store = new Store(':memory:', 'test');
  assert.equal(store.ingest(event(5)).outcome, 'accepted');
  assert.equal(store.ingest(event(5)).outcome, 'duplicate');
  assert.throws(() => store.ingest({ ...event(5), value: 99 }), /conflict/);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM telemetry_event').get().n, 1);
  store.close();
});
test('late history never regresses the current projection', () => {
  const store = new Store(':memory:', 'test');
  store.ingest(event(20));
  store.ingest(event(10));
  assert.equal(store.db.prepare('SELECT sequence FROM node_metric_latest').get().sequence, 20);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM telemetry_event').get().n, 2);
  store.close();
});
test('fault between history and latest rolls the entire transaction back', () => {
  const store = new Store();
  assert.throws(() => store.ingest(event(1), { failAfterHistory: true }), /fault/);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM telemetry_event').get().n, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM node_metric_latest').get().n, 0);
  store.close();
});
test('invalid metrics, identity, sequence and non-finite values are rejected', () => {
  for (const bad of [
    { value: Infinity },
    { value: -1 },
    { value: 101 },
    { sequence: -1 },
    { eventId: 'other' },
    { nodeId: 'node99' },
    { schemaVersion: 2 },
    { observedAt: 'yesterday' },
  ])
    assert.throws(() => validateEvent({ ...event(1), ...bad }));
});
test('configuration uses idempotency keys and optimistic versions', () => {
  const store = new Store();
  const config = { reportingInterval: 10, alertThreshold: 90 };
  const op = store.configure('node01', config, 'request-1', 1);
  assert.equal(op.status, 'SUCCEEDED');
  assert.equal(store.configure('node01', config, 'request-1', 1).id, op.id);
  assert.throws(
    () => store.configure('node01', { ...config, alertThreshold: 80 }, 'request-1', 2),
    /different intent/,
  );
  assert.throws(() => store.configure('node01', config, 'request-2', 1), /changed/);
  store.close();
});
