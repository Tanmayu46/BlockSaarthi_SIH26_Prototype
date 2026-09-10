import type { MaintenanceRequest, UrgencyBand, UrgencyFactor, UrgencyResult } from '@/types/domain';

/**
 * Multi-factor urgency weights for AI block prioritization.
 */
export const URGENCY_WEIGHTS = {
  deadline: 0.30,
  criticality: 0.22,
  impact: 0.18,
  age: 0.14,
  failure: 0.10,
  priority: 0.06,
} as const;

export const URGENCY_BANDS: Record<UrgencyBand, number> = {
  Critical: 75,
  High: 55,
  Medium: 35,
  Low: 0,
};

export function getUrgencyBand(score: number): UrgencyBand {
  if (score >= URGENCY_BANDS.Critical) return 'Critical';
  if (score >= URGENCY_BANDS.High) return 'High';
  if (score >= URGENCY_BANDS.Medium) return 'Medium';
  return 'Low';
}

function levelLabel(value: number, high: number, mid: number): string {
  return value >= high ? 'High' : value >= mid ? 'Medium' : 'Low';
}

/**
 * Calculates a multi-factor 0–100 urgency score from request attributes.
 * Returns the numeric score plus an explainable factor breakdown.
 */
export function calculateUrgency(request: MaintenanceRequest): UrgencyResult {
  const deadlinePressure = Math.max(0, Math.min(100, 100 - (request.deadline / 1440) * 100));
  const criticalityScore = request.assetCriticality * 20;
  const impactScore = request.operationalImpact * 20;
  const ageScore = Math.min(100, request.maintenanceAgeDays / 1.5);
  const failureScore = request.historicalFailureFrequency * 20;
  const priorityScore = request.sourcePriority * 20;

  const factors: UrgencyFactor[] = [
    { name: 'Deadline pressure', contribution: Math.round(deadlinePressure * URGENCY_WEIGHTS.deadline), reason: `${request.deadline < 420 ? 'Tight' : 'Moderate'} deadline at ${String(Math.floor(request.deadline / 60)).padStart(2, '0')}:${String(request.deadline % 60).padStart(2, '0')}` },
    { name: 'Asset criticality', contribution: Math.round(criticalityScore * URGENCY_WEIGHTS.criticality), reason: `${levelLabel(request.assetCriticality, 4, 3)} criticality (${request.assetCriticality}/5)` },
    { name: 'Operational impact', contribution: Math.round(impactScore * URGENCY_WEIGHTS.impact), reason: `${levelLabel(request.operationalImpact, 4, 3)} impact (${request.operationalImpact}/5)` },
    { name: 'Maintenance age', contribution: Math.round(ageScore * URGENCY_WEIGHTS.age), reason: `${request.maintenanceAgeDays} days since last maintenance` },
    { name: 'Historical failure', contribution: Math.round(failureScore * URGENCY_WEIGHTS.failure), reason: `${levelLabel(request.historicalFailureFrequency, 4, 3)} failure frequency (${request.historicalFailureFrequency}/5)` },
    { name: 'Source priority', contribution: Math.round(priorityScore * URGENCY_WEIGHTS.priority), reason: `Source priority ${request.sourcePriority}/5` },
  ];

  const rawScore = deadlinePressure * URGENCY_WEIGHTS.deadline + criticalityScore * URGENCY_WEIGHTS.criticality + impactScore * URGENCY_WEIGHTS.impact + ageScore * URGENCY_WEIGHTS.age + failureScore * URGENCY_WEIGHTS.failure + priorityScore * URGENCY_WEIGHTS.priority;
  const score = Math.round(Math.max(0, Math.min(100, rawScore)));
  return { requestId: request.requestId, score, band: getUrgencyBand(score), factors };
}

export function calculateAllUrgency(requests: MaintenanceRequest[]): MaintenanceRequest[] {
  return requests.map((request) => ({ ...request, urgencyScore: calculateUrgency(request).score }));
}

export function calculateAllUrgencyDetailed(requests: MaintenanceRequest[]): UrgencyResult[] {
  return requests.map(calculateUrgency);
}
