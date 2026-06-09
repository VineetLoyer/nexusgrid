export const METRICS = ['cpu_pct', 'memory_pct', 'network_bytes_sec'];
export const NODE_IDS = Array.from(
  { length: 20 },
  (_, i) => `node${String(i + 1).padStart(2, '0')}`,
);
export class DomainError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function validateEvent(event) {
  const keys = [
    'eventId',
    'runId',
    'nodeId',
    'sequence',
    'observedAt',
    'metric',
    'value',
    'schemaVersion',
  ];
  if (
    !event ||
    typeof event !== 'object' ||
    Array.isArray(event) ||
    Object.keys(event).some((k) => !keys.includes(k))
  )
    throw new DomainError('Invalid event envelope');
  if (!keys.every((k) => Object.hasOwn(event, k))) throw new DomainError('Missing event fields');
  if (
    typeof event.runId !== 'string' ||
    typeof event.nodeId !== 'string' ||
    typeof event.eventId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,48}$/.test(event.runId) ||
    !NODE_IDS.includes(event.nodeId)
  )
    throw new DomainError('Unknown run or node');
  if (!Number.isSafeInteger(event.sequence) || event.sequence < 0 || event.schemaVersion !== 1)
    throw new DomainError('Invalid sequence or schema version');
  if (
    !METRICS.includes(event.metric) ||
    !Number.isFinite(event.value) ||
    event.value < 0 ||
    (event.metric !== 'network_bytes_sec' && event.value > 100)
  )
    throw new DomainError('Invalid metric value');
  if (
    typeof event.observedAt !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(event.observedAt) ||
    !Number.isFinite(Date.parse(event.observedAt))
  )
    throw new DomainError('observedAt must be UTC');
  if (new Date(event.observedAt).toISOString().slice(0, 19) !== event.observedAt.slice(0, 19))
    throw new DomainError('Invalid calendar timestamp');
  const identity = `${event.runId}-${event.nodeId}-${event.sequence}-${event.metric}`;
  if (event.eventId !== identity)
    throw new DomainError('Event identity does not match its immutable scope');
  return event;
}
export function sample(nodeIndex, sequence, metric) {
  const cycle = Math.sin(sequence / 95 + nodeIndex * 0.55);
  const noise = Math.sin(sequence * 1.37 + nodeIndex * 7) * 2.8;
  const pressure = nodeIndex === 6 ? 34 : nodeIndex === 13 ? 14 : 0;
  if (metric === 'cpu_pct')
    return +Math.min(99, Math.max(5, 32 + nodeIndex * 1.1 + cycle * 10 + noise + pressure)).toFixed(
      2,
    );
  if (metric === 'memory_pct')
    return +Math.min(98, 44 + nodeIndex * 1.3 + cycle * 4 + (nodeIndex === 13 ? 28 : 0)).toFixed(2);
  return Math.round((1.3 + nodeIndex * 0.16 + (cycle + 1) * 0.9) * 1024 * 1024);
}
export function createEvent(runId, nodeIndex, sequence, metric) {
  const nodeId = NODE_IDS[nodeIndex];
  return {
    eventId: `${runId}-${nodeId}-${sequence}-${metric}`,
    runId,
    nodeId,
    sequence,
    observedAt: new Date(sequence * 5000).toISOString(),
    metric,
    value: sample(nodeIndex, sequence, metric),
    schemaVersion: 1,
  };
}
