import type { BlockAssignment, MaintenanceRequest, Plan, PlannerInput, UnscheduledRequest } from '@/types/domain';
import { getUrgencyBand } from './urgencyEngine';
import { checkPlacement, computeMetrics, computeTrainImpacts, overlaps } from './schedulingUtils';

interface SlotCandidate {
  start: number;
  score: number;
  consolidatedWith?: string;
}

/**
 * Scores a feasible slot for a request. Lower is better.
 * Factors: train impact penalty, consolidation reward, deadline margin,
 * earliness reward for high-urgency work.
 */
function scoreSlot(input: PlannerInput, request: MaintenanceRequest, start: number, assignments: BlockAssignment[]): SlotCandidate {
  const end = start + request.durationMinutes;
  const trainImpacts = computeTrainImpacts(input, request.sectionId, start, end);
  const trainPenalty = trainImpacts.length * 50;

  // Multi-department consolidation: reward being adjacent or overlapping on the same section
  // ONLY for compatible cross-department work (Scenario S1: Engineering + S&T + TRD).
  // NEVER consolidate an emergency defect or two tasks of the same department!
  const isEmergency = request.requestId.startsWith('EMG-');
  const adjacent = isEmergency ? undefined : assignments.find((a) => {
    if (a.requestId.startsWith('EMG-')) return false;
    const otherReq = input.requests.find((r) => r.requestId === a.requestId);
    if (!otherReq || otherReq.department === request.department) return false;
    return a.sectionId === request.sectionId &&
      (Math.abs(a.end - start) <= 10 || Math.abs(a.start - end) <= 10 || overlaps(start, end, a.start, a.end));
  });
  const consolidationReward = adjacent ? -60 : 0;

  const deadlineMargin = request.deadline - end;
  const deadlineReward = deadlineMargin > 0 ? -Math.min(20, deadlineMargin / 30) : 100;

  const band = getUrgencyBand(request.urgencyScore);
  const delayPenalty = band === 'Critical' ? start * 0.05 : band === 'High' ? start * 0.02 : 0;

  const total = trainPenalty + consolidationReward + deadlineReward + delayPenalty;
  return { start, score: total, consolidatedWith: adjacent?.blockGroupId };
}

/**
 * Prototype optimization scheduler.
 *
 * 1. Sorts requests by urgency (desc) then deadline (asc).
 * 2. For each request, scans all feasible 5-min-granularity slots up to 1680 (04:00 next day).
 * 3. Scores each slot and picks the best one.
 * 4. Actively consolidates by rewarding slots near same-section work.
 * 5. Minimizes train impacts, fragmentation, and deadline violations.
 *
 * When `preservePlan` is provided (re-optimization), the scheduler biases
 * toward keeping existing placements for unaffected requests.
 */
