import { mkdirSync, writeFileSync } from 'node:fs';
import { createEvent } from '../services/local/domain.mjs';
const base = process.env.NEXUSGRID_URL ?? 'http://127.0.0.1:8080',
  count = Number(process.env.EVENT_COUNT ?? 600),
  rate = Number(process.env.EVENT_RATE ?? 120);
if (
  !Number.isInteger(count) ||
  count < 1 ||
  count > 100000 ||
  !Number.isFinite(rate) ||
  rate < 1 ||
  rate > 1000
)
  throw new Error('Set EVENT_COUNT 1–100000 and EVENT_RATE 1–1000');
const runId = `bench-${Date.now()}`,
  samples = [],
  errors = [],
  pending = [];
let accepted = 0;
const start = performance.now();
for (let i = 0; i < count; i++) {
  const deadline = start + (i * 1000) / rate;
  await new Promise((r) => setTimeout(r, Math.max(0, deadline - performance.now())));
  const event = createEvent(
    runId,
    i % 20,
    Math.floor(Date.now() / 5000) + Math.floor(i / 60),
    ['cpu_pct', 'memory_pct', 'network_bytes_sec'][Math.floor(i / 20) % 3],
  );
  const sent = performance.now();
  pending.push(
    fetch(base + '/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(10000),
    })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        samples.push(performance.now() - sent);
        if (data.outcome === 'accepted') accepted++;
      })
      .catch((e) => errors.push(e.message)),
  );
}
await Promise.all(pending);
samples.sort((a, b) => a - b);
const result = {
  runId,
  boundary: 'HTTP client request to local durable acknowledgement',
  offered: count,
  accepted,
  errors: errors.length,
  errorSamples: errors.slice(0, 5),
  elapsedSeconds: (performance.now() - start) / 1000,
  offeredRate: rate,
  p50Ms: samples[Math.floor((samples.length - 1) * 0.5)] ?? null,
  p95Ms: samples[Math.floor((samples.length - 1) * 0.95)] ?? null,
  p99Ms: samples[Math.floor((samples.length - 1) * 0.99)] ?? null,
};
mkdirSync('reports', { recursive: true });
writeFileSync('reports/local-benchmark.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (errors.length || accepted !== count) process.exitCode = 1;
