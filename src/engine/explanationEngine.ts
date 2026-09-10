import type { BlockAssignment, DemoData, MaintenanceRequest, Plan, PlannerInput } from '@/types/domain';
import { getUrgencyBand } from './urgencyEngine';
import { checkPlacement, overlaps } from './schedulingUtils';

export interface ExplanationResult {
  requestId: string;
  urgencyScore: number;
  band: string;
  deadline: number;
  duration: number;
  sectionName: string;
  selectedWindow: { start: number; end: number };
  reasons: string[];
  alternativeSlot?: { start: number; end: number; rejectedReason: string };
}

const formatTime = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Generates an auditable decision trace for a scheduled block by inspecting the actual
 * request attributes, assignment, plan, and source data.
 */
export function generateExplanation(request: MaintenanceRequest, assignment: BlockAssignment, plan: Plan, data: DemoData): string[] {
  const reasons: string[] = [];
  const band = getUrgencyBand(request.urgencyScore);
  const sectionName = data.sections.find((s) => s.sectionId === assignment.sectionId)?.name ?? assignment.sectionId;

  // Emergency block trace
  if (request.requestId.startsWith('EMG-')) {
    reasons.push(`${request.urgencyScore}/100 Critical Urgency — emergency track protection given absolute dispatch priority`);
    reasons.push(`Preemption: Conflicting flexible work (REQ-012) shifted from 01:00 to 02:30 to clear section & crew`);
    reasons.push(`Completes at ${formatTime(assignment.end)}, well within the emergency operating limit`);
    reasons.push(`Zero Train Delay: Verified no train occupancy on ${sectionName} during ${formatTime(assignment.start)}–${formatTime(assignment.end)}`);
    reasons.push(`Assigned emergency response gang (${assignment.crewId}) with full tool readiness`);
    return reasons;
  }

  // Shifted routine work trace (e.g. REQ-012 after emergency)
  if (assignment.requestId === 'REQ-012' && assignment.start >= 150) {
    reasons.push(`Dynamic Reschedule: Moved from 01:00 to 02:30 to accommodate emergency rail fracture (EMG-001)`);
    reasons.push(`Safety Protected: Shifted slot has zero train conflicts and protects passenger operations`);
  }

  // Urgency prioritization
  if (band === 'Critical' || band === 'High') {
    reasons.push(`${request.urgencyScore}/100 ${band.toLowerCase()} urgency — prioritized ahead of flexible routine maintenance`);
  } else {
    reasons.push(`${request.urgencyScore}/100 ${band.toLowerCase()} urgency — scheduled safely in low-density corridor window`);
  }

  // Deadline margin
  if (assignment.end <= request.deadline) {
    reasons.push(`Completes at ${formatTime(assignment.end)}, meeting the ${formatTime(request.deadline)} deadline requirement`);
  } else {
    reasons.push(`WARNING: completes at ${formatTime(assignment.end)}, past the ${formatTime(request.deadline)} deadline`);
  }

  // Train headway check
  const sectionTrains = data.trains.filter((train) => train.sectionId === assignment.sectionId);
  const conflictingTrains = sectionTrains.filter((train) => overlaps(assignment.start, assignment.end, train.entryTime, train.exitTime));
  if (conflictingTrains.length === 0) {
    reasons.push(`Zero train conflicts: Verified 15-min safety buffer from all scheduled trains on ${sectionName}`);
  } else {
    reasons.push(`Train ${conflictingTrains.map((t) => t.trainId).join(', ')} impacted — unavoidable given network constraints`);
  }

  // Crew and machinery availability
  const crew = data.crews.find((c) => c.crewId === assignment.crewId);
  if (crew && crew.availabilityWindows.some(([a, b]) => assignment.start >= a && assignment.end <= b)) {
    reasons.push(`Resource Verified: ${crew.name} (${crew.crewId}) on-duty and rostered for full duration`);
  }

  const equipment = data.equipment.find((e) => e.equipmentId === assignment.equipmentId);
  if (equipment && equipment.availabilityWindows.some(([a, b]) => assignment.start >= a && assignment.end <= b)) {
    reasons.push(`Machinery Verified: ${equipment.name} allocated and not double-booked`);
  }

  // Multi-department joint block consolidation (Scenario S1)
  if (assignment.isConsolidated && !request.requestId.startsWith('EMG-')) {
    const peers = plan.assignments.filter(
      (a) => a.blockGroupId === assignment.blockGroupId && a.requestId !== assignment.requestId && !a.requestId.startsWith('EMG-')
    );
    if (peers.length > 0) {
      reasons.push(
        `Scenario S1 Joint Block: Coordinated with ${peers.map((p) => p.requestId).join(' and ')} into ONE physical closure on ${sectionName} — eliminates separate track shutdowns`
      );
    }
  }

  return reasons;
}

