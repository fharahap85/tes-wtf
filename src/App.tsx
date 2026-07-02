import { useState } from 'react';
import './App.css';

// ==========================================================================
// Types Definitions
// ==========================================================================
type SessionStatus = "upcoming" | "completed" | "missed" | "skipped-tired";

type Session = {
  day: "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
  type: "Easy Run" | "Interval" | "Long Run" | "Rest";
  distance?: string;          // e.g. "5K" — omitted for Rest
  status: SessionStatus;
  adjusted: boolean;          // true if rebalancePlan changed this session
  adjustReason?: string;      // shown on tap, only set when adjusted
  distanceOld?: string;       // to show the original volume difference
};

// ==========================================================================
// Seed Data Constants
// ==========================================================================
const SEED_PLAN: Session[] = [
  { day: "Mon", type: "Easy Run", distance: "6K", status: "upcoming", adjusted: false },
  { day: "Tue", type: "Rest", status: "upcoming", adjusted: false },
  { day: "Wed", type: "Interval", distance: "8K", status: "upcoming", adjusted: false },
  { day: "Thu", type: "Easy Run", distance: "6K", status: "upcoming", adjusted: false },
  { day: "Fri", type: "Rest", status: "upcoming", adjusted: false },
  { day: "Sat", type: "Long Run", distance: "16K", status: "upcoming", adjusted: false },
  { day: "Sun", type: "Rest", status: "upcoming", adjusted: false }
];

const DAY_MAP: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

// ==========================================================================
// Helpers
// ==========================================================================
function parseDistance(distStr?: string): number {
  if (!distStr) return 0;
  return parseFloat(distStr.replace(/[kK]/g, ''));
}

function formatDistance(num: number): string {
  if (num % 1 === 0) {
    return `${num}K`;
  }
  return `${num.toFixed(1)}K`;
}

// ==========================================================================
// Core Adaptation Logic
// ==========================================================================
function rebalancePlan(plan: Session[]): Session[] {
  // Create a deep copy of current state to modify and return
  const newPlan: Session[] = plan.map((session, index) => {
    const seed = SEED_PLAN[index];
    return {
      ...session,
      type: seed.type,
      distance: seed.distance,
      adjusted: false,
      adjustReason: undefined,
      distanceOld: undefined
    };
  });

  const skippedTiredSessions = newPlan.filter(s => s.status === "skipped-tired");
  const skippedTiredCount = skippedTiredSessions.length;

  if (skippedTiredCount === 0) {
    return newPlan;
  }

  if (skippedTiredCount === 1) {
    // RULE 1 skipped-tired -> lower intensity of the next high-intensity session one tier
    const skipSession = skippedTiredSessions[0];
    const skipIndex = DAY_MAP[skipSession.day];

    let targetSession: Session | null = null;
    for (let i = skipIndex + 1; i < newPlan.length; i++) {
      if (newPlan[i].type === "Interval" || newPlan[i].type === "Long Run") {
        targetSession = newPlan[i];
        break;
      }
    }

    if (targetSession) {
      const origType = targetSession.type;
      targetSession.type = "Easy Run";
      targetSession.adjusted = true;
      
      if (origType === "Long Run") {
        targetSession.adjustReason = "Long run eased — you skipped a session this week due to fatigue.";
      } else {
        targetSession.adjustReason = "Interval intensity eased to Easy Run — you skipped a session this week due to fatigue.";
      }
    }
  } else if (skippedTiredCount >= 2) {
    // RULE 2 skipped-tired in the same week -> insert/convert one additional Rest day
    // nearest the next hard session, and reduce total remaining weekly distance by 15%
    const sortedSkips = [...skippedTiredSessions].sort((a, b) => DAY_MAP[a.day] - DAY_MAP[b.day]);
    const secondSkipIndex = DAY_MAP[sortedSkips[1].day];

    let restInsertIndex = -1;
    for (let i = secondSkipIndex + 1; i < newPlan.length; i++) {
      if (newPlan[i].type !== "Rest") {
        restInsertIndex = i;
        break;
      }
    }

    if (restInsertIndex !== -1) {
      const targetSession = newPlan[restInsertIndex];
      targetSession.type = "Rest";
      targetSession.distance = undefined;
      targetSession.adjusted = true;
      targetSession.adjustReason = "Extra recovery added and volume reduced — two hard sessions skipped this week.";
    }

    for (let i = secondSkipIndex + 1; i < newPlan.length; i++) {
      if (i === restInsertIndex) continue;
      
      const session = newPlan[i];
      if (session.type !== "Rest" && session.distance) {
        const origDistance = parseDistance(session.distance);
        const newDistance = Math.round(origDistance * 0.85 * 10) / 10;
        
        session.distanceOld = session.distance;
        session.distance = formatDistance(newDistance);
        session.adjusted = true;
        session.adjustReason = "Extra recovery added and volume reduced — two hard sessions skipped this week.";
      }
    }
  }

  return newPlan;
}

