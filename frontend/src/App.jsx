import { useCallback, useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { sampleToChartPoints } from "./signal.js";

const navigation = [
  ["Overview", "⌂"], ["Signal visualization", "〰"], ["Presence detection", "◉"],
  ["Motion analysis", "↗"], ["Sensor management", "▣"], ["Simulation lab", "⚙"],
  ["Experiment history", "▤"], ["Settings", "☼"], ["About project", "ⓘ"],
];
const API = "/api";
const authToken = () => localStorage.getItem("ruview-token");

async function request(path, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(authToken() ? { Authorization: `Bearer ${authToken()}` } : {}), ...options.headers };
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `Request failed (${response.status})`);
  }
  return response.json();
}

function Login({ onLogin }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const { token } = await request("/auth/login", { method: "POST", body: JSON.stringify({ password }) });
      localStorage.setItem("ruview-token", token);
      onLogin();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <main className="login-wrap"><form className="login-card" onSubmit={submit}>
    <div className="brand-mark shadow-sm">R</div><p className="eyebrow">LOCAL LAB CONSOLE</p><h1>Welcome back</h1>
    <p className="muted">Sign in to your private WiFi sensing workspace.</p>
    <label htmlFor="password">Admin password</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
    {error && <div className="error-box">{error}</div>}<button className="primary full" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
    <p className="tiny muted">Local-only educational prototype · No cloud connection</p>
  </form></main>;
}

