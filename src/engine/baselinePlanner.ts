import type { BlockAssignment, Plan, PlannerInput, UnscheduledRequest } from '@/types/domain';
import { checkPlacement, computeMetrics, computeTrainImpacts, findFeasibleStart } from './schedulingUtils';

/**
 * Baseline planner — first-come-first-served by source order.
 * Processes requests in their ORIGINAL dataset order (not urgency-sorted),
 * placing each at the earliest feasible slot. Does NOT optimize urgency,
 * consolidation, or train impact. This produces a measurable "naive" plan
 * for comparison against BlockSaarthi's optimized output.
 */
export function generateBaselinePlan(input: PlannerInput): Plan {
  const assignments: BlockAssignment[] = [];
  const unscheduled: UnscheduledRequest[] = [];

  // Only schedule Day-1 requests (same scope as optimized plan)
  const day1Requests = input.requests.filter((r) => r.deadline <= 1680);

  day1Requests.forEach((request, index) => {
    const start = findFeasibleStart(input, request, assignments, 0);
    if (start === undefined) {
      const probe = checkPlacement(input, request, 0, assignments);
      unscheduled.push({ requestId: request.requestId, reason: probe.conflicts[0] ?? 'No feasible slot found' });
      return;
    }
    const end = start + request.durationMinutes;
    const trainImpacts = computeTrainImpacts(input, request.sectionId, start, end);
    assignments.push({
      assignmentId: `BASE-${request.requestId}`,
      planId: 'PLAN-BASE',
      requestId: request.requestId,
      sectionId: request.sectionId,
      start,
      end,
      duration: request.durationMinutes,
      crewId: request.requiredCrewId,
      equipmentId: request.requiredEquipmentId,
      blockGroupId: `B-${index + 1}`,
      trainImpacts,
      isConsolidated: false,
      dayOffset: 0,
    });
  });

  const metrics = computeMetrics(input, assignments, day1Requests);
  return {
    planId: 'PLAN-BASE',
    divisionId: input.division.divisionId,
    horizonType: input.horizonType,
    horizonStart: input.horizonStart,
    horizonEnd: input.horizonEnd,
    generatedAt: new Date().toISOString(),
    status: 'RECOMMENDED',
    assignments,
    unscheduled,
    metrics,
    warnings: unscheduled.length > 0 ? [`${unscheduled.length} request(s) could not be scheduled in baseline`] : [],
    assumptions: ['First-come-first-served by source order', 'No urgency-based reordering', 'No active consolidation'],
    objectiveSummary: 'Naive sequential placement without optimization',
  };
}
