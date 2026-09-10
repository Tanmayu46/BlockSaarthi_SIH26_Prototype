export type Department = 'Engineering / P.Way' | 'TRD' | 'S&T';
export type HorizonType = 'daily' | 'weekly' | 'monthly';
export type PlanStatus = 'RECOMMENDED' | 'APPROVED';
export type UrgencyBand = 'Critical' | 'High' | 'Medium' | 'Low';

export interface Division { divisionId: string; name: string; zoneName: string; code: string; }
export interface ControlSection { sectionId: string; divisionId: string; name: string; fromStation: string; toStation: string; }
export interface Station { stationId: string; sectionId: string; name: string; x: number; y: number; }
export interface MaintenanceRequest {
  requestId: string; sourceSystem: string; sourceRecordId: string; department: Department; divisionId: string; sectionId: string;
  stationOrLocation: string; assetId: string; problem: string; workType: string; durationMinutes: number;
  requestedDate: string; deadline: number; lastMaintenanceDate: string; assetCriticality: number; operationalImpact: number;
  maintenanceAgeDays: number; historicalFailureFrequency: number; requiredCrewId: string; requiredEquipmentId: string;
  sourcePriority: number; urgencyScore: number; status: 'Pending' | 'Scheduled'; scenarioRef?: string;
  earliestStart?: number;
}
export interface TrainMovement { trainId: string; trainName: string; trainType: string; sectionId: string; entryTime: number; exitTime: number; passengerOrFreight: string; serviceImportance: number; }
export interface CrewGroup { crewId: string; department: Department; name: string; skills: string; availabilityWindows: Array<[number, number]>; }
export interface Equipment { equipmentId: string; type: string; name: string; availabilityWindows: Array<[number, number]>; }
export interface ExistingBlock { blockId: string; sectionId: string; startTime: number; endTime: number; status: string; departments: Department[]; }

export interface UrgencyFactor { name: string; contribution: number; reason: string; }
export interface UrgencyResult { requestId: string; score: number; band: UrgencyBand; factors: UrgencyFactor[]; }

export interface BlockAssignment {
  assignmentId: string; planId: string; requestId: string; sectionId: string; start: number; end: number; duration: number;
  crewId: string; equipmentId: string; blockGroupId: string; trainImpacts: string[]; isConsolidated: boolean; dayOffset: number;
}
export interface UnscheduledRequest { requestId: string; reason: string; }
export interface PlanMetrics {
  trainImpacts: number; blockEvents: number; totalBlockMinutes: number; requestsScheduled: number; totalRequests: number;
  deadlineCompliance: number; consolidatedActivities: number; resourceUtilization: number;
}
export interface Plan {
  planId: string; divisionId: string; horizonType: HorizonType; horizonStart: string; horizonEnd: string; generatedAt: string;
  status: PlanStatus; assignments: BlockAssignment[]; unscheduled: UnscheduledRequest[]; metrics: PlanMetrics;
  warnings: string[]; assumptions: string[]; objectiveSummary: string;
}
export interface DemoData { division: Division; sections: ControlSection[]; stations: Station[]; requests: MaintenanceRequest[]; trains: TrainMovement[]; crews: CrewGroup[]; equipment: Equipment[]; existingBlocks: ExistingBlock[]; }
export interface PlannerInput extends DemoData { horizonType: HorizonType; horizonStart: string; horizonEnd: string; }
export interface ValidationResult { feasible: boolean; conflicts: string[]; suggestedAlternative?: number; }