function App() {
  const [loggedIn, setLoggedIn] = useState(Boolean(authToken()));
  const [page, setPage] = useState("Overview");
  const [dark, setDark] = useState(true);
  const [sample, setSample] = useState(null);
  const [history, setHistory] = useState([]);
  const [experiments, setExperiments] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [condition, setCondition] = useState("walking");
  const [experiment, setExperiment] = useState(null);
  const [label, setLabel] = useState("Lab experiment");
  const [consent, setConsent] = useState(false);
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [status, exp, sensorList, appHealth] = await Promise.all([
        request("/simulation/status"), request("/experiments"), request("/sensors"), request("/health"),
      ]);
      setRunning(status.running); setExperiments(exp.experiments); setSensors(sensorList.sensors); setHealth(appHealth); setError("");
    } catch (e) { setError(e.message); }
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    refresh();
    let socket;
    let retry;
    let alive = true;
    const connect = () => {
      if (!alive) return;
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${location.host}/api/ws/stream?token=${encodeURIComponent(authToken() || "")}`);
      socket.onmessage = event => {
        try {
          const next = JSON.parse(event.data);
          const points = sampleToChartPoints(next);
          setSample(next);
          setHistory(old => [...old.slice(-47), ...points]);
        } catch (e) { setError(`Invalid signal sample: ${e.message}`); }
      };
      socket.onclose = () => { if (alive) retry = setTimeout(connect, 1500); };
      socket.onerror = () => socket.close();
    };
    connect();
    const interval = setInterval(refresh, 10000);
    return () => { alive = false; clearInterval(interval); clearTimeout(retry); socket?.close(); };
  }, [loggedIn, refresh]);

  const chartData = useMemo(() => history.slice(-128).map((point, index) => ({ ...point, index })), [history]);
  async function startSimulation(nextCondition = condition) {
    try { await request("/simulation/start", { method: "POST", body: JSON.stringify({ condition: nextCondition }) }); setCondition(nextCondition); setRunning(true); setToast("Simulation started"); }
    catch (e) { setError(e.message); }
  }
  async function stopSimulation() {
    try { await request("/simulation/stop", { method: "POST" }); setRunning(false); setToast("Simulation stopped"); }
    catch (e) { setError(e.message); }
  }
  async function startExperiment(mode = "simulation") {
    try {
      const result = await request("/experiments", { method: "POST", body: JSON.stringify({ label, mode, consent_confirmed: consent }) });
      setExperiment(result); setRunning(true); await refresh(); setToast("Experiment started");
    } catch (e) { setError(e.message); }
  }
  async function stopExperiment() {
    try {
      if (experiment) await request(`/experiments/${experiment.id}/stop`, { method: "POST" });
      setExperiment(null); setRunning(false); await refresh(); setToast("Experiment stopped");
    } catch (e) { setError(e.message); }
  }
  async function deleteData() {
    if (!window.confirm("Delete all experiment metadata? This cannot be undone.")) return;
    try { await request("/experiments", { method: "DELETE" }); setExperiments([]); setExperiment(null); setToast("Experiment metadata deleted"); }
    catch (e) { setError(e.message); }
  }
  async function exportData() {
    try {
      const response = await fetch(`${API}/experiments/export`, { headers: { Authorization: `Bearer ${authToken()}` } });
      if (!response.ok) throw new Error("Could not export experiment records.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = "ruview-experiments.csv"; link.click();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e.message); }
  }

  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;
  const data = sample;

  return <div className={`app-shell ${dark ? "dark" : "light"}`}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark shadow-sm">R</div><div><b>ruview</b><small>SENSING LAB</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{navigation.map(([name, icon]) => <button key={name} className={`nav-item ${page === name ? "selected" : ""}`} onClick={() => setPage(name)}><span className="nav-icon">{icon}</span>{name}</button>)}</nav>
      <div className="sidebar-bottom"><div className="privacy-chip"><span className="dot green" />LOCAL & PRIVATE<small>Data stays on this device</small></div><button className="nav-item" onClick={() => { localStorage.removeItem("ruview-token"); setLoggedIn(false); }}>↪ Sign out</button></div>
    </aside>
    <main className="main-panel">
      <header className="topbar"><div><div className="breadcrumb">Workspace <span>/</span> {page}</div><h1>{page}</h1></div><div className="top-actions"><span className="live-badge"><i className={`dot ${running ? "green pulse" : "gray"}`} />{running ? "SIMULATION ACTIVE" : "SIMULATION STOPPED"}</span><button className="icon-btn" title="Toggle theme" onClick={() => setDark(!dark)}>{dark ? "☼" : "☾"}</button><div className="avatar">L</div></div></header>
      {error && <div className="error-banner"><span>⚠ {error}</span><button onClick={() => setError("")}>Dismiss</button></div>}
      {toast && <div className="toast" onAnimationEnd={() => setToast("")}>{toast}</div>}
      <div className="content">
        {page === "Overview" && <Overview data={data} chartData={chartData} running={running} start={startSimulation} stop={stopSimulation} setPage={setPage} experiments={experiments} health={health} />}
        {page === "Signal visualization" && <SignalPage data={data} chartData={chartData} />}
        {page === "Presence detection" && <PresencePage data={data} />}
        {page === "Motion analysis" && <MotionPage data={data} />}
        {page === "Sensor management" && <SensorPage sensors={sensors} running={running} />}
        {page === "Simulation lab" && <SimulationPage condition={condition} setCondition={setCondition} running={running} start={startSimulation} stop={stopSimulation} label={label} setLabel={setLabel} consent={consent} setConsent={setConsent} experiment={experiment} startExperiment={startExperiment} stopExperiment={stopExperiment} />}
        {page === "Experiment history" && <HistoryPage experiments={experiments} onExport={exportData} onDelete={deleteData} />}
        {page === "Settings" && <SettingsPage dark={dark} setDark={setDark} />}
        {page === "About project" && <AboutPage />}
      </div>
      <footer className="footer"><span><i className="dot green" /> All processing runs locally</span><span>Educational prototype · Experimental estimates only</span></footer>
    </main>
  </div>;
}

function SectionTitle({ eyebrow, title, action }) { return <div className="section-title"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>{action}</div>; }
function Chart({ data, compact = false }) {
  if (!data?.length) return <div className="chart-empty">Waiting for signal samples…</div>;
  return <div className={`chart ${compact ? "compact" : ""}`}><ResponsiveContainer width="100%" height="100%"><LineChart data={data}><CartesianGrid strokeDasharray="3 5" stroke="var(--grid)" vertical={false} /><XAxis dataKey="index" hide /><YAxis domain={["auto", "auto"]} tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={false} tickLine={false} width={34} /><Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }} /><Line type="monotone" dataKey="value" stroke="#52d4a0" strokeWidth={2} dot={false} isAnimationActive={false} name="CSI amplitude" />{!compact && <Line type="monotone" dataKey="filtered" stroke="#8c7cff" strokeWidth={1.5} dot={false} isAnimationActive={false} name="Filtered" />}</LineChart></ResponsiveContainer></div>;
}
function Overview({ data, chartData, running, start, stop, setPage, experiments, health }) {
  return <>
    <div className="welcome-row"><div><h2>Your sensing workspace</h2><p className="muted">Real-time insights from your controlled lab environment.</p></div><div className="button-row"><button className="secondary" onClick={() => setPage("Simulation lab")}>Configure lab</button>{running ? <button className="danger" onClick={stop}>Stop simulation</button> : <button className="primary" onClick={() => start()}>▶ Start simulation</button>}</div></div>
    <div className="notice"><span>ⓘ</span><div><b>Simulation mode</b><p>All readings below are generated synthetic CSI-like samples—not measurements from a physical sensor.</p></div></div>
    <div className="stats-grid">
      <Metric title="Presence estimate" value={data?.presence ?? "—"} tag={data ? `${Math.round(data.presence_confidence * 100)}% confidence` : "Waiting for samples"} color="green" icon="◉" />
      <Metric title="Motion classification" value={data?.motion ?? "—"} tag="Experimental heuristic" color="purple" icon="↗" />
      <Metric title="Signal variation" value={data ? data.variation.toFixed(3) : "—"} tag="Filtered window · amplitude units" color="blue" icon="⌁" />
      <Metric title="Samples processed" value={data ? data.sequence.toLocaleString() : "0"} tag="Synthetic stream" color="orange" icon="▤" />
    </div>
    <div className="grid-two"><div className="panel"><div className="panel-head"><div><h3>Signal activity</h3><p className="muted">Recent synthetic CSI amplitude</p></div><span className="mini-pill">LIVE</span></div><Chart data={chartData} compact /></div>
      <div className="panel"><div className="panel-head"><div><h3>Pipeline status</h3><p className="muted">End-to-end processing health</p></div><span className={health?.status === "ok" ? "status-ok" : "status-error"}>● {health?.status === "ok" ? "Operational" : health ? "Unavailable" : "Checking"}</span></div><div className="pipeline">{[["01","Synthetic source","Generating CSI-like windows"],["02","Signal processing","SciPy low-pass filter"],["03","Feature extraction","Amplitude variation"],["04","Classification","Heuristic baseline"]].map(([n,t,d]) => <div className="pipeline-step" key={n}><span className="step-num">{n}</span><div><b>{t}</b><small>{d}</small></div><i className="dot green" /></div>)}</div></div></div>
    <div className="panel bottom-panel"><div className="panel-head"><div><h3>Recent experiments</h3><p className="muted">Metadata only · no raw participant data is retained</p></div><button className="text-button" onClick={() => setPage("Experiment history")}>View history →</button></div>{experiments.length ? <div className="experiment-list">{experiments.slice(0,3).map(e => <div className="experiment-row" key={e.id}><span className="experiment-icon">◷</span><b>{e.label}</b><span>{e.mode}</span><span>{e.status}</span><small>{new Date(e.started_at).toLocaleString()}</small></div>)}</div> : <div className="empty-row">No experiments yet. Start one from the Simulation Lab.</div>}</div>
  </>;
}
function Metric({ title, value, tag, color, icon }) { return <div className="metric-card"><div className={`metric-icon ${color}`}>{icon}</div><div className="metric-title">{title}</div><div className="metric-value">{value}</div><div className="metric-tag"><i className={`dot ${color}`} />{tag}</div></div>; }
function SignalPage({ data, chartData }) { return <><SectionTitle eyebrow="LIVE STREAM · SYNTHETIC" title="Signal visualization" /><div className="notice"><span>ⓘ</span><div><b>Generated sample stream</b><p>Waveform is synthetic. CSI amplitude visualizations require an explicitly configured compatible sensor for live measurements.</p></div></div><div className="panel"><div className="panel-head"><div><h3>Amplitude window</h3><p className="muted">{data ? `64 samples · sequence ${data.sequence}` : "Waiting for samples"}</p></div><span className="mini-pill">AUTO-REFRESH</span></div><Chart data={chartData} /></div><div className="grid-two"><div className="panel"><h3>Signal diagnostics</h3><div className="detail-list"><Detail label="Signal variation" value={data?.variation?.toFixed(4) ?? "—"} /><Detail label="Processing" value={data?.processing ?? "Waiting"} /><Detail label="Stream source" value="Synthetic simulator" /><Detail label="Sample timestamp" value={data ? new Date(data.timestamp).toLocaleTimeString() : "—"} /></div></div><div className="panel"><h3>Processing notes</h3><p className="muted body-copy">A third-order Butterworth low-pass filter from SciPy is applied to each generated sample window. Variation (standard deviation of the filtered window) feeds the documented baseline estimator. This is a teaching pipeline, not a validated sensing model.</p></div></div></>; }
function PresencePage({ data }) { return <><SectionTitle eyebrow="EXPERIMENTAL ESTIMATE" title="Presence detection" /><div className="notice"><span>⚠</span><div><b>Not validated for real-world use</b><p>Educational heuristic only. No person is identified and no health or biometric traits are inferred.</p></div></div><div className="grid-two presence-grid"><div className="panel center-panel"><div className="presence-orb"><span>◉</span></div><p className="eyebrow">CURRENT ESTIMATE · SYNTHETIC</p><h2>{data?.presence ?? "Waiting for signal"}</h2><p className="muted">Confidence: {data ? `${Math.round(data.presence_confidence * 100)}%` : "—"}</p></div><div className="panel"><h3>Estimate details</h3><div className="detail-list"><Detail label="Source" value="Synthetic CSI-like samples" /><Detail label="Method" value="Signal variation threshold" /><Detail label="Experimental" value="Yes" /><Detail label="Raw samples stored" value="No" /></div><p className="callout">Confidence is a normalized variation score, not a calibrated probability. Validate against consent-based lab observations before interpreting.</p></div></div></>; }
function MotionPage({ data }) { return <><SectionTitle eyebrow="EXPERIMENTAL CLASSIFIER" title="Motion analysis" /><div className="notice"><span>ⓘ</span><div><b>Rule-based baseline, not a trained model</b><p>Activity categories are assigned by signal-variation thresholds. Results are illustrative and require controlled evaluation.</p></div></div><div className="motion-grid">{["stationary", "moving", "walking"].map((item, index) => <div className={`motion-card ${data?.motion === item ? "active" : ""}`} key={item}><span className="motion-symbol">{["Ⅱ","↗","⇢"][index]}</span><h3>{item}</h3><p>{data?.motion === item ? "Current synthetic estimate" : "Activity category"}</p>{data?.motion === item && <span className="current-label">CURRENT</span>}</div>)}</div><div className="panel"><h3>Current classification</h3><div className="detail-list"><Detail label="Classification" value={data?.motion ?? "Waiting for signal"} /><Detail label="Input variation" value={data?.variation?.toFixed(4) ?? "—"} /><Detail label="Classifier" value="Heuristic variation thresholds" /><Detail label="Sensor source" value="Simulation" /></div></div></>; }
function SensorPage({ sensors, running }) { return <><SectionTitle eyebrow="DEVICE STATUS" title="Sensor management" /><div className="notice"><span>⌂</span><div><b>Local network only</b><p>Live adapters are not presumed compatible; enable only after verifying firmware and participant consent.</p></div></div><div className="sensor-list">{sensors.map(sensor => <div className="sensor-card" key={sensor.id}><div className={`sensor-icon ${sensor.connected ? "connected" : ""}`}>▣</div><div className="sensor-info"><h3>{sensor.name}</h3><p>{sensor.id} · {sensor.mode} mode</p><small>{sensor.message || (sensor.connected ? "Sample stream active" : "No incoming data")}</small></div><span className={`sensor-state ${sensor.connected ? "on" : ""}`}><i className={`dot ${sensor.connected ? "green" : "gray"}`} />{sensor.connected ? "Connected" : sensor.mode === "live" ? "Unavailable" : "Stopped"}</span></div>)}</div><div className="panel"><h3>Live integration status</h3><p className="muted body-copy">No serial, UDP, or firmware-specific CSI receiver has been configured. The backend rejects live experiments instead of displaying invented sensor values. Check the board’s official ESP-IDF and firmware documentation before implementing a source adapter.</p></div></>; }
function SimulationPage({ condition, setCondition, running, start, stop, label, setLabel, consent, setConsent, experiment, startExperiment, stopExperiment }) { return <><SectionTitle eyebrow="CONTROLLED LAB ENVIRONMENT" title="Simulation lab" /><div className="notice"><span>⚙</span><div><b>Simulation mode is enabled</b><p>Signal samples and resulting estimates are generated in software. Select a pattern to see its impact on the pipeline.</p></div></div><div className="grid-two"><div className="panel"><h3>Scenario configuration</h3><label className="field-label">Activity pattern</label><div className="condition-grid">{[["empty","Empty room"],["stationary","Stationary"],["moving","Moving"],["walking","Walking"]].map(([value,title]) => <button key={value} className={`condition-option ${condition === value ? "chosen" : ""}`} onClick={() => setCondition(value)}><span>{condition === value ? "●" : "○"}</span>{title}</button>)}</div><div className="button-row top-space"><button className="primary" onClick={() => start(condition)}>▶ Start stream</button><button className="secondary" onClick={stop} disabled={!running}>Stop stream</button></div><div className="divider" /><label className="field-label" htmlFor="experiment-label">Experiment label</label><input id="experiment-label" value={label} onChange={e => setLabel(e.target.value)} maxLength={100} /><div className="button-row top-space">{experiment ? <button className="danger" onClick={stopExperiment}>Stop experiment</button> : <button className="secondary" onClick={() => startExperiment("simulation")}>Start experiment</button>}</div></div><div className="panel"><h3>Live sensing safeguards</h3><p className="muted body-copy">Live sensor intake is currently unavailable. A live experiment cannot be started until a compatible source is implemented and enabled.</p><label className="consent-row"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>I confirm informed participant consent for a future, authorized live lab experiment.</span></label><button className="secondary top-space" onClick={() => startExperiment("live")}>Try live experiment</button><p className="tiny muted">This request will be rejected unless a validated live adapter is configured.</p></div></div></>; }
function HistoryPage({ experiments, onExport, onDelete }) { return <><SectionTitle eyebrow="EXPERIMENT RECORDS" title="Experiment history" action={<div className="button-row"><button className="secondary" onClick={onExport}>↓ Export CSV</button><button className="danger-outline" onClick={onDelete}>Delete data</button></div>} /><div className="notice"><span>♧</span><div><b>Metadata only</b><p>Raw samples and identifying participant data are never stored. CSV export includes experiment labels, timestamps, status, and counts.</p></div></div><div className="panel table-panel">{experiments.length ? <div className="table-scroll"><table><thead><tr><th>Experiment</th><th>Mode</th><th>Started</th><th>Duration</th><th>Samples</th><th>Status</th></tr></thead><tbody>{experiments.map(item => <tr key={item.id}><td><b>{item.label}</b><small>#{item.id}</small></td><td><span className="table-pill">{item.mode}</span></td><td>{new Date(item.started_at).toLocaleString()}</td><td>{item.ended_at ? `${Math.max(0, Math.round((Date.parse(item.ended_at) - Date.parse(item.started_at)) / 1000))} sec` : "In progress"}</td><td>{item.sample_count}</td><td>{item.status}</td></tr>)}</tbody></table></div> : <div className="empty-state"><span>▤</span><h3>No experiment records yet</h3><p>Start a simulation experiment to see metadata here.</p></div>}</div></>; }
function SettingsPage({ dark, setDark }) { return <><SectionTitle eyebrow="PREFERENCES" title="Settings" /><div className="panel settings-panel"><div><h3>Appearance</h3><p className="muted">Choose a comfortable workspace theme.</p></div><button className="secondary" onClick={() => setDark(!dark)}>{dark ? "Switch to light" : "Switch to dark"} theme</button></div><div className="panel"><h3>Privacy & security</h3><div className="detail-list"><Detail label="Network mode" value="Local-only by default" /><Detail label="Raw sensor data persistence" value="Disabled" /><Detail label="Authentication" value="Admin password · signed 8-hour session" /><Detail label="Database contents" value="Experiment metadata only" /></div></div></>; }
function AboutPage() { return <><SectionTitle eyebrow="PROJECT INFORMATION" title="About RuView Lab" /><div className="panel about-hero"><div className="brand-mark shadow-sm">R</div><p className="eyebrow">EDUCATIONAL PROTOTYPE · VERSION 0.1.0</p><h2>WiFi sensing, made transparent.</h2><p className="muted body-copy">A local-first learning environment to explore how controlled changes in WiFi Channel State Information may be analyzed. This application demonstrates a synthetic pipeline; it is not a validated occupancy or activity-monitoring product.</p></div><div className="grid-two"><div className="panel"><h3>Architecture</h3><div className="architecture"><span>React UI</span><b>↔</b><span>FastAPI + WebSocket</span><b>→</b><span>NumPy / SciPy pipeline</span><b>→</b><span>SQLite metadata</span></div></div><div className="panel"><h3>Current limitations</h3><ul className="feature-list"><li>Live hardware adapter not implemented</li><li>Motion output uses simple thresholds</li><li>No performance claims or validated model</li><li>Protect the local network and admin password</li></ul></div></div><div className="panel"><h3>Responsible-use principles</h3><p className="muted body-copy">Use only in an authorized controlled lab with informed participant consent. Do not monitor adjacent rooms, identify people, infer health status, or use this as a safety or security system.</p></div></>; }
function Detail({ label, value }) { return <div className="detail-row"><span>{label}</span><b>{value}</b></div>; }

export default App;
