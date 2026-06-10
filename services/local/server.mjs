import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Store } from './store.mjs';
import { NODE_IDS, METRICS, createEvent, DomainError } from './domain.mjs';

export function seed(store, minutes = 60) {
  const end = Math.floor(Date.now() / 5000);
  const events = [];
  // The same source sequence always produces the same event on restart.
  for (let seq = end - minutes * 12; seq <= end; seq++)
    for (let n = 0; n < 20; n++) {
      if (n === 18 && seq > end - 8) continue;
      for (const metric of METRICS) events.push(createEvent(store.runId, n, seq, metric));
    }
  store.ingestBatch(events);
  store.latencies = [];
}
async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 4096) throw new DomainError('Payload too large', 413);
  }
  try {
    return JSON.parse(data);
  } catch {
    throw new DomainError('Invalid JSON');
  }
}
export function createApp(store) {
  const root = resolve('apps/control-plane/dist');
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (
        req.method !== 'GET' &&
        req.headers.origin &&
        ![
          'http://127.0.0.1:5173',
          'http://localhost:5173',
          'http://127.0.0.1:8080',
          'http://localhost:8080',
        ].includes(req.headers.origin)
      )
        throw new DomainError('Origin not allowed', 403);
      if (url.pathname === '/api/health')
        return send(200, { status: 'ok', mode: 'local', runId: store.runId });
      if (req.method === 'GET' && url.pathname === '/api/overview')
        return send(200, store.summary());
      if (req.method === 'GET' && url.pathname === '/api/nodes') return send(200, store.nodes());
      if (req.method === 'GET' && url.pathname === '/api/operations')
        return send(200, store.operations());
      const op = url.pathname.match(/^\/api\/operations\/([\w-]+)$/);
      if (op && req.method === 'GET') {
        const found = store.operation(op[1]);
        return send(found ? 200 : 404, found ?? { error: 'Operation not found' });
      }
      const node = url.pathname.match(
        /^\/api\/nodes\/(node\d\d)(?:\/(history|intelligence|config|operations))?$/,
      );
      if (node) {
        if (!NODE_IDS.includes(node[1])) throw new DomainError('Node not found', 404);
        if (req.method === 'GET' && !node[2])
          return send(200, {
            ...store.nodes().find((n) => n.id === node[1]),
            intelligence: store.intelligence(node[1]),
          });
        if (req.method === 'GET' && node[2] === 'history') {
          const minutes = Number(url.searchParams.get('minutes') ?? 60),
            metric = url.searchParams.get('metric') ?? 'cpu_pct';
          if (
            !Number.isInteger(minutes) ||
            minutes < 1 ||
            minutes > 1440 ||
            !METRICS.includes(metric)
          )
            throw new DomainError('Invalid history bounds');
          return send(200, store.history(node[1], minutes, metric));
        }
        if (req.method === 'GET' && node[2] === 'intelligence')
          return send(200, store.intelligence(node[1]));
        if (req.method === 'PATCH' && node[2] === 'config') {
          const data = await body(req);
          return send(
            202,
            store.configure(
              node[1],
              data.config,
              req.headers['idempotency-key'],
              data.expectedVersion,
            ),
          );
        }
        if (req.method === 'POST' && node[2] === 'operations')
          throw new DomainError(
            'Bind a Kubernetes workload in distributed mode to submit deployments',
            409,
          );
      }
      if (req.method === 'POST' && url.pathname === '/api/events') {
        const data = await body(req);
        try {
          return send(200, store.ingest(data));
        } catch (error) {
          if (error instanceof DomainError) store.quarantine(data, error.message);
          throw error;
        }
      }
      if (url.pathname === '/metrics') {
        const s = store.summary();
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' });
        return res.end(
          `# TYPE nexusgrid_events_total counter\nnexusgrid_events_total ${s.totalEvents}\n# TYPE nexusgrid_stale_nodes gauge\nnexusgrid_stale_nodes ${s.stale}\n`,
        );
      }
      if (url.pathname.startsWith('/api/')) return send(404, { error: 'Route not found' });
      if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
      const path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (path !== root && !path.startsWith(root + sep)) throw new DomainError('Invalid path', 403);
      const file = await stat(path)
        .then((s) => (s.isFile() ? path : resolve(root, 'index.html')))
        .catch(() => resolve(root, 'index.html'));
      const types = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.woff2': 'font/woff2',
      };
      res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(await readFile(file));
    } catch (error) {
      if (!res.headersSent)
        send(error.status ?? 500, { error: error.status ? error.message : 'Service unavailable' });
      else res.end();
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const store = new Store(
    process.env.DATABASE_PATH ?? '.local/nexusgrid.db',
    process.env.RUN_ID ?? 'local01',
  );
  console.log('NexusGrid: preparing local event history');
  seed(store);
  const timer = setInterval(() => {
    const seq = Math.floor(Date.now() / 5000);
    const events = [];
    NODE_IDS.forEach((_, n) => {
      if (n === 18) return;
      for (const metric of METRICS) events.push(createEvent(store.runId, n, seq, metric));
    });
    store.ingestBatch(events);
  }, 5000);
  const server = createApp(store);
  server.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '127.0.0.1', () =>
    console.log('NexusGrid API: http://127.0.0.1:8080'),
  );
  const stop = () => {
    clearInterval(timer);
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
