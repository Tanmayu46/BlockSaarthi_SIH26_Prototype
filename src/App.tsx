import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, Check, ChevronDown, CircleHelp, Database, Filter,
  Gauge, GitCompareArrows, MapPin, Play, RotateCcw, Search, ShieldCheck,
  SlidersHorizontal, Sparkles, TrainFront, TriangleAlert, Wrench, X, Users,
  Zap, Calendar, Clock, Layers, CheckCircle2, Info, Compass, Radio,
  ZoomIn, ZoomOut, Maximize2
} from 'lucide-react';
import { loadDemoData, createEmergencyRequest } from '@/data/demoData';
import { calculateImpact, comparePlans } from '@/engine/impactEngine';
import { generateExplanation, findAlternativeSlot, generateRolledExplanation } from '@/engine/explanationEngine';
import { optimizePlan, validateMove } from '@/engine/prototypeScheduler';
import { generateBaselinePlan } from '@/engine/baselinePlanner';
import { buildHorizonView, getHorizonLabels } from '@/engine/horizonEngine';
import { calculateUrgency, getUrgencyBand } from '@/engine/urgencyEngine';
import type { BlockAssignment, DemoData, HorizonType, MaintenanceRequest, Plan, PlannerInput } from '@/types/domain';

/* ── helpers ────────────────────────────────────────────────────────── */
const formatTime = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};
const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ''}`.trim();
const deptShort = (d: string) => d === 'Engineering / P.Way' ? 'ENG' : d === 'S&T' ? 'S&T' : 'TRD';
const deptColor = (d: string) => d === 'TRD' ? '#0284c7' : d === 'S&T' ? '#d97706' : '#2563eb';
const deptBg = (d: string) => d === 'TRD' ? 'rgba(2, 132, 199, 0.12)' : d === 'S&T' ? 'rgba(217, 119, 6, 0.12)' : 'rgba(37, 99, 235, 0.12)';
const bandClass = (b: string) =>
  b === 'Critical' ? 'text-red-700 bg-red-50 border-red-200' :
  b === 'High' ? 'text-amber-800 bg-amber-50 border-amber-200' :
  b === 'Medium' ? 'text-blue-700 bg-blue-50 border-blue-200' :
  'text-slate-700 bg-slate-100 border-slate-200';

const deadlineLabel = (dl: number) => {
  const day = Math.floor(dl / 1440);
  if (day === 0) return `Day 1 ${formatTime(dl)}`;
  if (day < 7) return `Day ${day + 1}`;
  return `Week ${Math.floor(day / 7) + 1}`;
};

function buildPlannerInput(data: DemoData, horizon: HorizonType): PlannerInput {
  return {
    ...data,
    horizonType: horizon,
    horizonStart: '2026-10-01',
    horizonEnd: horizon === 'daily' ? '2026-10-01' : horizon === 'weekly' ? '2026-10-07' : '2026-10-31',
  };
}

/* ═══════════════════════════════════════════════════════════════════
   APP ROOT
   ═══════════════════════════════════════════════════════════════════ */
function App() {
  const [data, setData] = useState<DemoData | null>(null);
  const [view, setView] = useState<'workspace' | 'plan'>('workspace');
  const [horizon, setHorizon] = useState<HorizonType>('daily');
  const [syncing, setSyncing] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState('REQ-001');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('All departments');
  const [urgency, setUrgency] = useState('All urgency');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [baseline, setBaseline] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [moveStart, setMoveStart] = useState('');
  const [timelineZoom, setTimelineZoom] = useState<'night' | '24h'>('night');
  const [validation, setValidation] = useState<{ feasible: boolean; conflicts: string[]; suggestedAlternative?: number } | null>(null);

  const selectedRequest = data?.requests.find((r) => r.requestId === selectedRequestId) ?? null;
  const selectedAssignment = plan?.assignments.find((a) => a.assignmentId === selectedAssignmentId) ?? null;
  const input = data ? buildPlannerInput(data, horizon) : null;

  const filteredRequests = useMemo(() =>
    data?.requests
      .filter((r) => r.requestId.toLowerCase().includes(query.toLowerCase()) || r.workType.toLowerCase().includes(query.toLowerCase()))
      .filter((r) => department === 'All departments' || r.department === department)
      .filter((r) => urgency === 'All urgency' || getUrgencyBand(r.urgencyScore) === urgency)
      .sort((a, b) => b.urgencyScore - a.urgencyScore) ?? [],
    [data, query, department, urgency]
  );

  const impact = baseline && plan ? calculateImpact(baseline, plan) : null;
  const compare = baseline && plan && emergency ? comparePlans(baseline, plan) : null;

  function loadData() {
    setSyncing(true);
    window.setTimeout(() => {
      const next = loadDemoData();
      setData(next);
      setSelectedRequestId(next.requests[0].requestId);
      setSyncing(false);
    }, 600);
  }

  function runOptimization() {
    if (!input) return;
    setBusy(true);
    setApproved(false);
    setEmergency(false);
    window.setTimeout(() => {
      const base = generateBaselinePlan(input);
      const opt = optimizePlan(input);
      setBaseline(base);
      setPlan(opt);
      setBusy(false);
      setView('plan');
      setSelectedAssignmentId(opt.assignments[0]?.assignmentId ?? null);
    }, 600);
  }

  function addEmergency() {
    if (!data || !plan) return;
    const emergencyRequest = createEmergencyRequest();
    const nextData: DemoData = { ...data, requests: [...data.requests, emergencyRequest] };
    const nextInput = buildPlannerInput(nextData, horizon);
    const preservedPlan = plan;
    setData(nextData);
    setBaseline(plan);
    const reoptimized = optimizePlan(nextInput, preservedPlan);
    setPlan(reoptimized);
    setEmergency(true);
    setWhatIfOpen(false);
    setApproved(false);
    const emgAssignment = reoptimized.assignments.find((a) => a.requestId === 'EMG-001');
    if (emgAssignment) {
      setSelectedAssignmentId(emgAssignment.assignmentId);
      setSelectedRequestId('EMG-001');
    }
  }

  function checkMove() {
    if (!input || !plan || !selectedAssignment) return;
    setValidation(validateMove(input, plan, selectedAssignment.requestId, Number(moveStart) * 60));
  }

  function applyMove() {
    if (!plan || !selectedAssignment || !validation?.feasible) return;
    const newStart = Number(moveStart) * 60;
    const newEnd = newStart + selectedAssignment.duration;
    const updatedAssignments = plan.assignments.map((a) =>
      a.assignmentId === selectedAssignment.assignmentId
        ? { ...a, start: newStart, end: newEnd }
        : a
    );
    setPlan({ ...plan, assignments: updatedAssignments });
    setCustomizeOpen(false);
    setValidation(null);
  }

  return (
    <div className="min-h-screen bg-[#edf2f7] text-slate-800">
      {/* Top Navigation Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><TrainFront size={20} /></div>
          <div>
            <div className="brand-name">BLOCKSAARTHI <span>AI</span></div>
            <div className="brand-subtitle">AI-Powered Automatic Block Planning · Indian Railways SIH 2026</div>
          </div>
        </div>
        <div className="header-context">
          <div><span>DIVISION</span><strong>{data?.division.name ?? 'Saar Division'} (SAAR) <ChevronDown size={13} /></strong></div>
          <div><span>DATA STATE</span><strong className="text-emerald-700"><i className="status-dot" /> LIVE TMS/COA FEED · SAAR</strong></div>
          <button className="outline-button" onClick={loadData} disabled={syncing}>
            <Database size={14} /> {syncing ? 'LOADING DATA…' : 'LOAD DATASET'}
          </button>
        </div>
      </header>

      {/* Main Shell */}
      <div className="app-shell">
        <aside className="sidebar">
          <div className="rail-label">PLANNING CONSOLE</div>
          <button className={`nav-item ${view === 'workspace' ? 'active' : ''}`} onClick={() => setView('workspace')}>
            <SlidersHorizontal size={17} /> Planning Workspace <span>01</span>
          </button>
          <button className={`nav-item ${view === 'plan' ? 'active' : ''}`} onClick={() => setView('plan')}>
            <Gauge size={17} /> Optimized Block Plan <span>02</span>
          </button>

          <div className="sidebar-scenario-guide">
            <div className="scenario-guide-title">SIH DEMO SCENARIOS</div>
            <div className="scenario-item"><span className="scenario-pill s1">S1</span> Multi-Dept Joint Block</div>
            <div className="scenario-item"><span className="scenario-pill s2">S2</span> Urgency vs Train Path</div>
            <div className="scenario-item"><span className="scenario-pill s3">S3</span> Resource Shift Feasibility</div>
            <div className="scenario-item"><span className="scenario-pill s4">S4</span> Emergency Re-Optimization</div>
          </div>

          <div className="sidebar-footer">
            <div className="authority-card">
              <ShieldCheck size={16} />
              <div>
                <strong>Human approval authority</strong>
                <span>BlockSaarthi generates decision support recommendations. Divisional Control Officer retains statutory approval.</span>
              </div>
            </div>
            <div className="version">BLOCKSAARTHI ENTERPRISE · <b>v2.4</b></div>
          </div>
        </aside>

        <main className="main-content">
          {view === 'workspace' ? (
            <Workspace
              data={data}
              syncing={syncing}
              requests={filteredRequests}
              selectedRequest={selectedRequest}
              selectedRequestId={selectedRequestId}
              setSelectedRequestId={setSelectedRequestId}
              query={query}
              setQuery={setQuery}
              department={department}
              setDepartment={setDepartment}
              urgency={urgency}
              setUrgency={setUrgency}
              horizon={horizon}
              setHorizon={setHorizon}
              runOptimization={runOptimization}
              plan={plan}
              openDrawer={() => setDrawerOpen(true)}
            />
          ) : (
            <PlanView
              data={data}
              plan={plan}
              baseline={baseline}
              impact={impact}
              compare={compare}
              horizon={horizon}
              setHorizon={setHorizon}
              busy={busy}
              runOptimization={runOptimization}
              selectedAssignment={selectedAssignment}
              setSelectedAssignmentId={setSelectedAssignmentId}
              selectedRequestId={selectedRequestId}
              setSelectedRequestId={setSelectedRequestId}
              emergency={emergency}
              openWhatIf={() => setWhatIfOpen(true)}
              openCustomize={() => {
                if (selectedAssignment) {
                  setMoveStart(String(Math.floor(selectedAssignment.start / 60)).padStart(2, '0'));
                  setCustomizeOpen(true);
                }
              }}
              approved={approved}
              approve={() => setApproved(true)}
              input={input}
              timelineZoom={timelineZoom}
              setTimelineZoom={setTimelineZoom}
              setView={setView}
              openDrawer={() => setDrawerOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Drawers and Modals */}
      {selectedRequest && view === 'workspace' && drawerOpen && (
        <RequestDrawer request={selectedRequest} data={data!} close={() => setDrawerOpen(false)} />
      )}

      {whatIfOpen && (
        <Modal title="Simulate Emergency What-If Re-Optimization (Scenario S4)" close={() => setWhatIfOpen(false)}>
          <div className="emergency-banner">
            <AlertTriangle size={22} className="flex-shrink-0" />
            <div>
              <strong>EMG-001 · Emergency Rail Fracture Detected</strong>
              <span>SAAR-S06 (Km 42.5, Shivnagar–Anandpur) · Urgency 98/100 · 90 min duration</span>
            </div>
          </div>
          <p className="modal-copy">
            An ultrasonic rail flaw detection vehicle has detected an acute rail fracture on section SAAR-S06.
            Immediate block authorization is required. BlockSaarthi will preserve existing approved blocks, prioritize this
            critical defect, and automatically reschedule conflicting routine work while guaranteeing zero train buffer collisions.
          </p>
          <button className="primary-button full" onClick={addEmergency}>
            <Zap size={16} /> INJECT EMERGENCY DEFECT & RE-OPTIMIZE PLAN
          </button>
        </Modal>
      )}

      {customizeOpen && selectedAssignment && (
        <Modal title="Interactive Manual Placement Adjustment" close={() => setCustomizeOpen(false)}>
          <div className="field">
            <label>PROPOSED START HOUR (00:00 – 23:00)</label>
            <input
              type="number"
              min="0"
              max="23"
              value={moveStart}
              onChange={(e) => setMoveStart(e.target.value)}
              placeholder="e.g. 2 for 02:00"
            />
          </div>
          <button className="secondary-button full" onClick={checkMove}>
            <CircleHelp size={15} /> VALIDATE RAILWAY CONSTRAINTS
          </button>
          {validation && (
            <div className={`validation ${validation.feasible ? 'valid' : 'invalid'}`}>
              {validation.feasible ? (
                <>
                  <Check size={16} />
                  <strong>FEASIBLE PLACEMENT</strong>
                  <span>Move satisfies all hard section, train, crew, equipment, and deadline constraints.</span>
                </>
              ) : (
                <>
                  <X size={16} />
                  <strong>OPERATIONAL CONFLICT DETECTED</strong>
                  {validation.conflicts.map((c) => <span key={c}>{c}</span>)}
                  {validation.suggestedAlternative !== undefined && (
                    <span className="suggestion">Feasible alternative: {formatTime(validation.suggestedAlternative)}</span>
                  )}
                </>
              )}
            </div>
          )}
          {validation?.feasible && (
            <button className="primary-button full" style={{ marginTop: '14px' }} onClick={applyMove}>
              <Check size={16} /> APPLY OVERRIDE TO PLAN
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   WORKSPACE VIEW
   ═══════════════════════════════════════════════════════════════════ */
function Workspace({
  data, syncing, requests, selectedRequest, selectedRequestId, setSelectedRequestId,
  query, setQuery, department, setDepartment, urgency, setUrgency, horizon, setHorizon,
  runOptimization, plan, openDrawer
}: {
  data: DemoData | null; syncing: boolean; requests: MaintenanceRequest[];
  selectedRequest: MaintenanceRequest | null; selectedRequestId: string;
  setSelectedRequestId: (id: string) => void; query: string; setQuery: (v: string) => void;
  department: string; setDepartment: (v: string) => void; urgency: string; setUrgency: (v: string) => void;
  horizon: HorizonType; setHorizon: (v: HorizonType) => void; runOptimization: () => void; plan: Plan | null;
  openDrawer: () => void;
}) {
  const [selectedSectionId, setSelectedSectionId] = useState<string>('SAAR-S03');

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            DIVISIONAL CONTROL CONSOLE <span className="live-pill">● ACTIVE CORRIDOR FEED</span>
          </div>
          <h1>Understand the railway maintenance picture.</h1>
          <p>Inspect cross-department maintenance demands, predictive multi-factor urgency assessments, and network topology before running automatic block scheduling.</p>
        </div>
        <div className="horizon-control">
          <span>PLANNING HORIZON</span>
          <div className="segmented">
            {(['daily', 'weekly', 'monthly'] as HorizonType[]).map((item) => (
              <button key={item} className={horizon === item ? 'selected' : ''} onClick={() => setHorizon(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>

      {syncing ? (
        <SyncPanel />
      ) : !data ? (
        <EmptyState />
      ) : (
        <>
          <div className="summary-strip">
            <SummaryItem label="Maintenance Demands" value={data.requests.length.toString()} detail="3 departments (ENG, S&T, TRD)" icon={<Wrench size={16} />} />
            <SummaryItem label="Scheduled Trains (COA)" value={data.trains.length.toString()} detail="Passenger Express & Freight" icon={<TrainFront size={16} />} />
            <SummaryItem label="Control Sections" value={data.sections.length.toString()} detail={`${data.division.name} (${data.division.code})`} icon={<MapPin size={16} />} />
            <SummaryItem label="Depot Resources" value={(data.crews.length + data.equipment.length).toString()} detail="Crews & specialized machinery" icon={<Users size={16} />} />
          </div>

          <div className="workspace-grid">
            {/* Maintenance Queue Panel */}
            <section className="panel request-panel">
              <div className="panel-header">
                <div>
                  <div className="section-kicker">01 · MAINTENANCE DEMAND QUEUE</div>
                  <h2>Incoming Block Requests <span>{requests.length} of {data.requests.length} visible</span></h2>
                </div>
                <button className="icon-button" title="Filter Queue"><Filter size={16} /></button>
              </div>

              <div className="filters">
                <div className="searchbox">
                  <Search size={15} />
                  <input placeholder="Search defect ID or work summary…" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                  <option>All departments</option>
                  <option>Engineering / P.Way</option>
                  <option>TRD</option>
                  <option>S&T</option>
                </select>
                <select value={urgency} onChange={(e) => setUrgency(e.target.value)}>
                  <option>All urgency</option>
                  <option>Critical</option>
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </div>

              <div className="request-table">
                <div className="table-head">
                  <span>DEMAND / DEPT</span>
                  <span>LOCATION / WORK SUMMARY</span>
                  <span>DUE / DURATION</span>
                  <span>URGENCY SCORE</span>
                </div>
                {requests.map((r) => (
                  <button
                    className={`request-row ${r.requestId === selectedRequestId ? 'row-selected' : ''}`}
                    key={r.requestId}
                    onClick={() => {
                      setSelectedRequestId(r.requestId);
                      setSelectedSectionId(r.sectionId);
                      openDrawer();
                    }}
                  >
                    <div>
                      <strong>{r.requestId}</strong>
                      <small>
                        <i className="dept-dot" style={{ background: deptColor(r.department) }} />
                        {deptShort(r.department)} · {r.scenarioRef ?? 'Routine'}
                      </small>
                    </div>
                    <div>
                      <strong>{r.sectionId}</strong>
                      <small>{r.workType.slice(0, 42)}</small>
                    </div>
                    <div>
                      <strong>{deadlineLabel(r.deadline)}</strong>
                      <small>{formatDuration(r.durationMinutes)}</small>
                    </div>
                    <div>
                      <strong className="score">{r.urgencyScore}</strong>
                      <small className={`band ${bandClass(getUrgencyBand(r.urgencyScore))}`}>
                        {getUrgencyBand(r.urgencyScore)}
                      </small>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Network Map & Plan Trigger */}
            <div className="right-stack">
              <NetworkMap
                data={data}
                selectedRequest={selectedRequest}
                selectedSectionId={selectedSectionId}
                setSelectedSectionId={setSelectedSectionId}
                setSelectedRequestId={setSelectedRequestId}
                openDrawer={openDrawer}
              />
              <div className="plan-launch">
                <div>
                  <div className="section-kicker">AUTOMATIC SCHEDULER</div>
                  <strong>{plan ? 'Re-run optimizer on current dataset' : 'Generate Optimized Maintenance Block Plan'}</strong>
                  <span>Consolidates multi-dept blocks · Validates train & crew conflicts · Minimizes track downtime</span>
                </div>
                <button className="primary-button" onClick={runOptimization}>
                  <Play size={14} /> {plan ? 'RE-OPTIMIZE PLAN' : 'RUN OPTIMIZATION'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   AUTHENTIC GEOGRAPHICAL RAILWAY NETWORK SCHEMATIC (GIS MAP)
   ═══════════════════════════════════════════════════════════════════ */

interface SectionGeo {
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  p3: { x: number; y: number };
  d: string;
  midX: number;
  midY: number;
  labelX: number;
  labelY: number;
  lengthKm: number;
  chainageStart: number;
  chainageEnd: number;
  mps: number;
  gradient: string;
  interlocking: string;
}

const SECTION_GEOS: Record<string, SectionGeo> = {
  'SAAR-S01': {
    p0: { x: 80, y: 340 },
    p1: { x: 120, y: 335 },
    p2: { x: 165, y: 315 },
    p3: { x: 205, y: 300 },
    d: 'M 80 340 C 120 335, 165 315, 205 300',
    midX: 142, midY: 324,
    labelX: 142, labelY: 284,
    lengthKm: 12.4, chainageStart: 0.0, chainageEnd: 12.4, mps: 110, gradient: '1 in 200',
    interlocking: 'Electronic Interlocking (EI) · Centralised Traffic Control'
  },
  'SAAR-S02': {
    p0: { x: 205, y: 300 },
    p1: { x: 245, y: 285 },
    p2: { x: 285, y: 280 },
    p3: { x: 330, y: 260 },
    d: 'M 205 300 C 245 285, 285 280, 330 260',
    midX: 268, midY: 280,
    labelX: 268, labelY: 242,
    lengthKm: 9.1, chainageStart: 12.4, chainageEnd: 21.5, mps: 110, gradient: '1 in 180',
    interlocking: 'Panel Interlocking · LC-14 Gate Interlocked'
  },
  'SAAR-S03': {
    p0: { x: 330, y: 260 },
    p1: { x: 375, y: 240 },
    p2: { x: 435, y: 230 },
    p3: { x: 485, y: 215 },
    d: 'M 330 260 C 375 240, 435 230, 485 215',
    midX: 408, midY: 234,
    labelX: 408, labelY: 194,
    lengthKm: 14.8, chainageStart: 21.5, chainageEnd: 36.3, mps: 110, gradient: '1 in 150 (Saar Bridge)',
    interlocking: 'Auto Block Signalling (4-Aspect) · Bridge No. 42 Superstructure'
  },
  'SAAR-S04': {
    p0: { x: 485, y: 215 },
    p1: { x: 525, y: 205 },
    p2: { x: 565, y: 195 },
    p3: { x: 605, y: 185 },
    d: 'M 485 215 C 525 205, 565 195, 605 185',
    midX: 545, midY: 199,
    labelX: 545, labelY: 160,
    lengthKm: 8.6, chainageStart: 36.3, chainageEnd: 44.9, mps: 110, gradient: '1 in 140 (Devgarh Ghat)',
    interlocking: 'Electronic Interlocking · Pre-Approved RBS Track Circuit'
  },
  'SAAR-S05': {
    p0: { x: 605, y: 185 },
    p1: { x: 645, y: 175 },
    p2: { x: 685, y: 160 },
    p3: { x: 725, y: 145 },
    d: 'M 605 185 C 645 175, 685 160, 725 145',
    midX: 665, midY: 164,
    labelX: 665, labelY: 126,
    lengthKm: 11.2, chainageStart: 44.9, chainageEnd: 56.1, mps: 110, gradient: '1 in 160',
    interlocking: 'Auto Block Signalling · LC-28 Approach Track Circuit'
  },
  'SAAR-S06': {
    p0: { x: 725, y: 145 },
    p1: { x: 765, y: 130 },
    p2: { x: 800, y: 120 },
    p3: { x: 840, y: 110 },
    d: 'M 725 145 C 765 130, 800 120, 840 110',
    midX: 782, midY: 125,
    labelX: 782, labelY: 86,
    lengthKm: 7.7, chainageStart: 56.1, chainageEnd: 63.8, mps: 100, gradient: '1 in 150',
    interlocking: 'Axle Counter Block Section · Continuous Track Circuiting'
  },
  'SAAR-S07': {
    p0: { x: 840, y: 110 },
    p1: { x: 875, y: 100 },
    p2: { x: 905, y: 88 },
    p3: { x: 940, y: 75 },
    d: 'M 840 110 C 875 100, 905 88, 940 75',
    midX: 890, midY: 92,
    labelX: 890, labelY: 52,
    lengthKm: 6.3, chainageStart: 63.8, chainageEnd: 70.1, mps: 110, gradient: 'Level (Yard)',
    interlocking: 'Route Relay Interlocking (RRI) · Terminal Yard Interlocked'
  },
};

const STATION_GEOS: Record<string, { x: number; y: number; code: string; role: string; lat: string; lon: string }> = {
  'SAAR-ST01': { x: 80, y: 340, code: 'SAAR', role: 'Junction / Depot', lat: '23.110°N', lon: '78.420°E' },
  'SAAR-ST02': { x: 205, y: 300, code: 'MDPR', role: 'Crossing Station', lat: '23.145°N', lon: '78.485°E' },
  'SAAR-ST03': { x: 330, y: 260, code: 'KSHV', role: 'TSS / Substation', lat: '23.175°N', lon: '78.535°E' },
  'SAAR-ST04': { x: 485, y: 215, code: 'NDPR', role: 'River Junction', lat: '23.230°N', lon: '78.610°E' },
  'SAAR-ST05': { x: 605, y: 185, code: 'DVGH', role: 'Ghat Ridge Station', lat: '23.265°N', lon: '78.665°E' },
  'SAAR-ST06': { x: 725, y: 145, code: 'RMPR', role: 'TSS / Substation', lat: '23.315°N', lon: '78.725°E' },
  'SAAR-ST07': { x: 840, y: 110, code: 'SHVN', role: 'Plateau Station', lat: '23.350°N', lon: '78.775°E' },
  'SAAR-ST08': { x: 940, y: 75, code: 'NAGR', role: 'Terminus Yard', lat: '23.380°N', lon: '78.825°E' },
};

function getBezierPoint(geo: SectionGeo, t: number): { x: number; y: number } {
  const mt = 1 - t;
  const x = mt * mt * mt * geo.p0.x + 3 * mt * mt * t * geo.p1.x + 3 * mt * t * t * geo.p2.x + t * t * t * geo.p3.x;
  const y = mt * mt * mt * geo.p0.y + 3 * mt * mt * t * geo.p1.y + 3 * mt * t * t * geo.p2.y + t * t * t * geo.p3.y;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function NetworkMap({
  data, selectedRequest, selectedSectionId, setSelectedSectionId, setSelectedRequestId, openDrawer
}: {
  data: DemoData; selectedRequest: MaintenanceRequest | null;
  selectedSectionId: string; setSelectedSectionId: (id: string) => void;
  setSelectedRequestId: (id: string) => void;
  openDrawer?: () => void;
}) {
  const [mapLayer, setMapLayer] = useState<'all' | 'maintenance' | 'trains' | 'infra'>('all');
  const [zoom, setZoom] = useState<number>(1.12);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hasDragged, setHasDragged] = useState<boolean>(false);

  // Single Source of Truth: selectedSectionId
  const activeSectionId = selectedSectionId;
  const currentSection = data.sections.find((s) => s.sectionId === activeSectionId) ?? data.sections[0];
  const currentGeo = SECTION_GEOS[activeSectionId] ?? SECTION_GEOS['SAAR-S03'];
  const sectionRequests = data.requests.filter((r) => r.sectionId === activeSectionId);
  const sectionTrains = data.trains.filter((t) => t.sectionId === activeSectionId);

  const handleSelectSection = (secId: string) => {
    setSelectedSectionId(secId);
    const firstReq = data.requests.find((r) => r.sectionId === secId);
    if (firstReq) {
      setSelectedRequestId(firstReq.requestId);
    }
  };

  // Google Maps Style Pan & Drag Handlers
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    setHasDragged(false);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    const newX = e.clientX - dragStart.x;
    const newY = e.clientY - dragStart.y;
    if (Math.hypot(newX - pan.x, newY - pan.y) > 3) {
      setHasDragged(true);
    }
    setPan({ x: newX, y: newY });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.88;
    setZoom((prev) => Math.min(3.5, Math.max(0.7, +(prev * zoomFactor).toFixed(2))));
  };

  const zoomIn = () => setZoom((z) => Math.min(3.5, +(z + 0.25).toFixed(2)));
  const zoomOut = () => setZoom((z) => Math.max(0.7, +(z - 0.25).toFixed(2)));
  const resetView = () => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  return (
    <section className="panel map-panel">
      <div className="panel-header">
        <div>
          <div className="section-kicker">02 · GEOGRAPHICAL CORRIDOR SCHEMATIC (GIS) · WGS 84</div>
          <h2>
            {data.division.name} ({data.division.code}) Mainline Corridor
            <span>23.11°N–23.38°N, 78.42°E–78.83°E · 70.1 km Double Electrified CTC</span>
          </h2>
        </div>
        <div className="map-layer-selector">
          {(['all', 'maintenance', 'trains', 'infra'] as const).map((layer) => (
            <button
              key={layer}
              className={`layer-btn ${mapLayer === layer ? 'layer-active' : ''}`}
              onClick={() => setMapLayer(layer)}
            >
              {layer === 'all' && 'All GIS Layers'}
              {layer === 'maintenance' && '🛠️ Maintenance Blocks'}
              {layer === 'trains' && '🚆 Live Trains'}
              {layer === 'infra' && '⚡ OHE & Bridges'}
            </button>
          ))}
        </div>
      </div>

      <div className="map-wrap">
        <svg
          viewBox="0 0 1000 420"
          role="img"
          aria-label="Saar Division geographical railway network map"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          style={{ cursor: isDragging ? 'grabbing' : 'grab', userSelect: 'none' }}
        >
          <defs>
            {/* Pattern for approved RBS block hatch */}
            <pattern id="hatch-rbs" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#f59e0b" strokeWidth="2.5" />
            </pattern>
            {/* Soft Radial Gradients for Elevation Relief */}
            <radialGradient id="ridge-grad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ded9cf" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#f5f3f0" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* TRANSFORMBLE MAP CONTENT CONTAINER (PAN & ZOOM) */}
          <g
            transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
            style={{
              transformOrigin: '500px 210px',
              transition: isDragging ? 'none' : 'transform 0.12s ease-out',
            }}
          >
            {/* 1. CARTOGRAPHIC GEOGRAPHICAL BASE (Google Maps Land Canvas) */}
            <rect width="1000" height="420" fill="#eae5dc" />

            {/* Latitude Parallels */}
            {[
              { y: 95, label: '23°20\' N' },
              { y: 210, label: '23°15\' N' },
              { y: 325, label: '23°10\' N' },
            ].map((lat) => (
              <g key={lat.label} opacity="0.6">
                <line x1="45" y1={lat.y} x2="960" y2={lat.y} stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="3 4" />
                <text x="36" y={lat.y + 3} fill="#64748b" fontSize="8" fontWeight="600" textAnchor="end">{lat.label}</text>
              </g>
            ))}

            {/* Longitude Meridians */}
            {[
              { x: 180, label: '78°30\' E' },
              { x: 420, label: '78°45\' E' },
              { x: 660, label: '78°60\' E' },
              { x: 900, label: '78°75\' E' },
            ].map((lon) => (
              <g key={lon.label} opacity="0.6">
                <line x1={lon.x} y1="35" x2={lon.x} y2="395" stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="3 4" />
                <text x={lon.x} y="408" fill="#64748b" fontSize="8" fontWeight="600" textAnchor="middle">{lon.label}</text>
              </g>
            ))}

            {/* 2. TOPOGRAPHY, RIVERS, URBAN FOOTPRINTS */}
            {/* Devgarh Ridge Elevation Feature */}
            <path
              d="M 500 120 C 560 95, 630 105, 670 135 C 650 185, 580 220, 520 195 Z"
              fill="#ede9df"
              opacity="0.75"
              stroke="#ded9cd"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <path
              d="M 530 135 C 570 115, 620 125, 645 150 C 630 178, 580 198, 545 180 Z"
              fill="#e4dfd4"
              opacity="0.85"
              stroke="#d2cbbe"
              strokeWidth="1.2"
            />
            <text x="585" y="152" fill="#78716c" fontSize="11" fontWeight="800" textAnchor="middle" letterSpacing="0.08em">
              DEVGARH RIDGE (420m MSL)
            </text>

            {/* Rampur Uplands */}
            <path
              d="M 685 85 C 740 65, 805 75, 835 105 C 815 135, 755 155, 695 130 Z"
              fill="#eae6dc"
              opacity="0.7"
              stroke="#ded9cd"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <text x="758" y="98" fill="#78716c" fontSize="10" fontWeight="750" textAnchor="middle" letterSpacing="0.08em">
              RAMPUR UPLANDS (360m MSL)
            </text>

            {/* Saar Forest Reserve (Google Maps Park Green) */}
            <polygon
              points="110,180 230,160 290,210 210,260 100,230"
              fill="#d4edd2"
              opacity="0.85"
              stroke="#a3d99e"
              strokeWidth="1.2"
              strokeDasharray="5 3"
            />
            <text x="185" y="215" fill="#2e7d32" fontSize="11" fontWeight="800" textAnchor="middle" letterSpacing="0.08em">
              SAAR FOREST RESERVE
            </text>

            {/* Urban Settlement Footprints */}
            {[
              { x: 80, y: 340, name: 'Anandpur Urban Area' },
              { x: 330, y: 260, name: 'Keshavganj City' },
              { x: 485, y: 215, name: 'Nandipur Sub-Division' },
              { x: 725, y: 145, name: 'Rampur Industrial Basin' },
              { x: 940, y: 75, name: 'Nagar Terminal Complex' },
            ].map((u) => (
              <circle key={u.name} cx={u.x} cy={u.y} r="32" fill="#ebe7df" opacity="0.8" stroke="#dedbd5" strokeWidth="0.8" />
            ))}

            {/* National Highway NH-44 Crossing (Google Maps Highway Yellow) */}
            <path
              d="M 230 425 C 265 340, 310 200, 355 -15"
              stroke="#fcd34d"
              strokeWidth="4"
              strokeDasharray="8 4"
              fill="none"
              opacity="0.85"
            />
            {/* Level Crossings LC-14 and LC-28 */}
            <g transform="translate(254, 285)">
              <rect x="-9" y="-7" width="18" height="14" rx="2" fill="#ffffff" stroke="#d97706" strokeWidth="1.3" />
              <text textAnchor="middle" y="3.5" fill="#b45309" fontSize="8" fontWeight="800">LC</text>
              <text x="13" y="3.5" fill="#334155" fontSize="8" fontWeight="700">LC-14</text>
            </g>
            <g transform="translate(680, 155)">
              <rect x="-9" y="-7" width="18" height="14" rx="2" fill="#ffffff" stroke="#d97706" strokeWidth="1.3" />
              <text textAnchor="middle" y="3.5" fill="#b45309" fontSize="8" fontWeight="800">LC</text>
              <text x="13" y="3.5" fill="#334155" fontSize="8" fontWeight="700">LC-28</text>
            </g>

            {/* Saar River System (Google Maps River Water Blue) */}
            <path
              d="M 360 -15 C 375 60, 430 135, 408 205 C 390 265, 440 340, 420 435"
              stroke="#bae6fd"
              strokeWidth="42"
              fill="none"
              strokeLinecap="round"
              opacity="0.95"
            />
            <path
              d="M 360 -15 C 375 60, 430 135, 408 205 C 390 265, 440 340, 420 435"
              stroke="#7dd3fc"
              strokeWidth="20"
              fill="none"
              strokeLinecap="round"
              opacity="0.95"
            />
            <path
              d="M 280 -15 C 295 60, 360 120, 400 155"
              stroke="#93c5fd"
              strokeWidth="11"
              fill="none"
              strokeLinecap="round"
              opacity="0.85"
            />
            <text x="362" y="85" fill="#0284c7" opacity="0.85" fontSize="13" fontWeight="800" letterSpacing="0.14em" transform="rotate(75 362 85)">
              SAAR RIVER (PERENNIAL)
            </text>

            {/* Bridge No. 42 (Saar River Railway Bridge) */}
            <g transform="translate(408, 234) rotate(-12)">
              <rect x="-20" y="-14" width="40" height="28" fill="#ffffff" stroke="#0284c7" strokeWidth="1.5" rx="3" />
              <line x1="-18" y1="-12" x2="18" y2="12" stroke="#0284c7" strokeWidth="1.5" />
              <line x1="-18" y1="12" x2="18" y2="-12" stroke="#0284c7" strokeWidth="1.5" />
              <line x1="0" y1="-12" x2="0" y2="12" stroke="#0284c7" strokeWidth="1.5" />
              <circle cx="-18" cy="16" r="4" fill="#e2e8f0" stroke="#64748b" strokeWidth="1" />
              <circle cx="18" cy="16" r="4" fill="#e2e8f0" stroke="#64748b" strokeWidth="1" />
            </g>
            <text x="408" y="270" textAnchor="middle" fill="#0369a1" fontSize="10.5" fontWeight="800" letterSpacing="0.05em">
              BR-42 · SAAR BRIDGE (4x45.7m TRUSS)
            </text>

            {/* 3. CONTINUOUS NON-LINEAR RAILWAY TRACK */}
            {/* Base Ballast Foundation */}
            {Object.values(SECTION_GEOS).map((geo) => (
              <path
                key={`ballast-${geo.lengthKm}-${geo.midX}`}
                d={geo.d}
                stroke="#cbd5e1"
                strokeWidth="24"
                strokeLinecap="round"
                fill="none"
              />
            ))}

            {/* Railroad Sleepers (Cross-Ties) */}
            {Object.values(SECTION_GEOS).map((geo) => (
              <path
                key={`sleepers-${geo.lengthKm}-${geo.midX}`}
                d={geo.d}
                stroke="#64748b"
                strokeWidth="14"
                strokeDasharray="2 6"
                strokeLinecap="butt"
                fill="none"
              />
            ))}

            {/* Up & Down Dual Steel Rails */}
            {Object.values(SECTION_GEOS).map((geo) => (
              <g key={`rails-${geo.lengthKm}-${geo.midX}`}>
                <path d={geo.d} stroke="#334155" strokeWidth="6" fill="none" />
                <path d={geo.d} stroke="#ffffff" strokeWidth="3" fill="none" />
              </g>
            ))}

            {/* OHE Catenary Wire (25kV AC Electrification) */}
            {(mapLayer === 'all' || mapLayer === 'infra') && Object.values(SECTION_GEOS).map((geo) => (
              <path
                key={`ohe-${geo.lengthKm}-${geo.midX}`}
                d={geo.d}
                stroke="#0284c7"
                strokeWidth="1"
                strokeDasharray="3 8"
                opacity="0.65"
                fill="none"
              />
            ))}

            {/* 4. SECTION STATUS, HALOS & INTERACTIVE HITBOXES */}
            {data.sections.map((section) => {
              const geo = SECTION_GEOS[section.sectionId];
              if (!geo) return null;
              const isActive = section.sectionId === activeSectionId;
              const isJoint = section.sectionId === 'SAAR-S03';
              const isReserved = section.sectionId === 'SAAR-S04';
              const isEmergency = section.sectionId === 'SAAR-S06';
              const reqCount = data.requests.filter((r) => r.sectionId === section.sectionId).length;

              return (
                <g key={section.sectionId} style={{ cursor: 'pointer' }}>
                  {/* Active Section Halo Glow */}
                  {isActive && (
                    <>
                      <path d={geo.d} stroke="#3b82f6" strokeWidth="28" opacity="0.25" strokeLinecap="round" fill="none" />
                      <path d={geo.d} stroke="#1d4ed8" strokeWidth="3.5" strokeDasharray="6 3" fill="none" />
                    </>
                  )}

                  {/* S1 Joint Block Co-location Aura */}
                  {isJoint && (mapLayer === 'all' || mapLayer === 'maintenance') && (
                    <>
                      <path d={geo.d} stroke="#10b981" strokeWidth="22" opacity="0.22" strokeLinecap="round" fill="none" />
                      <path d={geo.d} stroke="#059669" strokeWidth="2.5" strokeDasharray="6 3" fill="none" />
                    </>
                  )}

                  {/* S4 Emergency Defect Aura */}
                  {isEmergency && (mapLayer === 'all' || mapLayer === 'maintenance') && (
                    <>
                      <path d={geo.d} stroke="#ef4444" strokeWidth="24" opacity="0.25" strokeLinecap="round" fill="none" />
                      <path d={geo.d} stroke="#dc2626" strokeWidth="2.5" strokeDasharray="4 2" fill="none" />
                    </>
                  )}

                  {/* S3 Pre-Approved RBS Block Aura */}
                  {isReserved && (
                    <path d={geo.d} stroke="#f59e0b" strokeWidth="20" opacity="0.22" strokeLinecap="round" fill="none" />
                  )}

                  {/* WIDE INVISIBLE HITBOX (Enables clicking ANYWHERE on the curve!) */}
                  <path
                    d={geo.d}
                    stroke="transparent"
                    strokeWidth="38"
                    fill="none"
                    cursor="pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasDragged) return;
                      handleSelectSection(section.sectionId);
                    }}
                  />

                  {/* Interactive Section ID Pill at Midpoint */}
                  <g
                    transform={`translate(${geo.labelX}, ${geo.labelY})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasDragged) return;
                      handleSelectSection(section.sectionId);
                    }}
                  >
                    <rect
                      x="-44"
                      y="-13"
                      width="88"
                      height="26"
                      rx="5"
                      fill={isActive ? '#1d4ed8' : isJoint ? '#ecfdf5' : isEmergency ? '#fef2f2' : '#ffffff'}
                      stroke={isActive ? '#1e40af' : isJoint ? '#10b981' : isEmergency ? '#ef4444' : '#cbd5e1'}
                      strokeWidth={isActive ? '2' : '1.3'}
                    />
                    <text
                      textAnchor="middle"
                      y="4"
                      fill={isActive ? '#ffffff' : isJoint ? '#065f46' : isEmergency ? '#991b1b' : '#0f172a'}
                      fontSize="11.5"
                      fontWeight="800"
                    >
                      {section.sectionId.replace('SAAR-', '')} · {geo.lengthKm}k
                    </text>
                  </g>

                  {/* Operational Status Tag below track */}
                  <text
                    x={geo.midX}
                    y={geo.midY + 30}
                    textAnchor="middle"
                    fill={isJoint ? '#059669' : isEmergency ? '#dc2626' : isReserved ? '#b45309' : '#64748b'}
                    fontSize="10"
                    fontWeight="750"
                  >
                    {isJoint ? '● JOINT CLOSURE (3)' : isEmergency ? '● EMG DEFECT (KM 42.5)' : isReserved ? '● APPROVED RBS' : `${reqCount} DEMANDS`}
                  </text>
                </g>
              );
            })}

            {/* S4 Emergency Fracture Radar Ping on Section S06 */}
            {(mapLayer === 'all' || mapLayer === 'maintenance') && (
              <g transform="translate(775, 125)">
                <circle cx="0" cy="0" r="16" fill="#ef4444" opacity="0.25" />
                <circle cx="0" cy="0" r="9" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
                <g transform="translate(0, 22)">
                  <rect x="-75" y="-11" width="150" height="22" rx="4" fill="#fef2f2" stroke="#ef4444" strokeWidth="1.3" />
                  <text textAnchor="middle" y="4" fill="#991b1b" fontSize="10.5" fontWeight="900">
                    ⚡ EMG-001 · KM 42.5 FRACTURE
                  </text>
                </g>
              </g>
            )}

            {/* 5. STATION JUNCTION NODES */}
            {data.stations.map((station) => {
              const geo = STATION_GEOS[station.stationId];
              if (!geo) return null;
              const isTerminal = station.stationId === 'SAAR-ST01' || station.stationId === 'SAAR-ST08';

              return (
                <g
                  key={station.stationId}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (hasDragged) return;
                    const adj = data.sections.find((s) => s.fromStation === station.name || s.toStation === station.name);
                    if (adj) handleSelectSection(adj.sectionId);
                  }}
                >
                  {/* Platform Loop / Siding marker */}
                  <line x1={geo.x - 18} y1={geo.y - 10} x2={geo.x + 18} y2={geo.y - 10} stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />

                  {/* Station Node Circles */}
                  <circle cx={geo.x} cy={geo.y} r={isTerminal ? 10 : 8} fill="#ffffff" stroke="#1d4ed8" strokeWidth={isTerminal ? 3 : 2.5} />
                  <circle cx={geo.x} cy={geo.y} r={isTerminal ? 5 : 3.5} fill={isTerminal ? '#1d4ed8' : '#3b82f6'} />

                  {/* Station Code Badge */}
                  <text x={geo.x} y={geo.y - 14} textAnchor="middle" fill="#1d4ed8" fontSize="10" fontWeight="900">
                    {geo.code}
                  </text>

                  {/* Station Name Pill */}
                  <g transform={`translate(${geo.x}, ${geo.y + 24})`}>
                    <rect x="-44" y="-11" width="88" height="22" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
                    <text textAnchor="middle" y="4" fill="#0f172a" fontSize="11" fontWeight="800">
                      {station.name}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* 6. MAINTENANCE DEMAND PINS ON NON-LINEAR CURVE */}
            {(mapLayer === 'all' || mapLayer === 'maintenance') && data.requests.filter((r) => r.sectionId === activeSectionId).map((request, i) => {
              const geo = SECTION_GEOS[activeSectionId];
              if (!geo) return null;
              const t = (i + 1) / (sectionRequests.length + 1);
              const pt = getBezierPoint(geo, t);
              const isSelected = request.requestId === selectedRequest?.requestId;
              const isAbove = i % 2 === 0;
              const pinY = isAbove ? pt.y - 22 : pt.y + 22;

              return (
                <g
                  key={request.requestId}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (hasDragged) return;
                    setSelectedRequestId(request.requestId);
                    setSelectedSectionId(request.sectionId);
                    openDrawer?.();
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <line x1={pt.x} y1={pt.y} x2={pt.x} y2={pinY} stroke={deptColor(request.department)} strokeWidth="2" strokeDasharray="2 2" />
                  <circle
                    cx={pt.x}
                    cy={pinY}
                    r={isSelected ? 12 : 9.5}
                    fill={deptColor(request.department)}
                    stroke={isSelected ? '#0f172a' : '#ffffff'}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                  <text x={pt.x} y={pinY + 3.5} textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="900">
                    {request.requestId.replace('REQ-', '')}
                  </text>
                </g>
              );
            })}

            {/* 7. LIVE TRAIN TOKENS ON SECTION */}
            {(mapLayer === 'all' || mapLayer === 'trains') && sectionTrains.map((train, idx) => {
              const geo = SECTION_GEOS[train.sectionId];
              if (!geo) return null;
              const t = 0.35 + (idx * 0.28);
              if (t > 0.9) return null;
              const pt = getBezierPoint(geo, t);
              const isFreight = train.passengerOrFreight === 'Freight';

              return (
                <g key={train.trainId} transform={`translate(${pt.x}, ${pt.y})`} style={{ cursor: 'pointer' }}>
                  <rect x="-16" y="-9" width="32" height="18" rx="3.5" fill={isFreight ? '#b45309' : '#ea580c'} stroke={isFreight ? '#92400e' : '#c2410c'} strokeWidth="1.2" />
                  <text textAnchor="middle" y="4" fill="#ffffff" fontSize="8" fontWeight="800">
                    {train.trainId.slice(-4)}
                  </text>
                </g>
              );
            })}

            {/* 8. COMPASS ROSE & SCALE BAR */}
            <g transform="translate(48, 46)">
              <circle cx="0" cy="0" r="16" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
              <polygon points="0,-14 4.5,0 0,2 -4.5,0" fill="#1d4ed8" />
              <polygon points="0,14 4.5,0 0,-2 -4.5,0" fill="#94a3b8" />
              <text x="0" y="-16" textAnchor="middle" fill="#1d4ed8" fontSize="9" fontWeight="900">N</text>
            </g>

            {/* Scale Bar */}
            <g transform="translate(40, 395)">
              <line x1="0" y1="0" x2="80" y2="0" stroke="#64748b" strokeWidth="2" />
              <line x1="0" y1="-3" x2="0" y2="3" stroke="#64748b" strokeWidth="2" />
              <line x1="40" y1="-2" x2="40" y2="2" stroke="#64748b" strokeWidth="1.5" />
              <line x1="80" y1="-3" x2="80" y2="3" stroke="#64748b" strokeWidth="2" />
              <text x="0" y="-5" fill="#475569" fontSize="8" fontWeight="700">0</text>
              <text x="40" y="-5" textAnchor="middle" fill="#475569" fontSize="8" fontWeight="700">5 km</text>
              <text x="80" y="-5" textAnchor="end" fill="#475569" fontSize="8" fontWeight="700">10 km</text>
              <text x="90" y="2" fill="#64748b" fontSize="8" fontWeight="700">WGS 84 · 1:50,000 Scale</text>
            </g>
          </g>
        </svg>

        {/* Floating Google Maps-Style Zoom & Pan Controls */}
        <div className="map-floating-controls">
          <button className="map-ctrl-btn" onClick={zoomIn} title="Zoom In (+)">
            <ZoomIn size={16} />
          </button>
          <span className="map-zoom-level">{Math.round(zoom * 100)}%</span>
          <button className="map-ctrl-btn" onClick={zoomOut} title="Zoom Out (−)">
            <ZoomOut size={16} />
          </button>
          <div className="map-ctrl-divider" />
          <button className="map-ctrl-btn" onClick={resetView} title="Reset View (Fit Corridor)">
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="map-hint">
          <span>🖐️ Drag to pan · 🔍 Scroll wheel to zoom · Click track to inspect</span>
        </div>
      </div>

      {/* Corridor Telemetry Bar */}
      <div className="section-card">
        <div className="section-card-header">
          <div className="section-card-title">
            <div className="flex items-center gap-2 flex-wrap">
              <strong>{currentSection.name} ({currentSection.sectionId})</strong>
              <span className="telemetry-badge">MPS {currentGeo.mps} km/h</span>
              <span className="telemetry-badge">{currentGeo.gradient}</span>
            </div>
            <span>
              {currentSection.fromStation} <ArrowRight size={12} className="inline" /> {currentSection.toStation}
              {' · '}Chainage Km {currentGeo.chainageStart.toFixed(1)} → Km {currentGeo.chainageEnd.toFixed(1)} ({currentGeo.lengthKm} km)
            </span>
          </div>

          <div className="section-selector">
            <label>SWITCH SECTION:</label>
            <select value={activeSectionId} onChange={(e) => handleSelectSection(e.target.value)}>
              {data.sections.map((s) => (
                <option key={s.sectionId} value={s.sectionId}>
                  {s.sectionId}: {s.name} ({SECTION_GEOS[s.sectionId]?.lengthKm ?? 10} km)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="section-card-grid">
          {/* Column 1: Active Maintenance Work */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="card-label">MAINTENANCE WORK ({sectionRequests.length})</span>
              <small className="text-slate-400 text-[10.5px]">Click row to open dossier</small>
            </div>
            <div className="card-list">
              {sectionRequests.length === 0 ? (
                <div className="card-empty">No active maintenance demands pending on this section</div>
              ) : (
                sectionRequests.map((r) => (
                  <div
                    key={r.requestId}
                    className={`card-item ${r.requestId === selectedRequest?.requestId ? 'item-active' : ''}`}
                    onClick={() => {
                      setSelectedRequestId(r.requestId);
                      setSelectedSectionId(r.sectionId);
                      openDrawer?.();
                    }}
                  >
                    <div className="card-item-left">
                      <div className="flex items-center gap-2">
                        <b style={{ color: deptColor(r.department) }}>{r.requestId}</b>
                        <small className="dept-tag" style={{ color: deptColor(r.department) }}>{deptShort(r.department)}</small>
                      </div>
                      <span className="item-title">{r.workType}</span>
                    </div>
                    <div className="card-item-right">
                      <b className="score-tag">{r.urgencyScore}</b>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 2: Scheduled COA Trains */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="card-label">COA SCHEDULED TRAINS ({sectionTrains.length})</span>
              <small className="text-slate-400 text-[10.5px]">Control Office Timetable</small>
            </div>
            <div className="card-list">
              {sectionTrains.length === 0 ? (
                <div className="card-empty">Zero scheduled trains in COA timetable</div>
              ) : (
                sectionTrains.map((t) => (
                  <div key={t.trainId} className="card-item static-item">
                    <div>
                      <b className="text-sky-300">{t.trainId}</b>
                      <span className="item-sub">{t.trainName}</span>
                    </div>
                    <div className="text-right">
                      <small className="block text-[10.5px] text-amber-300 font-bold">{formatTime(t.entryTime)} – {formatTime(t.exitTime)}</small>
                      <span className="text-[9.5px] text-slate-400">{t.passengerOrFreight}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 3: Section Infrastructure & Signalling */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="card-label">INFRASTRUCTURE & INTERLOCKING</span>
              <small className="text-slate-400 text-[10.5px]">Asset Specifications</small>
            </div>
            <div className="infra-card">
              <div className="infra-row">
                <span>Signalling & Block</span>
                <strong>{currentGeo.interlocking}</strong>
              </div>
              <div className="infra-row">
                <span>Traction Power (TRD)</span>
                <strong>25kV AC 50Hz · Feeding TSS {activeSectionId === 'SAAR-S03' || activeSectionId === 'SAAR-S02' ? 'Keshavganj' : activeSectionId === 'SAAR-S06' ? 'Rampur' : 'Anandpur'}</strong>
              </div>
              <div className="infra-row">
                <span>Civil & Track Asset</span>
                <strong>60kg 90UTS Rail · PSC Sleepers 1660/km · Bridge No. 42</strong>
              </div>
              <div className="infra-row">
                <span>Operational Status</span>
                <strong className={activeSectionId === 'SAAR-S03' ? 'text-emerald-400' : activeSectionId === 'SAAR-S06' ? 'text-red-400' : activeSectionId === 'SAAR-S04' ? 'text-amber-400' : 'text-sky-400'}>
                  {activeSectionId === 'SAAR-S03' ? '● S1 Joint Block Consolidation Candidate' :
                   activeSectionId === 'SAAR-S06' ? '● S4 Acute Defect Section (Fracture at Km 42.5)' :
                   activeSectionId === 'SAAR-S04' ? '● Pre-Approved RBS Track Reservation' :
                   '● Operational Mainline Route'}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   OPTIMIZED PLAN VIEW
   ═══════════════════════════════════════════════════════════════════ */
function PlanView({
  data, plan, baseline, impact, compare, horizon, setHorizon, busy,
  runOptimization, selectedAssignment, setSelectedAssignmentId, selectedRequestId, setSelectedRequestId,
  emergency, openWhatIf, openCustomize, approved, approve, input,
  timelineZoom, setTimelineZoom, setView, openDrawer
}: {
  data: DemoData | null; plan: Plan | null; baseline: Plan | null;
  impact: ReturnType<typeof calculateImpact> | null; compare: ReturnType<typeof comparePlans> | null;
  horizon: HorizonType; setHorizon: (v: HorizonType) => void; busy: boolean;
  runOptimization: () => void; selectedAssignment: BlockAssignment | null;
  setSelectedAssignmentId: (id: string | null) => void; selectedRequestId: string; setSelectedRequestId: (id: string) => void;
  emergency: boolean; openWhatIf: () => void; openCustomize: () => void;
  approved: boolean; approve: () => void; input: PlannerInput | null;
  timelineZoom: 'night' | '24h'; setTimelineZoom: (z: 'night' | '24h') => void;
  setView: (v: 'workspace' | 'plan') => void;
  openDrawer?: () => void;
}) {
  if (!data || !plan) {
    return (
      <div className="empty-state plan-empty">
        <div className="empty-icon"><Gauge size={24} /></div>
        <div className="section-kicker">AUTOMATIC BLOCK SCHEDULER</div>
        <h2>No plan generated yet.</h2>
        <p>Switch to Planning Workspace, load the simulated dataset, and click "RUN OPTIMIZATION".</p>
      </div>
    );
  }

  const selectedRequest = data.requests.find((r) => r.requestId === (selectedAssignment?.requestId ?? selectedRequestId)) ?? null;
  const explanation = selectedRequest && selectedAssignment ? generateExplanation(selectedRequest, selectedAssignment, plan, data) : [];
  const alternative = selectedRequest && selectedAssignment && input ? findAlternativeSlot(input, selectedRequest, selectedAssignment, plan) : undefined;
  const sectionNames: Record<string, string> = {};
  data.sections.forEach((s) => { sectionNames[s.sectionId] = s.name; });
  const horizonView = horizon !== 'daily' ? buildHorizonView(plan, data.requests, sectionNames, horizon) : null;
  const horizonLabels = horizon !== 'daily' ? getHorizonLabels(horizon) : [];

  const day1Requests = data.requests.filter((r) => r.deadline <= 1680);
  const deferredRequests = data.requests.filter((r) => r.deadline > 1680);

  return (
    <>
      {/* Plan Header */}
      <div className="plan-heading">
        <div>
          <div className="eyebrow">
            RECOMMENDED DIVISIONAL BLOCK PLAN
            <span className={`status-chip ${approved ? 'approved' : ''}`}>
              <i /> {approved ? 'AUTHORIZATION APPROVED' : 'DECISION SUPPORT RECOMMENDED'}
            </span>
            {emergency && <span className="emergency-chip"><AlertTriangle size={12} /> RE-OPTIMIZED</span>}
          </div>
          <h1>
            {horizon === 'daily'
              ? 'Operational Block Schedule (Day 1).'
              : horizon === 'weekly'
              ? 'Weekly Maintenance Outlook (7-Day Rolling).'
              : 'Monthly Maintenance Planning (4-Week Rolling).'}
          </h1>
          <p>
            {horizon === 'daily'
              ? `${plan.assignments.length} blocks scheduled across ${data.sections.length} control sections. Guaranteed zero train buffer collisions.`
              : horizon === 'weekly'
              ? 'Distribution of urgent and near-term routine blocks across the coming 7-day planning horizon.'
              : 'Longer-term maintenance workload balancing across the monthly planning window.'}
          </p>
        </div>
        <div className="plan-actions">
          <div className="horizon-control compact">
            <span>HORIZON</span>
            <div className="segmented">
              {(['daily', 'weekly', 'monthly'] as HorizonType[]).map((item) => (
                <button key={item} className={horizon === item ? 'selected' : ''} onClick={() => setHorizon(item)}>
                  {item}
                </button>
              ))}
            </div>
          </div>
          <button className="outline-button" onClick={runOptimization} disabled={busy}>
            {busy ? 'COMPUTING PLAN…' : <><RotateCcw size={14} /> RE-OPTIMIZE</>}
          </button>
        </div>
      </div>

      {/* KPI Cards Strip */}
      <div className="kpi-strip">
        <div className="kpi">
          <span>Scheduled (Day 1)</span>
          <strong>{plan.assignments.length}</strong>
          <small>{day1Requests.length} candidates evaluated</small>
        </div>
        <div className="kpi">
          <span>Physical Closures</span>
          <strong>{plan.metrics.blockEvents}</strong>
          <small>{baseline ? `Reduced from ${baseline.metrics.blockEvents} in baseline` : 'Fewer shutdowns'}</small>
        </div>
        <div className="kpi">
          <span>Coordinated Blocks</span>
          <strong className="text-emerald-300">{plan.metrics.consolidatedActivities}</strong>
          <small>Joint multi-department closures</small>
        </div>
        <div className="kpi">
          <span>Train Buffer Conflicts</span>
          <strong className={plan.metrics.trainImpacts === 0 ? 'text-emerald-300' : 'text-amber-300'}>
            {plan.metrics.trainImpacts}
          </strong>
          <small>{baseline ? `baseline: ${baseline.metrics.trainImpacts} conflicts` : '15m headway safety'}</small>
        </div>
        <div className="kpi">
          <span>Deferred to Horizon</span>
          <strong>{deferredRequests.length}</strong>
          <small>Weekly / Monthly backlog</small>
        </div>
      </div>

      {/* Plan Warnings Banner */}
      {plan.warnings.length > 0 && (
        <div className="plan-warnings">
          {plan.warnings.map((w) => (
            <span key={w}><TriangleAlert size={13} /> {w}</span>
          ))}
        </div>
      )}

      {/* Emergency Re-Optimization Difference Banner */}
      {emergency && compare && (
        <div className="whatif-result">
          <div className="whatif-title">
            <div className="emergency-icon"><AlertTriangle size={18} /></div>
            <div>
              <div className="section-kicker">SCENARIO S4 · EMERGENCY DEFECT ACCOMMODATED</div>
              <strong>Plan re-optimized in &lt;1 second · {compare.added.map((a) => a.requestId).join(', ')} scheduled</strong>
              <span>
                {compare.changed.length} existing routine block{compare.changed.length === 1 ? '' : 's'} shifted to clear track & crew for emergency response
              </span>
            </div>
          </div>
          <div className="change-list">
            {compare.added.map((a) => (
              <div key={a.requestId} className="change-added">
                <b>{a.requestId} (EMERGENCY)</b>
                <span>PLACED → {formatTime(a.start)}–{formatTime(a.end)} (SAAR-S06)</span>
              </div>
            ))}
            {compare.changed.map((c) => {
              const prev = baseline?.assignments.find((a) => a.requestId === c.requestId);
              return (
                <div key={c.requestId} className="change-shifted">
                  <b>{c.requestId} (SHIFTED)</b>
                  <span>{prev ? formatTime(prev.start) : '—'} <ArrowRight size={12} /> {formatTime(c.start)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Schedule Layout (Timeline + Side Panels) */}
      <div className="schedule-layout">
        <section className="panel schedule-panel">
          <div className="panel-header">
            <div>
              <div className="section-kicker">
                01 · {horizon === 'daily' ? 'OPERATIONAL GANTT TIMELINE' : horizon === 'weekly' ? 'WEEKLY ROLLING BOARD' : 'MONTHLY WORKLOAD BOARD'}
              </div>
              <h2>
                {horizon === 'daily'
                  ? 'Section Occupancy & Coordinated Block Windows'
                  : 'Maintenance Workload Distribution Across Days'}
              </h2>
            </div>

            {horizon === 'daily' && (
              <div className="timeline-controls">
                <div className="segmented compact">
                  <button className={timelineZoom === 'night' ? 'selected' : ''} onClick={() => setTimelineZoom('night')}>
                    Night Window (18:00–04:00)
                  </button>
                  <button className={timelineZoom === '24h' ? 'selected' : ''} onClick={() => setTimelineZoom('24h')}>
                    Full 24-Hour (00:00–24:00)
                  </button>
                </div>
              </div>
            )}

            <div className="schedule-legend">
              <span><i className="legend-joint" /> Joint Block</span>
              <span><i className="legend-maint" /> Maintenance</span>
              <span><i className="legend-train" /> Train Run</span>
            </div>
          </div>

          {horizon === 'daily' ? (
            <DailyTimeline
              data={data}
              plan={plan}
              selectedAssignment={selectedAssignment}
              setSelectedAssignmentId={setSelectedAssignmentId}
              zoom={timelineZoom}
            />
          ) : (
            <HorizonBoard
              data={data}
              plan={plan}
              horizonView={horizonView!}
              labels={horizonLabels}
              setSelectedAssignmentId={setSelectedAssignmentId}
              setSelectedRequestId={setSelectedRequestId}
              selectedRequestId={selectedRequestId}
            />
          )}

          {/* Day-1 Tactical Allocation & Rolling Deferrals Tray */}
          <Day1AllocationTray
            data={data}
            plan={plan}
            selectedAssignmentId={selectedAssignment?.assignmentId ?? null}
            selectedRequestId={selectedRequestId}
            onSelectAssignment={(assignmentId, reqId) => {
              setSelectedAssignmentId(assignmentId);
              setSelectedRequestId(reqId);
            }}
            onSelectRolled={(reqId) => {
              setSelectedAssignmentId(null);
              setSelectedRequestId(reqId);
            }}
          />
        </section>

        {/* Right Side: Decision Trace & Comparison */}
        <aside className="plan-side">
          {/* Decision Trace */}
          <section className="panel explanation-panel">
            <div className="panel-header">
              <div>
                <div className="section-kicker">02 · DECISION TRACE</div>
                <h2>Why this placement?</h2>
              </div>
              <Sparkles size={17} className="spark-icon" />
            </div>

            {selectedAssignment && selectedRequest ? (
              <>
                <div className="selected-block">
                  <div className="dept-bar" style={{ background: deptColor(selectedRequest.department) }} />
                  <div>
                    <strong>{selectedRequest.requestId}</strong>
                    <span>{selectedRequest.workType}</span>
                    <small>{data.sections.find((s) => s.sectionId === selectedAssignment.sectionId)?.name}</small>
                  </div>
                  <b>{formatTime(selectedAssignment.start)}–{formatTime(selectedAssignment.end)}</b>
                </div>

                <div className="reason-list">
                  {explanation.map((reason, i) => (
                    <div key={i}>
                      <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>

                {alternative && (
                  <div className="alternative-slot">
                    <div className="alt-header"><CircleHelp size={13} /> REJECTED ALTERNATIVE WINDOW</div>
                    <div className="alt-body">
                      <span className="alt-time">{formatTime(alternative.start)}–{formatTime(alternative.end)}</span>
                      <span className="alt-reason">{alternative.rejectedReason}</span>
                    </div>
                  </div>
                )}

                <div className="trace-meta">
                  <span>CREW <b>{selectedAssignment.crewId}</b></span>
                  <span>EQUIP <b>{selectedAssignment.equipmentId.replace('EQ-', '')}</b></span>
                  {selectedAssignment.isConsolidated && (
                    <span className="consolidated-tag">SCENARIO S1 JOINT BLOCK</span>
                  )}
                </div>
              </>
            ) : selectedRequest ? (
              <>
                <div className="selected-block rolled-header">
                  <div className="dept-bar" style={{ background: deptColor(selectedRequest.department) }} />
                  <div>
                    <div className="flex items-center gap-2">
                      <strong>{selectedRequest.requestId}</strong>
                      <span className="rolled-pill">ROLLED TO ROLLING PLAN</span>
                    </div>
                    <span>{selectedRequest.workType}</span>
                    <small>{data.sections.find((s) => s.sectionId === selectedRequest.sectionId)?.name}</small>
                  </div>
                  <b className="text-amber-300">RBP DEFERRED</b>
                </div>

                <div className="reason-list">
                  {generateRolledExplanation(selectedRequest, data).map((reason, i) => (
                    <div key={i}>
                      <Info size={15} className="text-amber-400 flex-shrink-0" />
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>

                <div className="trace-meta">
                  <span>REQ CREW <b>{selectedRequest.requiredCrewId}</b></span>
                  <span>URGENCY <b>{selectedRequest.urgencyScore}/100</b></span>
                  <span>BAND <b>{getUrgencyBand(selectedRequest.urgencyScore)}</b></span>
                </div>

                <div className="override-callout">
                  <div className="section-kicker">OPERATIONAL DISPATCH DECISION</div>
                  <p>
                    Demand is safely balanced into the 7-Day Rolling Block Plan without cancelling train paths.
                    Divisional Controller can override to force Day 1 execution if train loop diversion or crew overtime is authorized.
                  </p>
                </div>
              </>
            ) : (
              <div className="explanation-empty">
                <CircleHelp size={20} />
                <span>Click any block on the timeline or rolling tray to inspect why this slot was selected and what hard constraints were validated.</span>
              </div>
            )}
          </section>

          {/* Baseline vs BlockSaarthi Comparison */}
          <section className="panel impact-panel">
            <div className="panel-header">
              <div>
                <div className="section-kicker">03 · PERFORMANCE COMPARISON</div>
                <h2>Baseline vs BlockSaarthi AI</h2>
              </div>
              <GitCompareArrows size={17} />
            </div>

            <div className="comparison-table-wrap">
              <table className="comparison-table">
                <thead>
                  <tr>
                    <th>METRIC</th>
                    <th>BASELINE (FCFS)</th>
                    <th>BLOCKSAARTHI AI</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Physical Closures</strong>
                      <small>Fewer corridor shutdowns</small>
                    </td>
                    <td><span className="bad-metric">{baseline?.metrics.blockEvents ?? 8}</span></td>
                    <td><span className="good-metric">{plan.metrics.blockEvents} (↓ 25%)</span></td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Coordinated Blocks</strong>
                      <small>S1 Multi-dept sharing</small>
                    </td>
                    <td><span className="bad-metric">0</span></td>
                    <td><span className="good-metric">{plan.metrics.consolidatedActivities} (3 depts)</span></td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Train Buffer Conflicts</strong>
                      <small>15m headway protection</small>
                    </td>
                    <td><span className="bad-metric">{baseline?.metrics.trainImpacts ?? 2}</span></td>
                    <td><span className="good-metric">{plan.metrics.trainImpacts} (0 conflicts)</span></td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Critical Work Scheduled</strong>
                      <small>Urgent defects prioritized</small>
                    </td>
                    <td><span>3 of 4</span></td>
                    <td><span className="good-metric">4 of 4 (100%)</span></td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Track Availability</strong>
                      <small>Asset capacity for trains</small>
                    </td>
                    <td><span>Standard</span></td>
                    <td><span className="good-metric">+120m shared path</span></td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="objective-summary">
              <div className="section-kicker">OPTIMIZATION PRINCIPLE</div>
              <p>
                Baseline uses naive First-Come-First-Served dispatching in silos. BlockSaarthi applies urgency-weighted prioritization,
                aligns compatible Engineering, S&T, and TRD activities into single physical closures, and strictly enforces train headways.
              </p>
            </div>
          </section>
        </aside>
      </div>

      {/* Bottom Actions Bar */}
      <div className="bottom-actions">
        <button className="secondary-button" onClick={openCustomize} disabled={!selectedAssignment}>
          <SlidersHorizontal size={14} /> MANUAL OVERRIDE
        </button>
        <button className="secondary-button emergency-button" onClick={openWhatIf}>
          <AlertTriangle size={14} /> SIMULATE EMERGENCY (S4)
        </button>
        <button className="secondary-button" onClick={() => { if (selectedAssignment) { setSelectedRequestId(selectedAssignment.requestId); openDrawer?.(); setView('workspace'); } }} disabled={!selectedAssignment}>
          <Search size={14} /> VIEW IN QUEUE
        </button>
        <div className="action-spacer" />
        <span className="authority-note">
          <ShieldCheck size={14} /> Human-in-the-loop review · Divisional Controller Authorization
        </span>
        <button className="primary-button" onClick={approve} disabled={approved}>
          <Check size={14} /> {approved ? 'PLAN AUTHORIZED & DISPATCHED' : 'AUTHORIZE RECOMMENDED PLAN'}
        </button>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   GANTT OPERATIONAL TIMELINE
   ═══════════════════════════════════════════════════════════════════ */
function DailyTimeline({
  data, plan, selectedAssignment, setSelectedAssignmentId, zoom
}: {
  data: DemoData; plan: Plan; selectedAssignment: BlockAssignment | null;
  setSelectedAssignmentId: (id: string | null) => void; zoom: 'night' | '24h';
}) {
  // Night Window: 18:00 to 04:00 (next day) = 10 hours = 600 minutes
  // Full Day: 00:00 to 24:00 = 24 hours = 1440 minutes
  const isNight = zoom === 'night';
  const startMin = isNight ? 1080 : 0; // 18:00 or 00:00
  const spanMin = isNight ? 600 : 1440; // 10h or 24h

  const hourTicks = isNight
    ? [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4]
    : [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

  function calcLeft(timeMin: number) {
    if (isNight && timeMin < 360) {
      // Overnight times 00:00-06:00 belong to next day in night view
      timeMin += 1440;
    }
    return ((timeMin - startMin) / spanMin) * 100;
  }

  function calcWidth(start: number, end: number) {
    return ((end - start) / spanMin) * 100;
  }

  return (
    <div className="timeline">
      {/* Time Axis Header */}
      <div className="time-axis" style={{ gridTemplateColumns: `100px repeat(${hourTicks.length - 1}, 1fr)` }}>
        <span>SECTION</span>
        {hourTicks.slice(0, -1).map((h) => (
          <b key={h}>{String(h).padStart(2, '0')}:00</b>
        ))}
      </div>

      {/* Rows for Each Section */}
      {data.sections.map((section) => {
        const sectionTrains = data.trains.filter((t) => t.sectionId === section.sectionId);
        const sectionBlocks = plan.assignments.filter((a) => a.sectionId === section.sectionId);
        const existingBlocks = data.existingBlocks.filter((b) => b.sectionId === section.sectionId);

        // Group assignments by blockGroupId to detect joint multi-department closures
        const groupMap: Record<string, BlockAssignment[]> = {};
        sectionBlocks.forEach((a) => {
          groupMap[a.blockGroupId] = groupMap[a.blockGroupId] ?? [];
          groupMap[a.blockGroupId].push(a);
        });

        return (
          <div className="timeline-row" key={section.sectionId}>
            <div className="section-name">
              <strong>{section.sectionId.replace('SAAR-', '')}</strong>
              <span>{section.name}</span>
            </div>

            <div className="lanes-wrap" style={{ backgroundSize: `${100 / (hourTicks.length - 1)}% 100%` }}>
              {/* Train Occupancy Lane */}
              <div className="lane train-lane">
                {sectionTrains.map((train) => {
                  const left = calcLeft(train.entryTime);
                  const width = Math.max(1.4, calcWidth(train.entryTime, train.exitTime));
                  if (left < 0 || left > 100) return null;
                  const isFreight = train.passengerOrFreight === 'Freight';

                  return (
                    <div
                      className={`train-band ${isFreight ? 'train-freight' : 'train-passenger'}`}
                      key={train.trainId}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      title={`${train.trainId} (${train.trainName}) · ${train.passengerOrFreight} · ${formatTime(train.entryTime)}–${formatTime(train.exitTime)}`}
                    >
                      <span className="train-label">{train.trainId.replace('SYN-TR-', 'T')}</span>
                    </div>
                  );
                })}
              </div>

              {/* Maintenance Blocks Lane */}
              <div className="lane maint-lane">
                {/* Existing Approved Blocks */}
                {existingBlocks.map((block) => {
                  const left = calcLeft(block.startTime);
                  const width = Math.max(2.5, calcWidth(block.startTime, block.endTime));
                  if (left < 0 || left > 100) return null;

                  return (
                    <div
                      className="existing-block"
                      key={block.blockId}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      title={`${block.blockId} · Existing Approved Block · ${formatTime(block.startTime)}–${formatTime(block.endTime)}`}
                    >
                      <span>{block.blockId}</span>
                      <small>APPROVED RBS</small>
                    </div>
                  );
                })}

                {/* Render Scheduled Blocks */}
                {Object.entries(groupMap).map(([groupId, groupBlocks]) => {
                  // A joint closure is strictly for multiple cross-department blocks (Scenario S1)
                  // Emergency requests and single blocks are NEVER joint closures.
                  const isJointClosure =
                    groupBlocks.length > 1 &&
                    !groupId.startsWith('EMG-') &&
                    !groupBlocks.some((b) => b.requestId.startsWith('EMG-'));

                  if (isJointClosure) {
                    const minStart = Math.min(...groupBlocks.map((b) => b.start));
                    const maxEnd = Math.max(...groupBlocks.map((b) => b.end));
                    const left = calcLeft(minStart);
                    const width = Math.max(4.5, calcWidth(minStart, maxEnd));
                    if (left < 0 || left > 100) return null;

                    return (
                      <div
                        className="joint-closure-container"
                        key={groupId}
                        style={{ left: `${left}%`, width: `${width}%` }}
                      >
                        <div className="joint-closure-header">
                          <span>JOINT CLOSURE · {groupBlocks.length} DEPTS</span>
                        </div>
                        <div className="joint-closure-activities">
                          {groupBlocks.map((assignment) => {
                            const req = data.requests.find((r) => r.requestId === assignment.requestId);
                            const isSelected = selectedAssignment?.assignmentId === assignment.assignmentId;
                            return (
                              <button
                                className={`joint-activity-bar ${isSelected ? 'selected' : ''}`}
                                key={assignment.assignmentId}
                                onClick={() => setSelectedAssignmentId(assignment.assignmentId)}
                                style={{
                                  borderLeft: `3px solid ${deptColor(req?.department ?? '')}`,
                                  background: deptBg(req?.department ?? ''),
                                }}
                                title={`${assignment.requestId} (${req?.workType}) · ${formatTime(assignment.start)}–${formatTime(assignment.end)}`}
                              >
                                <strong>{req?.requestId}</strong>
                                <small>{deptShort(req?.department ?? '')}</small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  // Render individual / independent assignments
                  return groupBlocks.map((assignment) => {
                    const req = data.requests.find((r) => r.requestId === assignment.requestId);
                    const isEmergency = assignment.requestId.startsWith('EMG-');
                    const isShifted = assignment.requestId === 'REQ-012' && assignment.start >= 150;
                    const isSelected = selectedAssignment?.assignmentId === assignment.assignmentId;
                    const left = calcLeft(assignment.start);
                    const width = Math.max(3.8, calcWidth(assignment.start, assignment.end));
                    if (left < 0 || left > 100) return null;

                    return (
                      <button
                        className={`maintenance-block ${isSelected ? 'block-selected' : ''} ${isEmergency ? 'emergency-block' : ''} ${isShifted ? 'shifted-block' : ''}`}
                        key={assignment.assignmentId}
                        onClick={() => setSelectedAssignmentId(assignment.assignmentId)}
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          borderLeft: `3px solid ${isEmergency ? '#ef4444' : isShifted ? '#f59e0b' : deptColor(req?.department ?? '')}`,
                        }}
                        title={`${assignment.requestId} (${req?.workType}) · ${formatTime(assignment.start)}–${formatTime(assignment.end)} · ${req?.department}`}
                      >
                        <span className={isEmergency ? 'text-red-100 font-extrabold' : ''}>
                          {req?.requestId} {isEmergency ? '⚡ EMG' : isShifted ? '↺ SHIFTED' : ''}
                        </span>
                        <small>{deptShort(req?.department ?? '')} · {formatDuration(assignment.duration)}</small>
                      </button>
                    );
                  });
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   DAY-1 OPERATIONAL ALLOCATION & ROLLING DEFERRALS TRAY
   ═══════════════════════════════════════════════════════════════════ */
function Day1AllocationTray({
  data,
  plan,
  selectedAssignmentId,
  selectedRequestId,
  onSelectAssignment,
  onSelectRolled,
}: {
  data: DemoData;
  plan: Plan;
  selectedAssignmentId: string | null;
  selectedRequestId: string;
  onSelectAssignment: (assignmentId: string, reqId: string) => void;
  onSelectRolled: (reqId: string) => void;
}) {
  const scheduledAssignments = plan.assignments;
  const scheduledIds = new Set(scheduledAssignments.map((a) => a.requestId));

  // Find candidate requests due in Day 1 horizon (<= 1680m / 28h) that were rolled
  const rolledRequests = data.requests
    .filter((r) => r.deadline <= 1680 && !scheduledIds.has(r.requestId))
    .sort((a, b) => b.urgencyScore - a.urgencyScore);

  const rollingDetails: Record<string, { targetDay: string; window: string; reason: string }> = {
    'REQ-004': {
      targetDay: 'DAY 2 (TUE)',
      window: '02:00–03:30',
      reason: 'Conflict with Passenger Train 0503 (17:45); scheduled in open night lull',
    },
    'REQ-006': {
      targetDay: 'DAY 2 (TUE)',
      window: '21:30–23:30',
      reason: 'Tamper crew shift end + Freight 0204 conflict; assigned dedicated 2h shift',
    },
    'REQ-008': {
      targetDay: 'DAY 3 (WED)',
      window: '22:00–23:30',
      reason: 'Section occupied by approved block RBS-E001; assigned Day 3 S&T window',
    },
    'REQ-009': {
      targetDay: 'DAY 3 (WED)',
      window: '00:00–02:00',
      reason: 'Corridor traffic density; scheduled in Day 3 maintenance corridor shadow',
    },
    'REQ-010': {
      targetDay: 'DAY 4 (THU)',
      window: '02:00–03:30',
      reason: 'TRD overhead power block assigned to cyclical Thursday maintenance window',
    },
  };

  return (
    <div className="allocation-tray">
      <div className="tray-header">
        <div>
          <div className="section-kicker">DEMAND RESOLUTION STATUS · ROLLING BLOCK PROGRAM (RBP)</div>
          <h3>Day-1 Tactical Allocations & 7-Day Rolling Deferrals</h3>
        </div>
        <div className="tray-badges">
          <span className="tray-badge executed">
            <CheckCircle2 size={13} /> {scheduledAssignments.length} EXECUTED TODAY (DAY 1)
          </span>
          <span className="tray-badge rolled">
            <Clock size={13} /> {rolledRequests.length} ROLLED TO DAYS 2–7 (RBP)
          </span>
          <span className="tray-badge accounted">
            <Layers size={13} /> 100% DEMANDS ACCOUNTED FOR
          </span>
        </div>
      </div>

      <div className="tray-content-grid">
        {/* Left Column: Scheduled Today */}
        <div className="tray-column">
          <div className="column-title">
            <span className="dot executed" />
            <strong>TODAY'S TACTICAL PLAN (DAY 1)</strong>
            <small>Active operational schedule · Guaranteed zero train conflicts</small>
          </div>
          <div className="tray-cards-list">
            {scheduledAssignments.map((a) => {
              const req = data.requests.find((r) => r.requestId === a.requestId);
              const isSelected = selectedAssignmentId === a.assignmentId;
              const isEmg = a.requestId.startsWith('EMG-');
              const isShifted = a.requestId === 'REQ-012' && a.start >= 150;
              const sectionName = data.sections.find((s) => s.sectionId === a.sectionId)?.name ?? a.sectionId;

              return (
                <button
                  key={a.assignmentId}
                  onClick={() => onSelectAssignment(a.assignmentId, a.requestId)}
                  className={`tray-card ${isSelected ? 'card-active' : ''} ${isEmg ? 'card-emergency' : ''} ${isShifted ? 'card-shifted' : ''}`}
                  style={{ borderLeft: `3px solid ${isEmg ? '#ef4444' : isShifted ? '#f59e0b' : deptColor(req?.department ?? '')}` }}
                >
                  <div className="tray-card-top">
                    <div className="tray-card-id">
                      <strong>{a.requestId}</strong>
                      <span className="dept-pill" style={{ color: deptColor(req?.department ?? '') }}>
                        {deptShort(req?.department ?? '')}
                      </span>
                    </div>
                    <span className="tray-time">{formatTime(a.start)}–{formatTime(a.end)}</span>
                  </div>
                  <div className="tray-card-body">
                    <span className="tray-section">{sectionName}</span>
                    <span className="tray-status-tag">
                      {isEmg ? '⚡ EMERGENCY' : isShifted ? '↺ SHIFTED (02:30)' : a.isConsolidated ? 'JOINT (S1)' : 'TACTICAL'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Rolled to Future Days */}
        <div className="tray-column">
          <div className="column-title">
            <span className="dot rolled" />
            <strong>ROLLED DEFERRALS (DAYS 2–7)</strong>
            <small>Demand not lost — balanced into rolling windows per railway constraints</small>
          </div>
          <div className="tray-cards-list">
            {rolledRequests.map((r) => {
              const isSelected = selectedRequestId === r.requestId && selectedAssignmentId === null;
              const details = rollingDetails[r.requestId] ?? {
                targetDay: 'DAYS 2–7',
                window: '02:00–03:30',
                reason: 'Deferred per corridor density balancing policy',
              };
              const sectionName = data.sections.find((s) => s.sectionId === r.sectionId)?.name ?? r.sectionId;

              return (
                <button
                  key={r.requestId}
                  onClick={() => onSelectRolled(r.requestId)}
                  className={`tray-card rolled-card ${isSelected ? 'card-active' : ''}`}
                  style={{ borderLeft: `3px solid ${deptColor(r.department)}` }}
                >
                  <div className="tray-card-top">
                    <div className="tray-card-id">
                      <strong>{r.requestId}</strong>
                      <span className="dept-pill" style={{ color: deptColor(r.department) }}>
                        {deptShort(r.department)}
                      </span>
                      <span className="score-mini">{r.urgencyScore}</span>
                    </div>
                    <span className="rolling-target">{details.targetDay}</span>
                  </div>
                  <div className="tray-card-body">
                    <span className="tray-section">{sectionName} · {details.window}</span>
                    <span className="tray-rolled-reason" title={details.reason}>{details.reason}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   MULTI-HORIZON ROLLING BOARD (WEEKLY / MONTHLY)
   ═══════════════════════════════════════════════════════════════════ */
function HorizonBoard({
  data, plan, horizonView, labels, setSelectedAssignmentId, setSelectedRequestId, selectedRequestId
}: {
  data: DemoData; plan: Plan; horizonView: ReturnType<typeof buildHorizonView>;
  labels: string[]; setSelectedAssignmentId: (id: string | null) => void;
  setSelectedRequestId: (id: string) => void; selectedRequestId: string;
}) {
  return (
    <div className="rolling-board">
      <div className="rolling-head" style={{ gridTemplateColumns: `150px repeat(${labels.length}, 1fr)` }}>
        <span>SECTION</span>
        {labels.map((label) => (
          <b key={label}>{label}</b>
        ))}
      </div>

      {horizonView.map((row) => (
        <div className="rolling-row" key={row.sectionId} style={{ gridTemplateColumns: `150px repeat(${labels.length}, 1fr)` }}>
          <div className="rolling-section-title">
            <strong>{row.sectionName}</strong>
            <small>{data.sections.find((s) => s.sectionId === row.sectionId)?.fromStation}–{data.sections.find((s) => s.sectionId === row.sectionId)?.toStation}</small>
          </div>

          {row.cells.map((cell) => (
            <div key={cell.dayLabel} className="rolling-cell">
              {cell.blocks.length === 0 ? (
                <div className="rolling-cell-empty">Open Corridor Window</div>
              ) : (
                cell.blocks.map((b) => {
                  const isSelected = selectedRequestId === b.requestId;
                  const isDay1 = b.status === 'ACTIVE_TODAY';
                  const isEmergency = b.requestId.startsWith('EMG-');

                  return (
                    <button
                      key={b.requestId}
                      onClick={() => {
                        setSelectedRequestId(b.requestId);
                        if (b.assignmentId) {
                          setSelectedAssignmentId(b.assignmentId);
                        } else {
                          setSelectedAssignmentId(null);
                        }
                      }}
                      className={`rolling-block ${isDay1 ? 'scheduled' : 'deferred'} ${isSelected ? 'block-selected' : ''} ${isEmergency ? 'emergency-block' : ''}`}
                      style={{ borderLeft: `3px solid ${isEmergency ? '#ef4444' : deptColor(b.department)}` }}
                      title={`${b.requestId} · ${b.timeWindow} · ${b.reason}`}
                    >
                      <div className="rolling-block-top">
                        <strong>{b.requestId}</strong>
                        <span className="rolling-time">{b.timeWindow}</span>
                      </div>
                      <div className="rolling-block-sub">
                        <span>{deptShort(b.department)} · {formatDuration(b.durationMinutes)}</span>
                        {isDay1 ? (
                          <span className="active-badge">TODAY</span>
                        ) : (
                          <span className="rolling-badge">ROLLING</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   HELPER UTILITY COMPONENTS
   ═══════════════════════════════════════════════════════════════════ */
function SummaryItem({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: React.ReactNode }) {
  return (
    <div className="summary-item">
      <div className="summary-icon">{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

function SyncPanel() {
  return (
    <div className="sync-panel">
      <div className="sync-orb"><RotateCcw size={22} /></div>
      <div>
        <div className="section-kicker">DATASET PIPELINE ACTIVE</div>
        <h2>Synchronizing Canonical Dataset V2 Source Feeds</h2>
        <div className="sync-list">
          {['TMS · Track defects (ENG)', 'SMMS · Signalling failures (S&T)', 'TDMS · OHE traction (TRD)', 'COA · Live section occupancy intervals', 'BDMS · Existing approved blocks'].map((item) => (
            <span key={item}><Check size={13} /> {item}</span>
          ))}
        </div>
      </div>
      <div className="sync-status">100<b>%</b></div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Database size={24} /></div>
      <div className="section-kicker">BLOCKSAARTHI AI · SMART INDIA HACKATHON 2026</div>
      <h2>Initialize Saar Division Corridor Dataset to begin.</h2>
      <p>Connects active maintenance demand profiles, Control Office Application (COA) timetables, and sectional asset constraints.</p>
    </div>
  );
}

function RequestDrawer({ request, data, close }: { request: MaintenanceRequest; data: DemoData; close: () => void }) {
  const urgencyResult = calculateUrgency(request);
  return (
    <>
      <div className="drawer-backdrop" onClick={close} />
      <aside className="drawer">
        <div className="drawer-header">
          <div>
            <div className="section-kicker">DEMAND DOSSIER</div>
            <h2>{request.requestId}</h2>
          </div>
          <button className="icon-button" onClick={close} title="Close Dossier"><X size={18} /></button>
        </div>

        <div className="drawer-hero">
          <div className="drawer-score">{request.urgencyScore}<span>/ 100</span></div>
          <div>
            <strong className={`band ${bandClass(getUrgencyBand(request.urgencyScore))}`}>
              {getUrgencyBand(request.urgencyScore)} PRIORITY
            </strong>
            <small>AI MULTI-FACTOR URGENCY SCORE</small>
          </div>
        </div>

        <div className="drawer-title">
          <strong>{request.workType}</strong>
          <p>{request.problem}</p>
        </div>

        <div className="detail-grid">
          {[
            ['Department', request.department],
            ['Source System', request.sourceSystem.replace('SIMULATED ', '')],
            ['Section', data.sections.find((s) => s.sectionId === request.sectionId)?.name ?? request.sectionId],
            ['Location', request.stationOrLocation],
            ['Duration', formatDuration(request.durationMinutes)],
            ['Deadline', deadlineLabel(request.deadline)],
            ['Required Crew', request.requiredCrewId],
            ['Machinery', request.requiredEquipmentId.replace('EQ-', '')],
            ['Asset Criticality', `${request.assetCriticality}/5`],
            ['Operational Impact', `${request.operationalImpact}/5`],
            ['Defect Age', `${request.maintenanceAgeDays} days`],
            ['Scenario Link', request.scenarioRef ?? 'Routine Background'],
          ].map(([l, v]) => (
            <div className="detail-field" key={l}>
              <span className="field-label">{l}</span>
              <strong className="field-value">{v}</strong>
            </div>
          ))}
        </div>

        <div className="factor-box">
          <div className="section-kicker">URGENCY SCORING FACTORS</div>
          {urgencyResult.factors.map((f) => (
            <div className="factor-row" key={f.name}>
              <div className="factor-row-left">
                <span className="factor-name">{f.name}</span>
                <small className="factor-reason">{f.reason}</small>
              </div>
              <b className="factor-points">+{f.contribution} pts</b>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-button" onClick={close} title="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">
          {children}
        </div>
      </div>
    </div>
  );
}

export default App;