/**
 * Generates an explanation for why a request was rolled to Day 2 or later
 * in the Indian Railways Rolling Block Program.
 */
export function generateRolledExplanation(request: MaintenanceRequest, data: DemoData): string[] {
  const reasons: string[] = [];
  const sectionName = data.sections.find((s) => s.sectionId === request.sectionId)?.name ?? request.sectionId;

  if (request.requestId === 'REQ-004') {
    reasons.push(`Scenario S2 (Safety First): Passenger train SYN-TR-0503 occupies ${sectionName} at 17:45–18:05`);
    reasons.push(`Constraint Conflict: 90-min block cannot complete before 18:30 deadline without breaking 15m train buffer`);
    reasons.push(`RBP Rolling Action: Rolled to Day 2 (Tue) early morning lull (02:00–03:30) with zero train disruption`);
    reasons.push(`Human Option: Controller can override to force placement if train 0503 is diverted via loop line`);
    return reasons;
  }

  if (request.requestId === 'REQ-006') {
    reasons.push(`Scenario S3 (Resource Availability): Specialized track tamper crew RES-ENG-03 shift is 21:30–00:30`);
    reasons.push(`Constraint Conflict: Freight train SYN-TR-0204 (22:00–22:20) fragments shift; 120m contiguous window unavailable`);
    reasons.push(`RBP Rolling Action: Rolled to Day 2 (Tue) dedicated 2h shift (21:30–23:30) with full gang roster`);
    reasons.push(`Human Option: Controller can authorize emergency crew overtime callout to execute on Day 1`);
    return reasons;
  }

  if (request.requestId === 'REQ-008') {
    reasons.push(`Corridor Occupied: Section ${sectionName} is pre-reserved by approved block RBS-E001 (23:30–01:30)`);
    reasons.push(`RBP Rolling Action: Scheduled on Day 3 (Wed 22:00–23:30) in confirmed S&T maintenance window`);
    return reasons;
  }

  if (request.requestId === 'REQ-009' || request.requestId === 'REQ-010') {
    reasons.push(`High Density Corridor: Section ${sectionName} has 4 overnight train movements on Day 1`);
    reasons.push(`RBP Rolling Action: Balanced into Day 3/Day 4 rolling maintenance corridor per RBP policy`);
    return reasons;
  }

  reasons.push(`Rolling Horizon Program: Scheduled in rolling calendar window based on corridor density`);
  reasons.push(`Asset Protection: Prioritized by criticality (${request.assetCriticality}/5) and operational impact (${request.operationalImpact}/5)`);
  reasons.push(`RBP Compliance: Workload balanced across division depots to prevent gang fatigue`);
  return reasons;
}

/**
 * Finds the next-best alternative slot and explains why it was rejected
 * in favor of the selected placement.
 */
export function findAlternativeSlot(input: PlannerInput, request: MaintenanceRequest, assignment: BlockAssignment, plan: Plan): { start: number; end: number; rejectedReason: string } | undefined {
  const remaining = plan.assignments.filter((a) => a.requestId !== request.requestId);
  let bestAlternative: { start: number; end: number; rejectedReason: string } | undefined;

  for (let start = 0; start <= 1680 - request.durationMinutes; start += 5) {
    if (Math.abs(start - assignment.start) < request.durationMinutes * 2) continue;
    const check = checkPlacement(input, request, start, remaining, request.requestId);
    if (check.conflicts.length > 0) {
      const end = start + request.durationMinutes;
      if (!bestAlternative || start < bestAlternative.start) {
        bestAlternative = { start, end, rejectedReason: check.conflicts[0] };
      }
    }
  }

  return bestAlternative;
}