// ==========================================================================
// Main React Component
// ==========================================================================
export default function App() {
  const [plan, setPlan] = useState<Session[]>(() => JSON.parse(JSON.stringify(SEED_PLAN)));
  const [activePreset, setActivePreset] = useState<'scenario-a' | 'scenario-b' | 'scenario-c' | null>(null);
  const [modalReason, setModalReason] = useState<string | null>(null);

  // Execute rebalancing whenever status triggers
  const handleStatusChange = (day: string, newStatus: SessionStatus) => {
    const updatedPlan = plan.map(s => s.day === day ? { ...s, status: newStatus } : s);
    setPlan(rebalancePlan(updatedPlan));
    setActivePreset(null);
  };

  // Presets
  const triggerScenarioA = () => {
    const basePlan = JSON.parse(JSON.stringify(SEED_PLAN));
    basePlan[0].status = "completed"; // Monday complete
    basePlan[2].status = "skipped-tired"; // Wednesday skipped-tired
    setPlan(rebalancePlan(basePlan));
    setActivePreset('scenario-a');
  };

  const triggerScenarioB = () => {
    const basePlan = JSON.parse(JSON.stringify(SEED_PLAN));
    basePlan[0].status = "completed"; // Monday complete
    basePlan[2].status = "skipped-tired"; // Wednesday skipped-tired
    basePlan[3].status = "skipped-tired"; // Thursday skipped-tired
    setPlan(rebalancePlan(basePlan));
    setActivePreset('scenario-b');
  };

  const triggerScenarioC = () => {
    const basePlan = JSON.parse(JSON.stringify(SEED_PLAN));
    basePlan[0].status = "missed"; // Monday missed
    setPlan(rebalancePlan(basePlan));
    setActivePreset('scenario-c');
  };

  const resetPlan = () => {
    setPlan(JSON.parse(JSON.stringify(SEED_PLAN)));
    setActivePreset(null);
  };

  // Metrik Perhitungan
  // 1. Adherence Rate: (Completed Workouts / Total Workouts) * 100
  const activeWorkouts = plan.filter((_, idx) => SEED_PLAN[idx].type !== "Rest");
  const totalWorkoutsCount = activeWorkouts.length;
  const completedCount = activeWorkouts.filter(s => s.status === "completed").length;
  const adherence = totalWorkoutsCount > 0 ? Math.round((completedCount / totalWorkoutsCount) * 100) : 100;

  // 2. Volume Perhitungan
  let currentVolume = 0;
  let originalVolume = 0;
  plan.forEach((s, idx) => {
    if (s.distance) currentVolume += parseDistance(s.distance);
    const seed = SEED_PLAN[idx];
    if (seed.distance) originalVolume += parseDistance(seed.distance);
  });

  const adjustedSessions = plan.filter(s => s.adjusted);
  const isAdjusted = adjustedSessions.length > 0;

  // Render class for Adherence
  const getAdherenceClass = () => {
    if (adherence >= 85) return "metric-value text-success";
    if (adherence >= 60) return "metric-value text-warning";
    return "metric-value text-danger";
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="logo-area">
          <span className="logo-dot"></span>
          <h1 className="logo-text">aitrainingplan<span className="logo-sub">.app</span></h1>
          <span className="badge-pulse">Adaptation Engine Active (React + TS)</span>
        </div>
        <div className="header-actions">
          <button onClick={resetPlan} className="btn btn-secondary">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
              <path fillRule="evenodd" d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2z"/>
              <path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466"/>
            </svg>
            Reset Demo
          </button>
        </div>
      </header>

      {/* Main Grid */}
      <main className="dashboard-grid">
        
        {/* Metrics Row */}
        <section className="metrics-row card-glass">
          <div className="metric-card">
            <p className="metric-label">Adherence Rate <span className="metric-sub">(4-Week Rolling)</span></p>
            <div className="metric-value-wrapper">
              <span className={getAdherenceClass()}>{adherence}%</span>
              <span className="metric-trend trend-up">Target: &gt;85%</span>
            </div>
            <div className="progress-bar-bg">
              <div 
                className="progress-bar-fill" 
                style={{ 
                  width: `${adherence}%`,
                  backgroundColor: adherence >= 85 ? 'var(--color-success)' : adherence >= 60 ? 'var(--color-warning)' : 'var(--color-danger)'
                }}
              ></div>
            </div>
          </div>

          <div className="metric-card">
            <p className="metric-label">Post-Skip Retention</p>
            <div className="metric-value-wrapper">
              <span className="metric-value text-indigo">92.4%</span>
              <span className="metric-trend trend-up">+1.8% vs static</span>
            </div>
            <p className="metric-desc">Users continuing within 7 days of first skip.</p>
          </div>

          <div className="metric-card">
            <p className="metric-label">Total Volume</p>
            <div className="metric-value-wrapper">
              <span className="metric-value">{currentVolume.toFixed(1)} km</span>
              <span className="metric-trend text-muted">Original: {originalVolume} km</span>
            </div>
            <p className="metric-desc">Remaining active distance + completed distance.</p>
          </div>
        </section>

        {/* Calendar Grid */}
        <section className="calendar-section">
          <div className="section-title-bar">
            <h2>Weekly Training Plan</h2>
            <span className="text-muted">Interactive Demo Calendar</span>
          </div>
          <div className="calendar-grid">
            {plan.map((session, index) => {
              const isRest = session.type === "Rest";
              const isRecoveryAdded = isRest && SEED_PLAN[index].type !== "Rest";

              return (
                <div 
                  key={session.day} 
                  className={`day-card ${isRest ? 'workout-rest' : ''} ${session.adjusted ? 'adjusted' : ''}`}
                >
                  <div className="day-header">
                    <span className="day-name">{session.day}</span>
                    <span className={`badge-status ${session.status}`}>{session.status}</span>
                  </div>
                  
                  <div className="day-workout">
                    <span className="workout-type">
                      {isRecoveryAdded ? 'Recovery — added' : isRest ? 'Rest Day' : session.type}
                    </span>
                    {isRest ? (
                      <span className="workout-distance">—</span>
                    ) : session.distanceOld && session.distanceOld !== session.distance ? (
                      <span className="workout-distance">
                        <span className="distance-old">{session.distanceOld}</span>
                        <span className="workout-distance-reduced">{session.distance}</span>
                      </span>
                    ) : (
                      <span className="workout-distance">{session.distance || '—'}</span>
                    )}
                  </div>

                  <div className="day-controls">
                    <select 
                      className="status-select" 
                      value={session.status}
                      onChange={(e) => handleStatusChange(session.day, e.target.value as SessionStatus)}
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="completed">Completed</option>
                      <option value="missed">Missed</option>
                      <option value="skipped-tired">Skipped (Fatigued)</option>
                    </select>
                  </div>

                  {session.adjusted && (
                    <div 
                      className="adjusted-badge" 
                      onClick={() => setModalReason(session.adjustReason || '')}
                    >
                      Adjusted
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Split Controls */}
        <div className="control-panel-split">
          
          {/* Preset Simulators */}
          <section className="card-glass simulation-card">
            <h3>Preset Scenario Simulator</h3>
            <p className="section-desc">Test the core rules of the adaptation engine using the presets below, or manually toggle day statuses above.</p>
            
            <div className="preset-buttons">
              <button 
                onClick={triggerScenarioA} 
                className={`btn btn-preset ${activePreset === 'scenario-a' ? 'active' : ''}`}
              >
                <span className="preset-badge badge-scenario-a">Scenario A</span>
                <div className="preset-content">
                  <strong>Single Fatigue Skip</strong>
                  <span>Wednesday Interval skipped-tired &rarr; Sat Long Run eases one tier.</span>
                </div>
              </button>

              <button 
                onClick={triggerScenarioB} 
                className={`btn btn-preset ${activePreset === 'scenario-b' ? 'active' : ''}`}
              >
                <span className="preset-badge badge-scenario-b">Scenario B</span>
                <div className="preset-content">
                  <strong>Consecutive Fatigue Skips</strong>
                  <span>2 skips-tired &rarr; Extra Rest day inserted & weekly volume cut ~15%.</span>
                </div>
              </button>

              <button 
                onClick={triggerScenarioC} 
                className={`btn btn-preset ${activePreset === 'scenario-c' ? 'active' : ''}`}
              >
                <span className="preset-badge badge-scenario-miss">Scenario C</span>
                <div className="preset-content">
                  <strong>Standard Missed Session</strong>
                  <span>Monday marked missed &rarr; No changes (don't over-react to scheduling gaps).</span>
                </div>
              </button>
            </div>
          </section>

          {/* Engine Feedback Explainer */}
          <section className="card-glass explainer-card">
            <div className="explainer-header">
              <h3>Engine Decision & Feedback</h3>
              <span className={`status-indicator ${isAdjusted ? 'adjusted' : ''}`}>
                {isAdjusted ? "Plan Adapted" : "No Adjustments"}
              </span>
            </div>
            {isAdjusted ? (
              <div className="explainer-content">
                <div className="explainer-reason">
                  <p>"{adjustedSessions[0].adjustReason}"</p>
                </div>
                <div className="explainer-science">
                  <h5>Sports Science Recommendation</h5>
                  <p>Your plan was automatically rebalanced. Easing high intensity sessions or adding rest slots after fatigue prevents chronic overtraining, keeps injuries at bay, and guarantees you stay on-plan over the long term.</p>
                </div>
              </div>
            ) : (
              <div className="explainer-content empty-state">
                <div className="empty-icon">💡</div>
                <p>Select a session or trigger a scenario to view real-time plan adaptation logs and sports-science reasoning.</p>
              </div>
            )}
          </section>
        </div>

        {/* Sidebar Logic Rules */}
        <section className="card-glass rules-card">
          <h3>Adaptation Engine Logic Rules</h3>
          <ul className="rules-list">
            <li>
              <div className="rule-title"><span className="rule-icon warning">⚠️</span> 1 Missed Session</div>
              <p className="rule-desc">No changes. Scheduling gaps happen. Don't over-react or stress the athlete.</p>
            </li>
            <li>
              <div className="rule-title"><span className="rule-icon danger">🔥</span> 1 Skipped-Tired Session</div>
              <p className="rule-desc">Lower intensity of the next hard session (Interval/Long Run) by one tier (to Easy Run).</p>
            </li>
            <li>
              <div className="rule-title"><span className="rule-icon critical">🛑</span> 2 Skipped-Tired Sessions</div>
              <p className="rule-desc">Insert/convert nearest workout after second skip into an explicit "Recovery — added" Rest day, and cut remaining workout volume by 15%.</p>
            </li>
            <li>
              <div className="rule-title"><span className="rule-icon success">🛡️</span> Golden Rule</div>
              <p className="rule-desc">Never increase volume or intensity to "compensate" for missed sessions. Compounding stress leads to abandonment.</p>
            </li>
          </ul>
        </section>

      </main>

      {/* Footer */}
      <footer className="app-footer">
        <p>&copy; 2026 aitrainingplan.app. Built for the Core Adaptation Engine 25-Min Demo.</p>
      </footer>

      {/* Modal Detailed Popover */}
      {modalReason !== null && (
        <div className="modal-overlay active" onClick={() => setModalReason(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h4>Session Adaptation Details</h4>
              <button className="modal-close-btn" onClick={() => setModalReason(null)}>&times;</button>
            </div>
            <div className="modal-body">
              <div className="adaptation-reason-highlight">
                <p>{modalReason}</p>
              </div>
              <div className="modal-science-explainer">
                <h5>Sports Science Justification</h5>
                <p>Adaptive adjustments prevent physical overreaching and burnout. Reducing intensity or inserting rest in response to fatigue preserves the overall training plan integrity rather than forcing recovery-compromising volume.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
