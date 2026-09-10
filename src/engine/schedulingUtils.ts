import type { BlockAssignment, MaintenanceRequest, PlannerInput } from '@/types/domain';

export const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b;
export const insideWindow = (start: number, end: number, windows: Array<[number, number]>) => windows.some(([a, b]) => start >= a && end <= b);

export interface PlacementConflicts {
  conflicts: string[];
  trainConflictId?: string;
}

/**
 * Checks whether a request can be placed at `start` given the current assignments.
 * Returns a structured conflict list — never throws.
 */
export function checkPlacement(input: PlannerInput, request: MaintenanceRequest, start: number, assignments: BlockAssignment[], ignoreRequestId?: string): PlacementConflicts {
  const end = start + request.durationMinutes;
  const conflicts: string[] = [];
  let trainConflictId: string | undefined;

  if (end > 1680) conflicts.push('Block would extend past the overnight planning window');
  if (end > request.deadline) conflicts.push('Would violate the maintenance deadline');
  if (request.earliestStart !== undefined && start < request.earliestStart) conflicts.push('Block cannot start before defect report time');

  const sectionAssignments = assignments.filter((a) => a.sectionId === request.sectionId && a.requestId !== ignoreRequestId);
  const sameDeptOverlap = sectionAssignments.some((a) => {
    const otherReq = input.requests.find((r) => r.requestId === a.requestId);
    return otherReq?.department === request.department && overlaps(start, end, a.start, a.end);
  });
  if (sameDeptOverlap) conflicts.push('Another maintenance activity of the same department occupies this section');

  const trainConflict = input.trains.find((train) => train.sectionId === request.sectionId && overlaps(start, end, train.entryTime, train.exitTime));
  if (trainConflict) {
    conflicts.push(`Train ${trainConflict.trainId} occupies ${input.sections.find((section) => section.sectionId === request.sectionId)?.name}`);
    trainConflictId = trainConflict.trainId;
  }

  // Existing approved blocks block the section for the same department, but allow shadow blocks for different departments
  const existingConflict = input.existingBlocks.some((block) => {
    const isSameSection = block.sectionId === request.sectionId;
    const isSameDept = block.departments.some((d) => d === request.department);
    return isSameSection && isSameDept && overlaps(start, end, block.startTime, block.endTime);
  });
  if (existingConflict) {
    conflicts.push('Existing approved block is already reserved for this department');
  }

  const crew = input.crews.find((item) => item.crewId === request.requiredCrewId);
  if (!crew || !insideWindow(start, end, crew.availabilityWindows)) conflicts.push('Required crew is not available in this window');
  if (assignments.some((a) => a.crewId === request.requiredCrewId && a.requestId !== ignoreRequestId && overlaps(start, end, a.start, a.end))) conflicts.push('Required crew is already assigned');

  const equipment = input.equipment.find((item) => item.equipmentId === request.requiredEquipmentId);
  if (!equipment || !insideWindow(start, end, equipment.availabilityWindows)) conflicts.push('Required equipment is not available in this window');
  if (assignments.some((a) => a.equipmentId === request.requiredEquipmentId && a.requestId !== ignoreRequestId && overlaps(start, end, a.start, a.end))) conflicts.push('Required equipment is already assigned');

  return { conflicts, trainConflictId };
}

export function findFeasibleStart(input: PlannerInput, request: MaintenanceRequest, assignments: BlockAssignment[], preferred: number, ignoreRequestId?: string): number | undefined {
  const candidates = Array.from({ length: 1680 - request.durationMinutes + 1 }, (_, i) => i);
  candidates.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  return candidates.find((candidate) => checkPlacement(input, request, candidate, assignments, ignoreRequestId).conflicts.length === 0);
}

export function computeTrainImpacts(input: PlannerInput, sectionId: string, start: number, end: number): string[] {
  return input.trains
    .filter((train) => train.sectionId === sectionId && overlaps(start - 15, end + 15, train.entryTime, train.exitTime))
    .map((train) => train.trainId);
}

export function computeMetrics(input: PlannerInput, assignments: BlockAssignment[], requests: MaintenanceRequest[]) {
  const groups = new Set(assignments.map((a) => a.blockGroupId));
  const trainImpactSet = new Set(assignments.flatMap((a) => a.trainImpacts));
  const deadlineMet = assignments.filter((a) => { const r = requests.find((item) => item.requestId === a.requestId); return !!r && a.end <= r.deadline; }).length;
  const deadlineCompliance = assignments.length ? Math.round((deadlineMet / assignments.length) * 100) : 0;
  const consolidatedActivities = assignments.filter((a) => a.isConsolidated).length;
  const totalResourceMinutes = input.crews.reduce((sum, crew) => sum + crew.availabilityWindows.reduce((s, [a, b]) => s + (b - a), 0), 0) + input.equipment.reduce((sum, eq) => sum + eq.availabilityWindows.reduce((s, [a, b]) => s + (b - a), 0), 0);
  const usedResourceMinutes = assignments.reduce((sum, a) => sum + a.duration, 0);
  const resourceUtilization = totalResourceMinutes > 0 ? Math.round((usedResourceMinutes / totalResourceMinutes) * 100) : 0;
  return {
    trainImpacts: trainImpactSet.size,
    blockEvents: groups.size,
    totalBlockMinutes: assignments.reduce((sum, a) => sum + a.duration, 0),
    requestsScheduled: assignments.length,
    totalRequests: requests.length,
    deadlineCompliance,
    consolidatedActivities,
    resourceUtilization,
  };
}
