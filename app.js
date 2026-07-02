// ==========================================================================
// Seed Data & State Management
// ==========================================================================

const SEED_PLAN = [
  { day: "Mon", type: "Easy Run", distance: "6K", status: "upcoming", adjusted: false },
  { day: "Tue", type: "Rest", status: "upcoming", adjusted: false },
  { day: "Wed", type: "Interval", distance: "8K", status: "upcoming", adjusted: false },
  { day: "Thu", type: "Easy Run", distance: "6K", status: "upcoming", adjusted: false },
  { day: "Fri", type: "Rest", status: "upcoming", adjusted: false },
  { day: "Sat", type: "Long Run", distance: "16K", status: "upcoming", adjusted: false },
  { day: "Sun", type: "Rest", status: "upcoming", adjusted: false }
];

// Current working plan (state)
let currentPlan = JSON.parse(JSON.stringify(SEED_PLAN));

// Map days to array indices for easy lookup
const DAY_MAP = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Helper to parse distance strings like "16K" or "8.5K" to floating numbers
function parseDistance(distStr) {
  if (!distStr) return 0;
  return parseFloat(distStr.replace(/[kK]/g, ''));
}

// Helper to format numbers back to distance strings
function formatDistance(num) {
  if (num % 1 === 0) {
    return `${num}K`;
  }
  return `${num.toFixed(1)}K`;
}

