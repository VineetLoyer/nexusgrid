import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../services/local/store.mjs';
import { createApp } from '../services/local/server.mjs';
import { createEvent } from '../services/local/domain.mjs';
test('API validates input, quarantines conflicts and serves durable fleet state', async (t) => {
  const store = new Store(':memory:', 'test');
  const app = createApp(store);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(async () => {
    await new Promise((r) => app.close(r));
    store.close();
  });
  const base = `http://127.0.0.1:${app.address().port}`;
  const e = createEvent('test', 0, Math.floor(Date.now() / 5000), 'cpu_pct');
  const post = (value) =>
    fetch(base + '/api/events', { method: 'POST', body: JSON.stringify(value) });
  assert.equal((await post(e)).status, 200);
  assert.equal((await post({ ...e, value: 99 })).status, 409);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM quarantine').get().n, 1);
  assert.equal((await (await fetch(base + '/api/nodes')).json()).length, 20);
  assert.equal((await fetch(base + '/api/nodes/node01/history?minutes=99999')).status, 400);
  assert.equal(
    (
      await fetch(base + '/api/events', {
        method: 'POST',
        headers: { Origin: 'https://untrusted.example' },
        body: JSON.stringify(e),
      })
    ).status,
    403,
  );
});