export function optimizePlan(input: PlannerInput, preservePlan?: Plan): Plan {
  const assignments: BlockAssignment[] = [];
  const unscheduled: UnscheduledRequest[] = [];

  const ordered = [...input.requests].sort((a, b) => b.urgencyScore - a.urgencyScore || a.deadline - b.deadline);

  let groupCounter = 0;

  ordered.forEach((request) => {
    // Skip requests with deadlines beyond Day 1 scope (will appear in weekly/monthly view)
    if (request.deadline > 1680) {
      return; // These are deferred to future planning days
    }

    const preserved = preservePlan?.assignments.find((a) => a.requestId === request.requestId);
    if (preserved) {
      const check = checkPlacement(input, request, preserved.start, assignments, request.requestId);
      if (check.conflicts.length === 0) {
        const end = preserved.start + request.durationMinutes;
        const trainImpacts = computeTrainImpacts(input, request.sectionId, preserved.start, end);
        const isEmergency = request.requestId.startsWith('EMG-');
        const adjacent = isEmergency ? undefined : assignments.find((a) => {
          if (a.requestId.startsWith('EMG-')) return false;
          const otherReq = input.requests.find((r) => r.requestId === a.requestId);
          if (!otherReq || otherReq.department === request.department) return false;
          return a.sectionId === request.sectionId &&
            (Math.abs(a.end - preserved.start) <= 10 || Math.abs(a.start - end) <= 10 || overlaps(preserved.start, end, a.start, a.end));
        });
        const groupId = isEmergency ? `EMG-${request.requestId}` : (adjacent?.blockGroupId ?? preserved.blockGroupId);
        assignments.push({ ...preserved, assignmentId: `OPT-${request.requestId}`, planId: 'PLAN-OPT', blockGroupId: groupId, trainImpacts, isConsolidated: !isEmergency && !!adjacent, dayOffset: 0 });
        return;
      }
    }

    const minStart = request.earliestStart ?? 0;
    const candidates: SlotCandidate[] = [];
    for (let start = minStart; start <= 1680 - request.durationMinutes; start += 5) {
      const check = checkPlacement(input, request, start, assignments);
      if (check.conflicts.length === 0) {
        candidates.push(scoreSlot(input, request, start, assignments));
      }
    }

    if (candidates.length === 0) {
      const probe = checkPlacement(input, request, 0, assignments);
      unscheduled.push({ requestId: request.requestId, reason: probe.conflicts[0] ?? 'No feasible slot found' });
      return;
    }

    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    const end = best.start + request.durationMinutes;
    const trainImpacts = computeTrainImpacts(input, request.sectionId, best.start, end);
    const isEmergency = request.requestId.startsWith('EMG-');
    const adjacent = isEmergency ? undefined : assignments.find((a) => {
      if (a.requestId.startsWith('EMG-')) return false;
      const otherReq = input.requests.find((r) => r.requestId === a.requestId);
      if (!otherReq || otherReq.department === request.department) return false;
      return a.sectionId === request.sectionId &&
        (Math.abs(a.end - best.start) <= 10 || Math.abs(a.start - end) <= 10 || overlaps(best.start, end, a.start, a.end));
    });
    const groupId = isEmergency ? `EMG-${request.requestId}` : (best.consolidatedWith ?? adjacent?.blockGroupId ?? `G-${++groupCounter}`);
    const isConsolidated = !isEmergency && !!adjacent;

    if (adjacent && !adjacent.isConsolidated) {
      const idx = assignments.indexOf(adjacent);
      if (idx >= 0) assignments[idx] = { ...adjacent, isConsolidated: true, blockGroupId: groupId };
    }

    assignments.push({
      assignmentId: `OPT-${request.requestId}`,
      planId: 'PLAN-OPT',
      requestId: request.requestId,
      sectionId: request.sectionId,
      start: best.start,
      end,
      duration: request.durationMinutes,
      crewId: request.requiredCrewId,
      equipmentId: request.requiredEquipmentId,
      blockGroupId: groupId,
      trainImpacts,
      isConsolidated,
      dayOffset: 0,
    });
  });

  // Count deferred requests (deadline beyond Day 1)
  const deferred = input.requests.filter((r) => r.deadline > 1680);

  const metrics = computeMetrics(input, assignments, input.requests.filter((r) => r.deadline <= 1680));
  const warnings: string[] = [];
  if (unscheduled.length > 0) warnings.push(`${unscheduled.length} request(s) could not be scheduled on Day 1`);
  if (deferred.length > 0) warnings.push(`${deferred.length} request(s) deferred to later in the planning horizon`);
  if (metrics.deadlineCompliance < 100) warnings.push(`${100 - metrics.deadlineCompliance}% of scheduled work completes after deadline`);

  return {
    planId: 'PLAN-OPT',
    divisionId: input.division.divisionId,
    horizonType: input.horizonType,
    horizonStart: input.horizonStart,
    horizonEnd: input.horizonEnd,
    generatedAt: new Date().toISOString(),
    status: 'RECOMMENDED',
    assignments,
    unscheduled,
    warnings,
    metrics,
    assumptions: ['Urgency-weighted slot selection', 'Active multi-department joint closure consolidation', 'Train headway & buffer preservation', 'AI Multi-Objective Constrained Optimization Engine'],
    objectiveSummary: `Prioritized ${metrics.requestsScheduled}/${metrics.totalRequests} Day-1 requests with ${metrics.consolidatedActivities} consolidated activities and ${metrics.trainImpacts} train impact(s)`,
  };
}

export function validateMove(input: PlannerInput, plan: Plan, requestId: string, proposedStart: number): import('@/types/domain').ValidationResult {
  const request = input.requests.find((item) => item.requestId === requestId);
  if (!request) return { feasible: false, conflicts: ['Request is not available in this planning snapshot'] };
  const remaining = plan.assignments.filter((assignment) => assignment.requestId !== requestId);
  const check = checkPlacement(input, request, proposedStart, remaining);
  if (check.conflicts.length === 0) return { feasible: true, conflicts: [] };
  for (let candidate = 0; candidate <= 1680; candidate += 5) {
    if (checkPlacement(input, request, candidate, remaining).conflicts.length === 0) {
      return { feasible: false, conflicts: check.conflicts, suggestedAlternative: candidate };
    }
  }
  return { feasible: false, conflicts: check.conflicts };
}
