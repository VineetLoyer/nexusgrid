import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const docker = (...args) =>
  execFileSync('docker', ['compose', ...args], { encoding: 'utf8', timeout: 60000 }).trim();
const sql = (query) =>
  docker(
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    'nexusgrid',
    '-d',
    'nexusgrid',
    '-t',
    '-A',
    '-c',
    query,
  );
const runId = `fault-${Date.now()}`;
const events = Array.from({ length: 12 }, (_, i) => ({
  eventId: `${runId}-node01-${i}-cpu_pct`,
  runId,
  nodeId: 'node01',
  sequence: i,
  observedAt: new Date(Date.now() + i * 5000).toISOString(),
  metric: 'cpu_pct',
  value: 30 + i,
  schemaVersion: 1,
}));
let stopped = false;
try {
  docker('stop', 'processor');
  stopped = true;
  for (const event of [...events, ...events.slice(0, 4), events[0]])
    docker(
      'exec',
      '-T',
      'mosquitto',
      'mosquitto_pub',
      '-h',
      'localhost',
      '-q',
      '1',
      '-t',
      'nexusgrid/nodes/node01/telemetry',
      '-m',
      JSON.stringify(event),
    );
  docker('start', 'processor');
  stopped = false;
  const expected = events.map((e) => e.eventId).sort();
  let actual = [];
  for (let attempt = 0; attempt < 60; attempt++) {
    actual = sql(`SELECT event_id FROM telemetry_event WHERE run_id='${runId}' ORDER BY event_id`)
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (actual.length === expected.length) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.deepEqual(actual, expected, 'durable event set differs from expected identities');
  const latest = Number(
    sql(
      `SELECT sequence FROM node_metric_latest WHERE run_id='${runId}' AND node_id='node01' AND metric='cpu_pct'`,
    ),
  );
  assert.equal(latest, 11, 'late redelivery regressed current state');
  const values = sql(
    `SELECT sequence||':'||value FROM telemetry_event WHERE run_id='${runId}' ORDER BY sequence`,
  )
    .split('\n')
    .map((s) => s.trim());
  assert.deepEqual(
    values,
    events.map((e) => `${e.sequence}:${e.value}`),
  );
  const result = {
    runId,
    scenario: 'processor interruption + equivalent duplicates + late delivery',
    expected: expected.length,
    persisted: actual.length,
    latestSequence: latest,
    status: 'passed',
  };
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/distributed-fault-check.json', JSON.stringify(result, null, 2));
  console.log(result);
} finally {
  if (stopped) docker('start', 'processor');
}
