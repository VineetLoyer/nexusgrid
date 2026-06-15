import { useEffect, useRef, useState } from 'react';
import {
  SquaresFour,
  Stack,
  Waveform,
  Sparkle,
  ArrowsClockwise,
  BookOpen,
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  Bell,
  MagnifyingGlass,
  CaretDown,
  DownloadSimple,
  Pause,
  Play,
  Cpu,
  GlobeHemisphereWest,
  CheckCircle,
  Warning,
  Clock,
  TerminalWindow,
  GearSix,
  Pulse,
  Funnel,
  CircleNotch,
} from '@phosphor-icons/react';
import { api, exportJson, number, time } from './api';
import { Chart, Spark } from './Chart';
import { NodeDrawer } from './NodeDrawer';
import type { Node, Overview, Operation, Intelligence } from './types';

const NAV = [
  { label: 'Overview', icon: SquaresFour },
  { label: 'Fleet', icon: Stack },
  { label: 'Telemetry', icon: Waveform },
  { label: 'Intelligence', icon: Sparkle },
  { label: 'Operations', icon: ArrowsClockwise },
];
export default function App() {
  const [view, setView] = useState('Overview'),
    [overview, setOverview] = useState<Overview | null>(null),
    [nodes, setNodes] = useState<Node[]>([]),
    [ops, setOps] = useState<Operation[]>([]),
    [intel, setIntel] = useState<Record<string, Intelligence | null>>({}),
    [error, setError] = useState(''),
    [live, setLive] = useState(true),
    [query, setQuery] = useState(''),
    [region, setRegion] = useState('all'),
    [status, setStatus] = useState('all'),
    [sort, setSort] = useState('id'),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<string | null>(null),
    [range, setRange] = useState('1h'),
    [refreshing, setRefreshing] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const focusSearch = () => {
    if (search.current) {
      search.current.focus();
      return;
    }
    setView('Fleet');
    requestAnimationFrame(() => search.current?.focus());
  };
  const refresh = async () => {
    setRefreshing(true);
    try {
      const [o, n, p] = await Promise.all([
        api<Overview>('/overview'),
        api<Node[]>('/nodes'),
        api<Operation[]>('/operations'),
      ]);
      setOverview(o);
      setNodes(n);
      setOps(p);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!live) return;
    const interval = window.setInterval(() => {
      void refresh();
    }, 5000);
    return () => window.clearInterval(interval);
  }, [live]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.key === '/' && !(e.target instanceof HTMLInputElement)) ||
        ((e.ctrlKey || e.metaKey) && e.key === 'k')
      ) {
        e.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    setPage(0);
  }, [query, region, status, view]);
  useEffect(() => {
    if (view !== 'Intelligence') return;
    let active = true;
    Promise.all(
      nodes.map(
        async (n) => [n.id, await api<Intelligence>(`/nodes/${n.id}/intelligence`)] as const,
      ),
    )
      .then((entries) => {
        if (active) setIntel(Object.fromEntries(entries));
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [view, nodes]);
  let filtered = nodes.filter(
    (n) =>
      `${n.id} ${n.name} ${n.role}`.toLowerCase().includes(query.toLowerCase()) &&
      (region === 'all' || region === n.region) &&
      (status === 'all' || status === n.status),
  );
  filtered = filtered.sort((a, b) =>
    sort === 'cpu' ? (b.cpu ?? -1) - (a.cpu ?? -1) : a.id.localeCompare(b.id),
  );
  const size = view === 'Overview' ? 7 : 12,
    visible = filtered.slice(page * size, (page + 1) * size),
    alerts = nodes.filter((n) => n.status !== 'healthy');
  const go = (next: string) => {
    setView(next);
    setQuery('');
    setStatus('all');
    setRegion('all');
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go('Overview');
          }}
        >
          <div className="brand-mark">
            <Stack size={22} weight="bold" />
          </div>
          NexusGrid<span className="brand-period">.</span>
        </a>
        <div className="workspace">
          <span className="workspace-icon">N</span>
          <div>
            <b>Personal workspace</b>
            <small>Infrastructure / local</small>
          </div>
          <CaretDown size={13} />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav>
          {NAV.map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => go(label)}
              className={view === label ? 'nav-item active' : 'nav-item'}
            >
              <Icon size={19} weight="regular" />
              {label}
              {label === 'Fleet' && <span className="nav-count">20</span>}
              {label === 'Intelligence' && <span className="new-tag">ML</span>}
            </button>
          ))}
        </nav>
        <div className="nav-caption resources">RESOURCES</div>
        <a
          className="nav-item"
          href="https://github.com/VineetLoyer/nexusgrid/tree/main/docs"
          target="_blank"
          rel="noreferrer"
        >
          <BookOpen size={19} />
          Documentation
          <ArrowUpRight size={13} />
        </a>
        <div className="sidebar-bottom">
          <div className="environment">
            <span className="status-dot" />
            <b>Local environment</b>
            <small>No external services</small>
            <div className="env-line">
              <span>ACTIVE RUN</span>
              <code>{overview?.runId ?? 'connecting'}</code>
            </div>
          </div>
          <div className="user">
            <div className="avatar">VL</div>
            <div>
              <b>Vineet Loyer</b>
              <small>Workspace owner</small>
            </div>
            <span className="user-dot" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <b>{view}</b>
            <span className="environment-tag">LOCAL</span>
          </div>
          <div className="top-actions">
            <button className="search-shortcut" onClick={focusSearch}>
              <MagnifyingGlass size={15} />
              Quick search <kbd>⌘ K</kbd>
            </button>
            <div className="top-divider" />
            <button
              className="icon-button notification"
              aria-label={`View ${alerts.length} fleet alerts`}
              onClick={() => {
                go('Fleet');
                setStatus('warning');
              }}
            >
              <Bell size={19} />
              {alerts.length > 0 && <i />}
            </button>
            <div className="avatar tiny">VL</div>
          </div>
        </header>
        <div className="market-strip">
          <span>
            <i className={`status-dot ${error ? 'red' : ''}`} />
            {error ? 'CONNECTION LOST' : live ? 'STREAM CONNECTED' : 'REFRESH PAUSED'}
          </span>
          <span>
            FLEET <b>{overview?.nodes ?? '--'}</b>
          </span>
          <span>
            INGEST{' '}
            <b>
              {overview?.eventsPerSecond.toFixed(1) ?? '--'} <em>evt/s</em>
            </b>
          </span>
          <span>
            CPU AVG{' '}
            <b>
              {overview?.meanCpu ?? '--'}
              <em>%</em>
            </b>
          </span>
          <span>
            STORE{' '}
            <b>
              SQLite <em>/ WAL</em>
            </b>
          </span>
          <span className="strip-clock">{overview ? time(overview.now) : '--:--'} UTC</span>
        </div>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">INFRASTRUCTURE INTELLIGENCE</div>
              <h1>
                {view === 'Overview'
                  ? 'Fleet overview'
                  : view === 'Fleet'
                    ? 'Your infrastructure'
                    : view === 'Telemetry'
                      ? 'Telemetry explorer'
                      : view === 'Intelligence'
                        ? 'Resource intelligence'
                        : 'Operation ledger'}
              </h1>
              <p>
                {view === 'Overview'
                  ? 'Every node. Every signal. One clear picture.'
                  : view === 'Fleet'
                    ? 'Observe resource pressure and reporting freshness across your fleet.'
                    : view === 'Telemetry'
                      ? 'Follow persisted observations from source to current state.'
                      : view === 'Intelligence'
                        ? 'Capacity forecasts and unusual behavior, with evidence.'
                        : 'Track intent, verification, and the outcome of every change.'}
              </p>
            </div>
            <div className="heading-actions">
              <button className={`button live ${live ? 'on' : ''}`} onClick={() => setLive(!live)}>
                {live ? <Pause size={13} /> : <Play size={13} />} {live ? 'Live' : 'Paused'}
              </button>
              <button
                className="button"
                onClick={() =>
                  exportJson(`nexusgrid-${view.toLowerCase()}.json`, {
                    exportedAt: new Date().toISOString(),
                    overview,
                    nodes,
                    operations: ops,
                  })
                }
              >
                <DownloadSimple size={15} />
                Export report
              </button>
            </div>
          </div>
          {error && (
            <div className="error connection-error" role="alert">
              <Warning size={18} />
              <span>Could not refresh: {error}. Last successful observations remain visible.</span>
              <button onClick={() => void refresh()}>Retry</button>
            </div>
          )}
          {!overview && !error ? (
            <div className="loading">
              <CircleNotch size={24} className="spin" />
              Connecting to your control plane…
            </div>
          ) : null}
          {overview && (
            <>
              {(view === 'Overview' || view === 'Telemetry') && (
                <>
                  <div className="kpi-grid">
                    <Kpi
                      label="Reporting nodes"
                      value={`${overview.nodes - overview.stale}`}
                      suffix={`/ ${overview.nodes}`}
                      icon={<Stack size={16} />}
                      foot={`${overview.healthy} healthy`}
                      tone="green"
                      points={[]}
                    />
                    <Kpi
                      label="Events persisted"
                      value={number(overview.totalEvents)}
                      icon={<Waveform size={16} />}
                      foot={`${overview.eventsPerSecond.toFixed(1)} events / second`}
                      points={[]}
                    />
                    <Kpi
                      label="Store commit · p95"
                      value={overview.commitP95Ms?.toFixed(2) ?? '--'}
                      suffix="ms"
                      icon={<Pulse size={16} />}
                      foot="Local database boundary"
                      points={[]}
                      tone="green"
                    />
                    <Kpi
                      label="Needs attention"
                      value={String(overview.warnings + overview.stale)}
                      icon={<Warning size={16} />}
                      foot={`${overview.warnings} resource · ${overview.stale} stale`}
                      tone="amber"
                      points={[]}
                    />
                  </div>
                  <div className="overview-grid">
                    <section className="panel utilization-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Resource utilization</h2>
                          <p>
                            Fleet average <span className="dot-sep">/</span> CPU
                          </p>
                        </div>
                        <div className="segmented">
                          {['15m', '1h'].map((r) => (
                            <button
                              className={range === r ? 'active' : ''}
                              key={r}
                              onClick={() => setRange(r)}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="chart-summary">
                        <strong>
                          {overview.meanCpu ?? '--'}
                          <small>%</small>
                        </strong>
                        <span>
                          <i className="legend-dot" />
                          CPU utilization
                        </span>
                        <span className="chart-note">1 minute aggregation</span>
                      </div>
                      <Chart
                        points={range === '15m' ? overview.history.slice(-15) : overview.history}
                        height={193}
                      />
                      <div className="chart-footer">
                        <span>
                          <span className="status-dot" />
                          Source observations
                        </span>
                        <span>Updated every 5 seconds</span>
                      </div>
                    </section>
                    <section className="panel attention-panel">
                      <div className="panel-heading">
                        <h2>Attention required</h2>
                        <span className="count-pill">{alerts.length}</span>
                      </div>
                      <p className="panel-subtitle">Signals worth a closer look.</p>
                      <div className="alert-list">
                        {alerts.length ? (
                          alerts.slice(0, 3).map((n) => (
                            <button
                              className="alert-item"
                              key={n.id}
                              onClick={() => setSelected(n.id)}
                            >
                              <div
                                className={`alert-glyph ${n.status === 'stale' ? 'stale' : 'warning'}`}
                              >
                                {n.status === 'stale' ? <Clock size={17} /> : <Warning size={17} />}
                              </div>
                              <div>
                                <b>
                                  {n.status === 'stale'
                                    ? 'Telemetry is stale'
                                    : n.memory && n.memory > 85
                                      ? 'Memory pressure'
                                      : 'Elevated CPU utilization'}
                                </b>
                                <p>
                                  {n.name} <span>· {n.region}</span>
                                </p>
                                <small>
                                  {n.status === 'stale'
                                    ? `${Math.round(n.ageSeconds ?? 0)}s since last observation`
                                    : `${Math.max(n.cpu ?? 0, n.memory ?? 0).toFixed(1)}% utilization`}
                                </small>
                              </div>
                              <ArrowUpRight size={15} />
                            </button>
                          ))
                        ) : (
                          <div className="empty">
                            <CheckCircle size={24} />
                            All nodes are reporting normally.
                          </div>
                        )}
                      </div>
                      <button className="text-link" onClick={() => go('Fleet')}>
                        Explore fleet health <ArrowRight size={14} />
                      </button>
                    </section>
                  </div>
                </>
              )}
              {(view === 'Overview' || view === 'Fleet') && (
                <section className="panel fleet-panel">
                  <div className="panel-heading">
                    <div className="inline-title">
                      <h2>Node inventory</h2>
                      <span className="count-pill">{filtered.length}</span>
                    </div>
                    <button
                      className="icon-button"
                      onClick={() => void refresh()}
                      aria-label="Refresh inventory"
                    >
                      <ArrowsClockwise size={17} className={refreshing ? 'spin' : ''} />
                    </button>
                  </div>
                  <div className="table-toolbar">
                    <div className="search-field">
                      <MagnifyingGlass size={16} />
                      <input
                        ref={search}
                        aria-label="Search nodes"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search by name, ID, or role…"
                      />
                      <kbd>/</kbd>
                    </div>
                    <div className="filters">
                      <GlobeHemisphereWest size={15} />
                      <select
                        aria-label="Filter region"
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                      >
                        <option value="all">All regions</option>
                        {['us-east-1', 'us-west-2', 'eu-west-1'].map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <Funnel size={14} />
                      <select
                        aria-label="Filter health"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="all">All statuses</option>
                        <option value="healthy">Healthy</option>
                        <option value="warning">Warning</option>
                        <option value="stale">Stale</option>
                      </select>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>NODE / WORKLOAD</th>
                          <th>REGION</th>
                          <th>REPORTING</th>
                          <th>
                            <button onClick={() => setSort(sort === 'cpu' ? 'id' : 'cpu')}>
                              CPU <ArrowDown size={11} />
                            </button>
                          </th>
                          <th>MEMORY</th>
                          <th>NETWORK</th>
                          <th>LAST SEEN</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((n) => (
                          <tr key={n.id} onClick={() => setSelected(n.id)}>
                            <td>
                              <button
                                className="node-link"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelected(n.id);
                                }}
                              >
                                <span className="table-node-icon">
                                  <Cpu size={16} />
                                </span>
                                <span>
                                  <b>{n.name}</b>
                                  <small>
                                    {n.id} <span>· {n.role}</span>
                                  </small>
                                </span>
                              </button>
                            </td>
                            <td className="mono region-cell">{n.region}</td>
                            <td>
                              <span className={`badge ${n.status}`}>
                                <i />
                                {n.status === 'stale'
                                  ? 'Stale'
                                  : n.status === 'warning'
                                    ? 'Warning'
                                    : 'Healthy'}
                              </span>
                            </td>
                            <td>
                              <Resource value={n.cpu} warning={!!n.cpu && n.cpu > 85} />
                            </td>
                            <td>
                              <Resource value={n.memory} warning={!!n.memory && n.memory > 85} />
                            </td>
                            <td className="mono">
                              {n.network ? (n.network / 1048576).toFixed(2) : '--'}{' '}
                              <span className="muted">MB/s</span>
                            </td>
                            <td className="mono muted">
                              {n.ageSeconds !== null
                                ? `${Math.round(n.ageSeconds)}s ago`
                                : 'Unavailable'}
                            </td>
                            <td>
                              <ArrowUpRight size={14} className="muted" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!filtered.length && (
                    <div className="empty">
                      No nodes match these filters.
                      <button
                        className="text-link"
                        onClick={() => {
                          setQuery('');
                          setRegion('all');
                          setStatus('all');
                        }}
                      >
                        Clear filters
                      </button>
                    </div>
                  )}
                  <div className="table-footer">
                    <span>
                      Showing {filtered.length ? page * size + 1 : 0}–
                      {Math.min((page + 1) * size, filtered.length)} of {filtered.length} nodes
                    </span>
                    <div>
                      <button
                        className="button compact"
                        disabled={!page}
                        onClick={() => setPage(page - 1)}
                      >
                        Previous
                      </button>
                      <button
                        className="button compact"
                        disabled={(page + 1) * size >= filtered.length}
                        onClick={() => setPage(page + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </section>
              )}
              {view === 'Telemetry' && (
                <section className="panel telemetry-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Collection topology</h2>
                      <p>One identity follows each metric through persistence.</p>
                    </div>
                    <span className="badge healthy">Local path active</span>
                  </div>
                  <div className="pipeline">
                    {[
                      { icon: Cpu, name: '20 logical agents', detail: 'Three metrics / 5 seconds' },
                      {
                        icon: Waveform,
                        name: 'Event contract v1',
                        detail: 'Identity + validation',
                      },
                      {
                        icon: Stack,
                        name: 'Transactional store',
                        detail: 'History + latest state',
                      },
                      {
                        icon: TerminalWindow,
                        name: 'Control plane',
                        detail: 'Read models / 5s refresh',
                      },
                    ].map(({ icon: Icon, name, detail }, i) => (
                      <div className="pipeline-part" key={name}>
                        <div className="pipeline-box">
                          <Icon size={25} weight="light" />
                          <b>{name}</b>
                          <span>{detail}</span>
                        </div>
                        {i < 3 && <ArrowRight className="pipeline-arrow" size={19} />}
                      </div>
                    ))}
                  </div>
                  <div className="contract-example">
                    <span className="eyebrow">OBSERVATION IDENTITY</span>
                    <code>
                      {overview.runId}-node07-{'{sequence}'}-cpu_pct
                    </code>
                    <p>
                      Retries preserve identity. History remains immutable. Current state only
                      advances.
                    </p>
                  </div>
                </section>
              )}
              {view === 'Intelligence' && (
                <>
                  <div className="intelligence-banner">
                    <div className="insight-icon">
                      <Sparkle size={23} />
                    </div>
                    <div>
                      <h2>Look ahead, stay in control.</h2>
                      <p>15-minute CPU outlooks. Versioned results. Operator-led decisions.</p>
                    </div>
                    <span className="model-tag">
                      {Object.values(intel).find(Boolean)?.modelVersion ?? 'Loading models'}
                    </span>
                  </div>
                  <div className="intelligence-grid">
                    {nodes.slice(0, 6).map((n) => (
                      <section className="panel intelligence-card" key={n.id}>
                        <div className="panel-heading">
                          <div>
                            <button className="node-link" onClick={() => setSelected(n.id)}>
                              <h2>{n.name}</h2>
                              <ArrowUpRight size={14} />
                            </button>
                            <p>{n.region}</p>
                          </div>
                          <span className={`badge ${n.status}`}>{n.status}</span>
                        </div>
                        {intel[n.id] ? (
                          <>
                            <div className="forecast-value">
                              <span>Expected CPU · +15 min</span>
                              <strong>
                                {intel[n.id]!.forecast}
                                <small>%</small>
                              </strong>
                            </div>
                            <Chart points={intel[n.id]!.points} height={135} forecast />
                            <div className="model-footer">
                              <span>Coverage {(intel[n.id]!.completeness * 100).toFixed(0)}%</span>
                              <span>Window {time(intel[n.id]!.windowEnd)}</span>
                            </div>
                          </>
                        ) : (
                          <div className="empty">Loading advisory result…</div>
                        )}
                      </section>
                    ))}
                  </div>
                </>
              )}
              {view === 'Operations' && (
                <section className="panel operations-panel">
                  <div className="panel-heading">
                    <h2>Recent changes</h2>
                    <span className="count-pill">{ops.length}</span>
                  </div>
                  {ops.length ? (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>OPERATION</th>
                            <th>TARGET</th>
                            <th>STATUS</th>
                            <th>VERIFICATION</th>
                            <th>CREATED</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ops.map((op) => (
                            <tr key={op.id}>
                              <td>
                                <b>{op.kind}</b>
                                <small className="mono block muted">{op.id.slice(0, 8)}</small>
                              </td>
                              <td>
                                <button
                                  className="text-link"
                                  onClick={() => setSelected(op.nodeId)}
                                >
                                  {op.nodeId}
                                  <ArrowUpRight size={13} />
                                </button>
                              </td>
                              <td>
                                <span
                                  className={`badge ${op.status === 'SUCCEEDED' ? 'healthy' : 'warning'}`}
                                >
                                  {op.status}
                                </span>
                              </td>
                              <td>{op.reason}</td>
                              <td className="mono muted">{time(op.createdAt)} UTC</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="empty operations-empty">
                      <div className="empty-icon">
                        <GearSix size={30} weight="light" />
                      </div>
                      <h3>A clear record of every change.</h3>
                      <p>
                        Open a node and update its reporting policy to create your first operation.
                      </p>
                      <button
                        className="primary"
                        onClick={() => {
                          setSelected('node01');
                        }}
                      >
                        Inspect a node <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                </section>
              )}
              <footer className="page-footer">
                <span>
                  <span className="status-dot" />{' '}
                  {error ? 'Refresh unavailable' : 'Control plane operational'}
                </span>
                <span>
                  {overview.mode.toUpperCase()} <span className="dot-sep">/</span> {overview.runId}{' '}
                  <span className="dot-sep">/</span> 20 logical nodes
                </span>
                <a
                  href="https://github.com/VineetLoyer/nexusgrid/tree/main/docs/runbook.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  Operator runbook <ArrowUpRight size={12} />
                </a>
              </footer>
            </>
          )}
        </main>
      </div>
      <NodeDrawer
        node={nodes.find((n) => n.id === selected) ?? null}
        onClose={() => setSelected(null)}
        onChange={() => void refresh()}
      />
    </div>
  );
}
function Kpi({
  label,
  value,
  suffix,
  icon,
  foot,
  tone = 'violet',
  points,
}: {
  label: string;
  value: string;
  suffix?: string;
  icon: React.ReactNode;
  foot: string;
  tone?: string;
  points: number[];
}) {
  return (
    <section className="kpi">
      <div className="kpi-label">
        {label}
        {icon}
      </div>
      <div className="kpi-value">
        {value}
        <small>{suffix}</small>
        {points.length > 0 && (
          <Spark points={points} color={tone === 'green' ? '#4fcaa6' : '#8b80ff'} />
        )}
      </div>
      <div className={`kpi-foot ${tone}`}>
        {tone === 'amber' ? (
          <Warning size={12} />
        ) : tone === 'green' ? (
          <CheckCircle size={12} />
        ) : (
          <Waveform size={12} />
        )}{' '}
        {foot}
      </div>
    </section>
  );
}
function Resource({ value, warning }: { value: number | null; warning: boolean }) {
  return (
    <div className={`resource ${warning ? 'hot' : ''}`}>
      <span className="mono">
        {value?.toFixed(1) ?? '--'}
        <small>%</small>
      </span>
      <div className="resource-track">
        <i style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}
