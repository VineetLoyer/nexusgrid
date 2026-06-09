import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DomainError, validateEvent, NODE_IDS } from './domain.mjs';

const REGIONS = ['us-east-1', 'us-west-2', 'eu-west-1'];
export class Store {
  constructor(path = ':memory:', runId = 'local01') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.runId = runId;
    this.latencies = [];
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS telemetry_event(event_id TEXT PRIMARY KEY,run_id TEXT NOT NULL,node_id TEXT NOT NULL,sequence INTEGER NOT NULL,metric TEXT NOT NULL,observed_at TEXT NOT NULL,value REAL NOT NULL,received_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS history_lookup ON telemetry_event(run_id,node_id,metric,observed_at);
      CREATE TABLE IF NOT EXISTS node_metric_latest(run_id TEXT,node_id TEXT,metric TEXT,sequence INTEGER,observed_at TEXT,value REAL,PRIMARY KEY(run_id,node_id,metric));
      CREATE TABLE IF NOT EXISTS managed_node(node_id TEXT PRIMARY KEY,region TEXT,role TEXT,config TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS operation_request(operation_id TEXT PRIMARY KEY,node_id TEXT NOT NULL,request_key TEXT UNIQUE,fingerprint TEXT NOT NULL,status TEXT NOT NULL,kind TEXT NOT NULL,desired TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,reason TEXT);
      CREATE TABLE IF NOT EXISTS quarantine(id INTEGER PRIMARY KEY,event_id TEXT,reason TEXT,payload TEXT,created_at TEXT);
    `);
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO managed_node(node_id,region,role,config) VALUES(?,?,?,?)',
    );
    NODE_IDS.forEach((id, i) =>
      insert.run(
        id,
        REGIONS[i % 3],
        ['compute', 'gateway', 'worker', 'storage'][i % 4],
        JSON.stringify({ reportingInterval: 5, alertThreshold: 85 }),
      ),
    );
    this.insert = this.db.prepare('INSERT OR IGNORE INTO telemetry_event VALUES(?,?,?,?,?,?,?,?)');
    this.find = this.db.prepare('SELECT * FROM telemetry_event WHERE event_id=?');
    this.latest = this.db.prepare(
      `INSERT INTO node_metric_latest VALUES(?,?,?,?,?,?) ON CONFLICT(run_id,node_id,metric) DO UPDATE SET sequence=excluded.sequence,observed_at=excluded.observed_at,value=excluded.value WHERE excluded.sequence>node_metric_latest.sequence`,
    );
  }
  ingest(event, { failAfterHistory = false, withinTransaction = false } = {}) {
    validateEvent(event);
    const start = performance.now();
    if (!withinTransaction) this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.find.get(event.eventId);
      if (prior) {
        if (
          prior.run_id !== event.runId ||
          prior.node_id !== event.nodeId ||
          prior.sequence !== event.sequence ||
          prior.metric !== event.metric ||
          Date.parse(prior.observed_at) !== Date.parse(event.observedAt) ||
          prior.value !== event.value
        )
          throw new DomainError('Immutable identity conflict', 409);
        if (!withinTransaction) this.db.exec('COMMIT');
        return { outcome: 'duplicate' };
      }
      this.insert.run(
        event.eventId,
        event.runId,
        event.nodeId,
        event.sequence,
        event.metric,
        event.observedAt,
        event.value,
        new Date().toISOString(),
      );
      if (failAfterHistory) throw new Error('transaction fault');
      this.latest.run(
        event.runId,
        event.nodeId,
        event.metric,
        event.sequence,
        event.observedAt,
        event.value,
      );
      if (!withinTransaction) {
        this.db.exec('COMMIT');
        this.latencies.push(performance.now() - start);
        if (this.latencies.length > 4096) this.latencies.shift();
      }
      return { outcome: 'accepted' };
    } catch (error) {
      if (!withinTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
  ingestBatch(events) {
    const start = performance.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const event of events) this.ingest(event, { withinTransaction: true });
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.latencies.push(performance.now() - start);
    if (this.latencies.length > 4096) this.latencies.shift();
  }
  quarantine(event, reason) {
    this.db
      .prepare('INSERT INTO quarantine(event_id,reason,payload,created_at) VALUES(?,?,?,?)')
      .run(
        event?.eventId ?? null,
        reason,
        JSON.stringify(event).slice(0, 4096),
        new Date().toISOString(),
      );
  }
  nodes(now = Date.now()) {
    const latest = this.db
      .prepare('SELECT * FROM node_metric_latest WHERE run_id=?')
      .all(this.runId);
    return this.db
      .prepare('SELECT * FROM managed_node ORDER BY node_id')
      .all()
      .map((node) => {
        const values = Object.fromEntries(
          latest.filter((m) => m.node_id === node.node_id).map((m) => [m.metric, m]),
        );
        const seen = values.cpu_pct?.observed_at ?? null;
        const age = seen ? Math.max(0, (now - Date.parse(seen)) / 1000) : null;
        const config = JSON.parse(node.config);
        const cpu = values.cpu_pct?.value ?? null;
        const memory = values.memory_pct?.value ?? null;
        return {
          id: node.node_id,
          name: `ng-${node.role}-${node.node_id.slice(4)}`,
          region: node.region,
          role: node.role,
          cpu,
          memory,
          network: values.network_bytes_sec?.value ?? null,
          lastSeen: seen,
          ageSeconds: age,
          status:
            age === null || age > config.reportingInterval * 3
              ? 'stale'
              : cpu > config.alertThreshold || memory > config.alertThreshold
                ? 'warning'
                : 'healthy',
          workload: { status: 'UNBOUND', image: null, replicas: null },
          config,
          configVersion: node.version,
          source: 'local-agent',
        };
      });
  }
  history(id, minutes = 60, metric = 'cpu_pct') {
    return this.db
      .prepare(
        `SELECT strftime('%Y-%m-%dT%H:%M:00Z',observed_at) AS time,ROUND(AVG(value),2) AS value FROM telemetry_event WHERE run_id=? AND node_id=? AND metric=? AND observed_at>=? GROUP BY time ORDER BY time LIMIT 1441`,
      )
      .all(this.runId, id, metric, new Date(Date.now() - minutes * 60000).toISOString());
  }
  intelligence(id) {
    const history = this.db
      .prepare(
        `SELECT strftime('%Y-%m-%dT%H:%M:00Z',observed_at) AS time,ROUND(AVG(value),2) AS value FROM telemetry_event WHERE run_id=? AND node_id=? AND metric='cpu_pct' AND observed_at>=? AND observed_at<? GROUP BY time HAVING COUNT(*)=12 ORDER BY time`,
      )
      .all(
        this.runId,
        id,
        new Date(Date.now() - 60 * 60000).toISOString(),
        new Date(Math.floor(Date.now() / 60000) * 60000).toISOString(),
      );
    const last = history.at(-1);
    if (!last) return null;
    const recent = history.slice(-15);
    const mean = recent.reduce((a, r) => a + r.value, 0) / recent.length;
    const slope = recent.length > 1 ? (last.value - recent[0].value) / (recent.length - 1) : 0;
    return {
      modelVersion: 'rolling-baseline-v1',
      windowEnd: last.time,
      calculatedAt: new Date().toISOString(),
      horizonMinutes: 15,
      forecast: +Math.max(0, Math.min(100, mean + slope * 15)).toFixed(1),
      anomalyScore: +Math.min(1, Math.abs(last.value - mean) / 30).toFixed(3),
      completeness: Math.min(1, recent.length / 15),
      kind: 'baseline',
      points: Array.from({ length: 4 }, (_, i) => ({
        time: new Date(Date.parse(last.time) + i * 5 * 60000).toISOString(),
        value: +Math.max(0, Math.min(100, last.value + slope * i * 5)).toFixed(1),
      })),
    };
  }
  configure(id, desired, key, expectedVersion) {
    if (!NODE_IDS.includes(id)) throw new DomainError('Node not found', 404);
    if (!key || typeof key !== 'string' || key.length > 128)
      throw new DomainError('Idempotency-Key is required');
    if (
      !desired ||
      Object.keys(desired).some((k) => !['reportingInterval', 'alertThreshold'].includes(k)) ||
      !Number.isInteger(desired.reportingInterval) ||
      desired.reportingInterval < 1 ||
      desired.reportingInterval > 60 ||
      !Number.isInteger(desired.alertThreshold) ||
      desired.alertThreshold < 50 ||
      desired.alertThreshold > 100
    )
      throw new DomainError('Configuration fields are outside the allowed ranges');
    const fingerprint = JSON.stringify({
      id,
      reportingInterval: desired.reportingInterval,
      alertThreshold: desired.alertThreshold,
    });
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db
        .prepare('SELECT * FROM operation_request WHERE request_key=?')
        .get(key);
      if (previous) {
        if (previous.fingerprint !== fingerprint)
          throw new DomainError('Request key reused with different intent', 409);
        this.db.exec('COMMIT');
        return this.operation(previous.operation_id);
      }
      const node = this.db.prepare('SELECT * FROM managed_node WHERE node_id=?').get(id);
      if (expectedVersion !== node.version)
        throw new DomainError('Configuration changed; refresh before applying', 409);
      const opId = randomUUID(),
        now = new Date().toISOString();
      this.db
        .prepare('UPDATE managed_node SET config=?,version=version+1 WHERE node_id=?')
        .run(JSON.stringify(desired), id);
      this.db
        .prepare('INSERT INTO operation_request VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(
          opId,
          id,
          key,
          fingerprint,
          'SUCCEEDED',
          'configuration',
          JSON.stringify(desired),
          now,
          now,
          'Local reporting policy persisted and verified',
        );
      this.db.exec('COMMIT');
      return this.operation(opId);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  operation(id) {
    const row = this.db.prepare('SELECT * FROM operation_request WHERE operation_id=?').get(id);
    return row
      ? {
          id: row.operation_id,
          nodeId: row.node_id,
          status: row.status,
          kind: row.kind,
          desired: JSON.parse(row.desired),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          reason: row.reason,
        }
      : null;
  }
  operations() {
    return this.db
      .prepare('SELECT operation_id FROM operation_request ORDER BY created_at DESC LIMIT 100')
      .all()
      .map((r) => this.operation(r.operation_id));
  }
  summary() {
    const nodes = this.nodes(),
      cpu = nodes.filter((n) => n.cpu !== null && n.status !== 'stale');
    const history = this.db
      .prepare(
        `SELECT strftime('%Y-%m-%dT%H:%M:00Z',observed_at) AS time,ROUND(AVG(value),2) AS value FROM telemetry_event WHERE run_id=? AND metric='cpu_pct' AND observed_at>=? GROUP BY time ORDER BY time`,
      )
      .all(this.runId, new Date(Date.now() - 60 * 60000).toISOString());
    const samples = [...this.latencies].sort((a, b) => a - b);
    return {
      runId: this.runId,
      mode: 'local',
      now: new Date().toISOString(),
      nodes: nodes.length,
      healthy: nodes.filter((n) => n.status === 'healthy').length,
      warnings: nodes.filter((n) => n.status === 'warning').length,
      stale: nodes.filter((n) => n.status === 'stale').length,
      meanCpu: cpu.length ? +(cpu.reduce((s, n) => s + n.cpu, 0) / cpu.length).toFixed(1) : null,
      totalEvents: this.db
        .prepare('SELECT COUNT(*) AS count FROM telemetry_event WHERE run_id=?')
        .get(this.runId).count,
      eventsPerSecond: this.db
        .prepare(
          'SELECT COUNT(*)/60.0 AS rate FROM telemetry_event WHERE run_id=? AND observed_at>=?',
        )
        .get(this.runId, new Date(Date.now() - 60000).toISOString()).rate,
      commitP95Ms: samples.length
        ? +samples[Math.floor((samples.length - 1) * 0.95)].toFixed(2)
        : null,
      latencyBoundary: 'local database commit',
      history,
      services: [
        { name: 'Management API', state: 'healthy' },
        { name: 'Local event store', state: 'healthy' },
        { name: 'Agent scheduler', state: 'healthy' },
        { name: 'Kubernetes', state: 'unbound' },
      ],
    };
  }
  close() {
    this.db.close();
  }
}