// ==========================================================================
// Core Adaptation Engine: rebalancePlan
// ==========================================================================
function rebalancePlan(plan) {
  // 1. Reset all adjustments and restore original types/distances from SEED_PLAN
  // while preserving the user-updated statuses.
  plan.forEach((session, index) => {
    const seed = SEED_PLAN[index];
    session.type = seed.type;
    session.distance = seed.distance;
    session.adjusted = false;
    delete session.adjustReason;
  });

  // 2. Analyze status of sessions
  const skippedTiredSessions = plan.filter(s => s.status === "skipped-tired");
  const skippedTiredCount = skippedTiredSessions.length;

  if (skippedTiredCount === 0) {
    // No fatigue skips, no changes needed
    return plan;
  }

  if (skippedTiredCount === 1) {
    // RULE: 1 skipped-tired -> lower intensity of the next high-intensity session one tier
    // (Long Run -> Easy Run; Interval -> Easy Run)
    const skipSession = skippedTiredSessions[0];
    const skipIndex = DAY_MAP[skipSession.day];

    // Find the next session after the skip index that is high-intensity (Interval or Long Run)
    let targetSession = null;
    for (let i = skipIndex + 1; i < plan.length; i++) {
      if (plan[i].type === "Interval" || plan[i].type === "Long Run") {
        targetSession = plan[i];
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
    // RULE: 2 skipped-tired in the same week -> insert/convert one additional Rest day
    // nearest the next hard session, and reduce total remaining weekly distance ~15%
    
    // Sort skips by day to find the second skip
    const sortedSkips = [...skippedTiredSessions].sort((a, b) => DAY_MAP[a.day] - DAY_MAP[b.day]);
    const secondSkipIndex = DAY_MAP[sortedSkips[1].day];

    // Find the next workout session (type !== "Rest") after the second skip to convert to Rest (Recovery)
    let restInsertIndex = -1;
    for (let i = secondSkipIndex + 1; i < plan.length; i++) {
      if (plan[i].type !== "Rest") {
        restInsertIndex = i;
        break;
      }
    }

    // Convert to Rest if found
    if (restInsertIndex !== -1) {
      const targetSession = plan[restInsertIndex];
      targetSession.type = "Rest";
      targetSession.distance = undefined;
      targetSession.adjusted = true;
      targetSession.adjustReason = "Extra recovery added and volume reduced — two hard sessions skipped this week.";
    }

    // Reduce remaining active workout sessions' distance by 15%
    for (let i = secondSkipIndex + 1; i < plan.length; i++) {
      // Don't reduce the one we just converted to Rest
      if (i === restInsertIndex) continue;
      
      const session = plan[i];
      if (session.type !== "Rest" && session.distance) {
        const origDistance = parseDistance(session.distance);
        const newDistance = Math.round(origDistance * 0.85 * 10) / 10; // Round to 1 decimal place
        
        session.distanceOld = session.distance; // Store to show diff in UI
        session.distance = formatDistance(newDistance);
        session.adjusted = true;
        session.adjustReason = "Extra recovery added and volume reduced — two hard sessions skipped this week.";
      }
    }
  }

  // 1 missed -> no change (missed !== unable; don't over-react to a scheduling gap)
  // This is handled by default since we only react to "skipped-tired".

  return plan;
}

// ==========================================================================
// Metrics Calculation
// ==========================================================================
function updateMetrics() {
  // 1. Adherence Rate: (Completed Workouts / Total Workouts) * 100
  // Note: Rest days are skipped in this calculation as they are not active training sessions.
  const workouts = currentPlan.filter(s => s.type !== "Rest" || s.status === "completed" || s.status === "missed" || s.status === "skipped-tired");
  
  // Let's look at all sessions that are not originally Rest (to keep baseline consistent)
  const activeWorkouts = currentPlan.filter((s, idx) => SEED_PLAN[idx].type !== "Rest");
  const totalWorkoutsCount = activeWorkouts.length;
  const completedCount = activeWorkouts.filter(s => s.status === "completed").length;

  const adherence = totalWorkoutsCount > 0 ? Math.round((completedCount / totalWorkoutsCount) * 100) : 100;
  
  const adherenceEl = document.getElementById("metric-adherence");
  const adherenceBarEl = document.getElementById("metric-adherence-bar");
  
  adherenceEl.textContent = `${adherence}%`;
  adherenceBarEl.style.width = `${adherence}%`;
  
  // Style adherence color based on health
  if (adherence >= 85) {
    adherenceEl.className = "metric-value text-success";
    adherenceBarEl.style.backgroundColor = "var(--color-success)";
  } else if (adherence >= 60) {
    adherenceEl.className = "metric-value text-warning";
    adherenceBarEl.style.backgroundColor = "var(--color-warning)";
  } else {
    adherenceEl.className = "metric-value text-danger";
    adherenceBarEl.style.backgroundColor = "var(--color-danger)";
  }

  // 2. Volume calculation (Total km)
  let currentVolume = 0;
  let originalVolume = 0;

  currentPlan.forEach((s, idx) => {
    if (s.distance) {
      currentVolume += parseDistance(s.distance);
    }
    const seed = SEED_PLAN[idx];
    if (seed.distance) {
      originalVolume += parseDistance(seed.distance);
    }
  });

  document.getElementById("metric-volume").textContent = `${currentVolume.toFixed(1)} km`;
  document.getElementById("metric-original-volume").textContent = `Original: ${originalVolume} km`;
}

// ==========================================================================
// UI Rendering
// ==========================================================================
function renderCalendar() {
  const grid = document.getElementById("calendar-grid");
  grid.innerHTML = "";

  currentPlan.forEach((session, index) => {
    const isRest = session.type === "Rest";
    
    // Create card element
    const card = document.createElement("div");
    card.className = `day-card ${isRest ? 'workout-rest' : ''} ${session.adjusted ? 'adjusted' : ''}`;
    card.setAttribute("data-day", session.day);

    // Build card HTML
    let cardHTML = `
      <div class="day-header">
        <span class="day-name">${session.day}</span>
        <span class="badge-status ${session.status}">${session.status}</span>
      </div>
      <div class="day-workout">
    `;

    // Render type and distance
    if (isRest) {
      // Check if it was originally a Rest day or converted in Scenario B
      const isRecoveryAdded = SEED_PLAN[index].type !== "Rest";
      cardHTML += `
        <span class="workout-type">${isRecoveryAdded ? 'Recovery — added' : 'Rest Day'}</span>
        <span class="workout-distance">—</span>
      `;
    } else {
      cardHTML += `
        <span class="workout-type">${session.type}</span>
      `;
      if (session.distanceOld && session.distanceOld !== session.distance) {
        cardHTML += `
          <span class="workout-distance">
            <span class="distance-old">${session.distanceOld}</span>
            <span class="workout-distance-reduced">${session.distance}</span>
          </span>
        `;
      } else {
        cardHTML += `
          <span class="workout-distance">${session.distance || '—'}</span>
        `;
      }
    }

    cardHTML += `
      </div>
      <div class="day-controls">
        <select class="status-select" data-day="${session.day}">
          <option value="upcoming" ${session.status === 'upcoming' ? 'selected' : ''}>Upcoming</option>
          <option value="completed" ${session.status === 'completed' ? 'selected' : ''}>Completed</option>
          <option value="missed" ${session.status === 'missed' ? 'selected' : ''}>Missed</option>
          <option value="skipped-tired" ${session.status === 'skipped-tired' ? 'selected' : ''}>Skipped (Fatigued)</option>
        </select>
      </div>
    `;

    // Add adjusted badge if applicable
    if (session.adjusted) {
      cardHTML += `
        <div class="adjusted-badge" onclick="showAdjustmentModal('${session.day}')">
          Adjusted
        </div>
      `;
    }

    card.innerHTML = cardHTML;
    grid.appendChild(card);
  });

  // Re-attach select event listeners
  document.querySelectorAll(".status-select").forEach(select => {
    select.addEventListener("change", (e) => {
      const day = e.target.getAttribute("data-day");
      const newStatus = e.target.value;
      handleStatusChange(day, newStatus);
    });
  });

  // Update dynamic explainer
  updateExplainerPanel();
}

function updateExplainerPanel() {
  const adjustedSessions = currentPlan.filter(s => s.adjusted);
  const explainerContent = document.getElementById("explainer-content");
  const adaptationStatus = document.getElementById("adaptation-status");

  if (adjustedSessions.length > 0) {
    adaptationStatus.textContent = "Plan Adapted";
    adaptationStatus.className = "status-indicator adjusted";

    // Take the reason from the first adjusted session for the highlights panel
    const firstAdjusted = adjustedSessions[0];
    
    explainerContent.className = "explainer-content";
    explainerContent.innerHTML = `
      <div class="explainer-reason">
        <p>"${firstAdjusted.adjustReason}"</p>
      </div>
      <div class="explainer-science">
        <h5>Sports Science Recommendation</h5>
        <p>Your plan was automatically rebalanced. Easing high intensity sessions or adding rest slots after fatigue prevents chronic overtraining, keeps injuries at bay, and guarantees you stay on-plan over the long term.</p>
      </div>
    `;
  } else {
    adaptationStatus.textContent = "No Adjustments";
    adaptationStatus.className = "status-indicator";

    explainerContent.className = "explainer-content empty-state";
    explainerContent.innerHTML = `
      <div class="empty-icon">💡</div>
      <p>Select a session or trigger a scenario to view real-time plan adaptation logs and sports-science reasoning.</p>
    `;
  }
}

// ==========================================================================
// Modal Interactivity
// ==========================================================================
function showAdjustmentModal(day) {
  const session = currentPlan.find(s => s.day === day);
  if (!session || !session.adjusted) return;

  const modal = document.getElementById("reason-modal");
  const reasonText = document.getElementById("modal-reason-text");
  
  reasonText.textContent = session.adjustReason;
  modal.classList.add("active");
}

function hideAdjustmentModal() {
  const modal = document.getElementById("reason-modal");
  modal.classList.remove("active");
}

// ==========================================================================
// Interaction Event Handlers
// ==========================================================================
function handleStatusChange(day, status) {
  const sessionIndex = currentPlan.findIndex(s => s.day === day);
  if (sessionIndex !== -1) {
    currentPlan[sessionIndex].status = status;
    
    // Run adaptation engine
    currentPlan = rebalancePlan(currentPlan);
    
    // Refresh UI
    renderCalendar();
    updateMetrics();
    
    // Clear active preset buttons styling
    document.querySelectorAll(".btn-preset").forEach(btn => btn.classList.remove("active"));
  }
}

// ==========================================================================
// Preset Scenario Triggers
// ==========================================================================
function triggerPresetScenarioA() {
  // Scenario A: Wednesday Interval skipped-tired -> Saturday Long Run eased
  resetToDefault();
  
  // Set Wednesday status
  const wedSession = currentPlan.find(s => s.day === "Wed");
  wedSession.status = "skipped-tired";
  
  // Mark Monday as completed for realistic metrics
  const monSession = currentPlan.find(s => s.day === "Mon");
  monSession.status = "completed";

  // Rebalance
  currentPlan = rebalancePlan(currentPlan);
  
  // UI update
  renderCalendar();
  updateMetrics();

  // Update button active states
  setActivePresetButton("preset-scenario-a");
}

function triggerPresetScenarioB() {
  // Scenario B: Wednesday Interval and Thursday Easy Run skipped-tired
  resetToDefault();

  // Set statuses
  currentPlan.find(s => s.day === "Wed").status = "skipped-tired";
  currentPlan.find(s => s.day === "Thu").status = "skipped-tired";
  currentPlan.find(s => s.day === "Mon").status = "completed";

  // Rebalance
  currentPlan = rebalancePlan(currentPlan);

  // UI update
  renderCalendar();
  updateMetrics();

  // Update button active states
  setActivePresetButton("preset-scenario-b");
}

function triggerPresetScenarioMiss() {
  // Scenario C: Monday Easy Run is missed
  resetToDefault();

  currentPlan.find(s => s.day === "Mon").status = "missed";

  // Rebalance
  currentPlan = rebalancePlan(currentPlan);

  // UI update
  renderCalendar();
  updateMetrics();

  // Update button active states
  setActivePresetButton("preset-scenario-miss");
}

function resetToDefault() {
  currentPlan = JSON.parse(JSON.stringify(SEED_PLAN));
  currentPlan = rebalancePlan(currentPlan);
  renderCalendar();
  updateMetrics();
  document.querySelectorAll(".btn-preset").forEach(btn => btn.classList.remove("active"));
}

function setActivePresetButton(activeId) {
  document.querySelectorAll(".btn-preset").forEach(btn => {
    if (btn.id === activeId) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
}

// ==========================================================================
// Initialization
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  // Attach preset event listeners
  document.getElementById("preset-scenario-a").addEventListener("click", triggerPresetScenarioA);
  document.getElementById("preset-scenario-b").addEventListener("click", triggerPresetScenarioB);
  document.getElementById("preset-scenario-miss").addEventListener("click", triggerPresetScenarioMiss);
  document.getElementById("btn-reset").addEventListener("click", resetToDefault);

  // Modal events
  document.getElementById("modal-close").addEventListener("click", hideAdjustmentModal);
  document.getElementById("reason-modal").addEventListener("click", (e) => {
    if (e.target.id === "reason-modal") hideAdjustmentModal();
  });

  // Render initial page
  resetToDefault();
});
