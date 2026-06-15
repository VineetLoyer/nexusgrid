import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState } from 'react';
import {
  X,
  ArrowRight,
  CheckCircle,
  SlidersHorizontal,
  Cpu,
  WarningCircle,
} from '@phosphor-icons/react';
import { api, time } from './api';
import { Chart } from './Chart';
import type { Node, Intelligence, Point, Operation } from './types';

export function NodeDrawer({
  node,
  onClose,
  onChange,
}: {
  node: Node | null;
  onClose: () => void;
  onChange: () => void;
}) {
  const [tab, setTab] = useState('metrics'),
    [history, setHistory] = useState<Point[]>([]),
    [intel, setIntel] = useState<Intelligence | null>(null),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false),
    [result, setResult] = useState<Operation | null>(null);
  const [interval, setIntervalValue] = useState(5),
    [threshold, setThreshold] = useState(85);
  const [token, setToken] = useState(''),
    [replicas, setReplicas] = useState(1);
  useEffect(() => {
    if (!node) return;
    setTab('metrics');
    setError('');
    setResult(null);
    setHistory([]);
    setIntel(null);
    setIntervalValue(node.config.reportingInterval);
    setThreshold(node.config.alertThreshold);
    let alive = true;
    Promise.all([
      api<Point[]>(`/nodes/${node.id}/history`),
      api<Intelligence>(`/nodes/${node.id}/intelligence`),
    ])
      .then(([h, i]) => {
        if (alive) {
          setHistory(h);
          setIntel(i);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [node?.id]);
  useEffect(() => {
    if (!result || !['ACCEPTED', 'PROGRESSING', 'UNKNOWN'].includes(result.status)) return;
    const timer = window.setInterval(() => {
      api<Operation>(`/operations/${result.id}`)
        .then((op) => setResult(op))
        .catch((e) => setError(e.message));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [result?.id, result?.status]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!node) return;
    setSaving(true);
    setError('');
    try {
      const op = await api<Operation>(`/nodes/${node.id}/config`, {
        method: 'PATCH',
        headers: {
          'Idempotency-Key': crypto.randomUUID(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          config: { reportingInterval: interval, alertThreshold: threshold },
          expectedVersion: node.configVersion,
        }),
      });
      setResult(op);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const deploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!node) return;
    setSaving(true);
    setError('');
    try {
      const op = await api<Operation>(`/nodes/${node.id}/operations`, {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID(), Authorization: `Bearer ${token}` },
        body: JSON.stringify({ image: 'nginx:1.27-alpine', replicas }),
      });
      setResult(op);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog.Root
      open={!!node}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="drawer">
          {node && (
            <>
              <div className="drawer-head">
                <div className="node-glyph">
                  <Cpu size={23} weight="light" />
                </div>
                <Dialog.Close className="icon-button" aria-label="Close node details">
                  <X size={19} />
                </Dialog.Close>
              </div>
              <div className="eyebrow">NODE INSPECTOR / {node.id.toUpperCase()}</div>
              <Dialog.Title>{node.name}</Dialog.Title>
              <Dialog.Description className="muted">
                {node.region} <span className="dot-sep">/</span> {node.role}{' '}
                <span className="dot-sep">/</span> {node.source}
              </Dialog.Description>
              <div className="drawer-status">
                <span className={`badge ${node.status}`}>
                  {node.status === 'stale'
                    ? 'Telemetry stale'
                    : node.status === 'warning'
                      ? 'Needs attention'
                      : 'Reporting normally'}
                </span>
                <span className="mono muted">
                  {node.lastSeen ? time(node.lastSeen) : 'No observation'} UTC
                </span>
              </div>
              <div className="tabs drawer-tabs">
                <button
                  className={tab === 'metrics' ? 'active' : ''}
                  onClick={() => setTab('metrics')}
                >
                  Resources
                </button>
                <button
                  className={tab === 'config' ? 'active' : ''}
                  onClick={() => setTab('config')}
                >
                  Configuration
                </button>
                <button
                  className={tab === 'workload' ? 'active' : ''}
                  onClick={() => setTab('workload')}
                >
                  Workload
                </button>
              </div>
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              {tab === 'metrics' ? (
                <>
                  <div className="drawer-kpis">
                    <div>
                      <span>CPU utilization</span>
                      <strong>
                        {node.cpu?.toFixed(1) ?? '--'}
                        <small>%</small>
                      </strong>
                    </div>
                    <div>
                      <span>Memory</span>
                      <strong>
                        {node.memory?.toFixed(1) ?? '--'}
                        <small>%</small>
                      </strong>
                    </div>
                    <div>
                      <span>Network</span>
                      <strong>
                        {node.network ? (node.network / 1048576).toFixed(1) : '--'}
                        <small>MB/s</small>
                      </strong>
                    </div>
                  </div>
                  <div className="section-label">
                    CPU HISTORY <span>Last 60 minutes</span>
                  </div>
                  <Chart points={history} height={220} />
                  <div className="insight-box">
                    <div className="insight-icon">
                      <SlidersHorizontal size={18} />
                    </div>
                    <div>
                      <b>15-minute capacity outlook</b>
                      <p>
                        {intel
                          ? `${intel.forecast.toFixed(1)}% expected CPU utilization`
                          : 'Waiting for resource history'}
                      </p>
                      <span className="mono muted">
                        {intel?.modelVersion ?? 'No model result'} · advisory
                      </span>
                    </div>
                  </div>
                  <div className="section-label">WORKLOAD STATE</div>
                  <div className="detail-row">
                    <span>Kubernetes binding</span>
                    <b className="muted">{node.workload.status}</b>
                  </div>
                  <div className="detail-row">
                    <span>Telemetry source</span>
                    <b>{node.source}</b>
                  </div>
                  <div className="detail-row">
                    <span>Observed image</span>
                    <b>{node.workload.image ?? 'No workload bound'}</b>
                  </div>
                  <p className="helper">
                    Telemetry freshness and workload readiness are evaluated independently. Bind an
                    approved workload to enable deployment operations.
                  </p>
                </>
              ) : tab === 'workload' ? (
                <form onSubmit={deploy}>
                  <div className="form-heading">
                    <Cpu size={20} />
                    <div>
                      <h3>Deployment control</h3>
                      <p className="muted">
                        Submit an approved change and track its observed rollout.
                      </p>
                    </div>
                  </div>
                  <div className="detail-row">
                    <span>Binding state</span>
                    <b>{node.workload.status}</b>
                  </div>
                  <div className="detail-row">
                    <span>Approved image</span>
                    <code>nginx:1.27-alpine</code>
                  </div>
                  {node.workload.status === 'UNBOUND' ? (
                    <div className="callout">
                      <WarningCircle size={18} />
                      <p>
                        Bind this node to its mapped Kubernetes Deployment to enable workload
                        changes.
                      </p>
                    </div>
                  ) : (
                    <>
                      <label>
                        Desired replicas <span>0–3</span>
                        <input
                          type="number"
                          min="0"
                          max="3"
                          required
                          value={replicas}
                          onChange={(e) => setReplicas(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        Operator token
                        <input
                          type="password"
                          autoComplete="off"
                          required
                          value={token}
                          onChange={(e) => setToken(e.target.value)}
                        />
                      </label>
                      <button className="primary full" disabled={saving} type="submit">
                        {saving ? 'Submitting intent…' : 'Submit deployment'}
                        <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  {result && result.kind === 'deployment' && (
                    <div className="callout" role="status">
                      <div>
                        <b>{result.status}</b>
                        <p>{result.reason}</p>
                        <code>{result.id.slice(0, 8)}</code>
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={save}>
                  <div className="form-heading">
                    <SlidersHorizontal size={20} />
                    <div>
                      <h3>Reporting policy</h3>
                      <p className="muted">Update the expected observation policy for this node.</p>
                    </div>
                  </div>
                  <label>
                    Expected reporting interval <span>seconds</span>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      required
                      value={interval}
                      onChange={(e) => setIntervalValue(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Utilization alert threshold <span>percent</span>
                    <input
                      type="number"
                      min="50"
                      max="100"
                      required
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                    />
                  </label>
                  {node.source === 'mqtt-agent' && (
                    <label>
                      Operator token
                      <input
                        type="password"
                        autoComplete="off"
                        required
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                      />
                    </label>
                  )}
                  <div className="callout">
                    <WarningCircle size={18} />
                    <p>
                      Freshness expires after three expected intervals. Configuration version{' '}
                      {node.configVersion} is checked before saving.
                    </p>
                  </div>
                  <button className="primary full" disabled={saving} type="submit">
                    {saving ? 'Applying configuration…' : 'Apply configuration'}
                    <ArrowRight size={16} />
                  </button>
                  {result && result.kind === 'configuration' && (
                    <div className="success" role="status">
                      <CheckCircle size={19} />
                      <div>
                        <b>Configuration verified</b>
                        <p>{result.reason}</p>
                        <code>{result.id.slice(0, 8)}</code>
                      </div>
                    </div>
                  )}
                </form>
              )}
              <div className="drawer-foot">
                <span className="status-dot" /> Persisted observations{' '}
                <span className="mono">{node.id}</span>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
