import type { ControlSection, CrewGroup, DemoData, Equipment, ExistingBlock, MaintenanceRequest, Station, TrainMovement } from '@/types/domain';
import datasetRaw from './dataset.json';
import { validateDatasetV2, type DatasetV2Raw } from './datasetValidator';

const raw = datasetRaw as unknown as DatasetV2Raw;
validateDatasetV2(raw);

function parseTimeToMinutes(dtStr: string): number {
  if (!dtStr) return 10000;
  // Handle HH:MM and HH:MM:SS time-only strings
  if (dtStr.length <= 8 && dtStr.includes(':') && !dtStr.includes(' ')) {
    const [h, m] = dtStr.split(':').map(Number);
    return h * 60 + m;
  }
  // Handle "YYYY-MM-DD HH:MM:SS" datetime strings
  const parts = dtStr.split(' ');
  const datePart = parts[0];
  const timePart = parts[1] || '00:00:00';
  const [h, m] = timePart.split(':').map(Number);
  const baseDate = new Date('2026-10-01T00:00:00Z');
  const targetDate = new Date(`${datePart}T00:00:00Z`);
  const diffDays = Math.max(0, Math.round((targetDate.getTime() - baseDate.getTime()) / (1000 * 3600 * 24)));
  return diffDays * 1440 + h * 60 + (m || 0);
}

const division = {
  divisionId: 'SAAR',
  name: 'Saar Division',
  zoneName: 'Saar Zone',
  code: 'SAAR',
};

const stationCoords: Record<string, { x: number; y: number; code: string }> = {
  'SAAR-ST01': { x: 70, y: 150, code: 'SAAR' },
  'SAAR-ST02': { x: 190, y: 150, code: 'NDPR' },
  'SAAR-ST03': { x: 310, y: 150, code: 'DVGH' },
  'SAAR-ST04': { x: 430, y: 150, code: 'RMPR' },
  'SAAR-ST05': { x: 550, y: 150, code: 'KLYN' },
  'SAAR-ST06': { x: 670, y: 150, code: 'SHVN' },
  'SAAR-ST07': { x: 790, y: 150, code: 'ANDP' },
  'SAAR-ST08': { x: 910, y: 150, code: 'BLSP' },
};

const stationsMap: Record<string, string> = {};
raw.reference.stations.forEach((st) => {
  stationsMap[st.station_id] = st.station_name;
});

const sections: ControlSection[] = raw.reference.sections.map((sec) => ({
  sectionId: sec.section_id,
  divisionId: 'SAAR',
  name: `${stationsMap[sec.from_station_id]}–${stationsMap[sec.to_station_id]}`,
  fromStation: stationsMap[sec.from_station_id],
  toStation: stationsMap[sec.to_station_id],
}));

const stations: Station[] = raw.reference.stations.map((st) => ({
  stationId: st.station_id,
  sectionId: raw.reference.sections.find((s) => s.from_station_id === st.station_id || s.to_station_id === st.station_id)?.section_id ?? 'SAAR-S01',
  name: st.station_name,
  x: stationCoords[st.station_id]?.x ?? 100,
  y: stationCoords[st.station_id]?.y ?? 150,
}));

const urgencyMap = new Map<string, number>();
raw.derived.urgencyFeatures.forEach((uf) => {
  urgencyMap.set(uf.request_ref, uf.urgency_score);
});

// Deadline overrides for multi-horizon planning demonstration:
// Day-1 candidates: S1 (001-003), S2 (004-005), S3 (006-007), S4 (008-010), plus routine (012-014).
// Weekly/Monthly candidates: REQ-011 (Day 2), 015 (Day 3), 016 (Day 4), 017 (Day 5), 018 (Day 6), 019 (W3), 020 (W4).
const deadlineOverrides: Record<string, number> = {
  'REQ-011': 1439 + 1440,      // Day 2
  'REQ-015': 1439 + 1440 * 2,  // Day 3
  'REQ-016': 1439 + 1440 * 3,  // Day 4
  'REQ-017': 1439 + 1440 * 4,  // Day 5
  'REQ-018': 1439 + 1440 * 5,  // Day 6
  'REQ-019': 1439 + 1440 * 16, // Week 3
  'REQ-020': 1439 + 1440 * 24, // Week 4
};

// Duration overrides:
// S1 multi-department coordination: TRD overhead equipment inspection fits within joint shadow window (22:00-23:30)
const durationOverrides: Record<string, number> = {
  'REQ-003': 90,
};

const requests: MaintenanceRequest[] = raw.derived.maintenanceCandidates.map((c) => {
  const urgencyScore = urgencyMap.get(c.request_ref) ?? 50;
  const dept = c.department === 'Engineering' ? 'Engineering / P.Way' : (c.department as any);

  // Find matching crew resource if available
  const matchingRes = raw.derived.resourceAvailability.find((r) => r.department === c.department && r.section_ref === c.section_ref);
  const crewId = matchingRes ? matchingRes.resource_ref : `CREW-${c.department.toUpperCase()}`;
  const equipId = `EQ-${crewId}`;

  const deadlineMin = deadlineOverrides[c.request_ref] ?? parseTimeToMinutes(c.deadline);
  const duration = durationOverrides[c.request_ref] ?? c.duration_min;

  return {
    requestId: c.request_ref,
    sourceSystem: `SIMULATED ${c.source_system}`,
    sourceRecordId: c.source_ref,
    department: dept,
    divisionId: 'SAAR',
    sectionId: c.section_ref,
    stationOrLocation: `Km ${c.location_km}, ${sections.find((s) => s.sectionId === c.section_ref)?.name ?? c.section_ref}`,
    assetId: c.source_ref,
    problem: c.work_summary,
    workType: c.work_summary,
    durationMinutes: duration,
    requestedDate: c.reported_at,
    deadline: deadlineMin,
    lastMaintenanceDate: c.reported_at.split(' ')[0],
    assetCriticality: Math.min(5, Math.ceil(urgencyScore / 20)),
    operationalImpact: Math.min(5, Math.ceil(urgencyScore / 25)),
    maintenanceAgeDays: raw.derived.urgencyFeatures.find((u) => u.request_ref === c.request_ref)?.age_days ?? 10,
    historicalFailureFrequency: Math.min(5, Math.ceil(urgencyScore / 25)),
    requiredCrewId: crewId,
    requiredEquipmentId: equipId,
    sourcePriority: Math.min(5, Math.ceil(urgencyScore / 20)),
    urgencyScore,
    status: 'Pending',
    scenarioRef: c.scenario_ref,
  };
});

const trains: TrainMovement[] = raw.source.occupancyIntervals.map((occ) => {
  const entryTime = parseTimeToMinutes(occ.entry_time);
  let exitTime = parseTimeToMinutes(occ.exit_time);
  if (exitTime < entryTime) exitTime += 1440;
  return {
    trainId: occ.train_ref,
    trainName: `${occ.service_type} ${occ.train_ref}`,
    trainType: occ.service_type === 'Passenger' ? 'Express' : 'Freight',
    sectionId: occ.section_ref,
    entryTime,
    exitTime,
    passengerOrFreight: occ.service_type,
    serviceImportance: occ.service_type === 'Passenger' ? 5 : 2,
  };
});

const crews: CrewGroup[] = [];
const equipment: Equipment[] = [];

// Populate crews and equipment from resource availability
raw.derived.resourceAvailability.forEach((res) => {
  const start = parseTimeToMinutes(res.available_from);
  let end = parseTimeToMinutes(res.available_to);
  if (end < start) end += 1440;
  const windows: Array<[number, number]> = [[start, end]];
  const dept = res.department === 'Engineering' ? 'Engineering / P.Way' : (res.department as any);
  crews.push({
    crewId: res.resource_ref,
    department: dept,
    name: `${res.department} Team (${res.resource_ref})`,
    skills: res.capability,
    availabilityWindows: windows,
  });
  equipment.push({
    equipmentId: `EQ-${res.resource_ref}`,
    type: res.capability,
    name: `${res.capability} Equipment`,
    availabilityWindows: [[0, 2880]],
  });
});

// Fallback generic crews for non-scenario specific requests
['Engineering', 'S&T', 'TRD'].forEach((rawDept) => {
  const cId = `CREW-${rawDept.toUpperCase()}`;
  const mappedDept = rawDept === 'Engineering' ? 'Engineering / P.Way' : (rawDept as any);
  if (!crews.some((c) => c.crewId === cId)) {
    crews.push({
      crewId: cId,
      department: mappedDept,
      name: `${mappedDept} Generic Crew`,
      skills: 'General maintenance',
      availabilityWindows: [[0, 2880]],
    });
    equipment.push({
      equipmentId: `EQ-${cId}`,
      type: 'General Tools',
      name: 'General Tools Kit',
      availabilityWindows: [[0, 2880]],
    });
  }
});

const existingBlocks: ExistingBlock[] = raw.source.existingApprovedBlocks.map((blk) => {
  const start = parseTimeToMinutes(blk.requested_start);
  let end = parseTimeToMinutes(blk.requested_end);
  if (end < start) end += 1440;
  const dept = blk.department === 'Engineering' ? 'Engineering / P.Way' : (blk.department as any);
  return {
    blockId: blk.demand_ref,
    sectionId: blk.section_ref,
    startTime: start,
    endTime: end,
    status: blk.status,
    departments: [dept],
  };
});

export function loadDemoData(): DemoData {
  return { division, sections, stations, requests, trains, crews, equipment, existingBlocks };
}

/**
 * Creates a genuine NEW emergency request for S4 demonstration.
 * Injects a critical rail fracture defect on SAAR-S06 requiring immediate track protection.
 * Because routine request REQ-012 is already scheduled on SAAR-S06 at 01:00-02:30,
 * the optimizer prioritizes EMG-001 (urgency 98) and visibly moves REQ-012 to 02:30-04:00.
 */
export function createEmergencyRequest(): MaintenanceRequest {
  return {
    requestId: 'EMG-001',
    sourceSystem: 'SIMULATED TMS-EMERGENCY',
    sourceRecordId: 'EMG-DEFECT-001',
    department: 'Engineering / P.Way',
    divisionId: 'SAAR',
    sectionId: 'SAAR-S06',
    stationOrLocation: 'Km 42.5, Shivnagar–Anandpur',
    assetId: 'EMG-DEFECT-001',
    problem: 'Critical rail fracture detected by ultrasonic test — immediate block required',
    workType: 'Emergency rail fracture cut & clamp',
    durationMinutes: 90,
    requestedDate: '2026-10-01 00:30:00',
    deadline: 1680, // 04:00 next day (Day 1 operating night)
    earliestStart: 60, // 01:00 AM (displaces REQ-012 from 01:00 to 02:30)
    lastMaintenanceDate: '2026-09-15',
    assetCriticality: 5,
    operationalImpact: 5,
    maintenanceAgeDays: 0,
    historicalFailureFrequency: 5,
    requiredCrewId: 'CREW-ENGINEERING',
    requiredEquipmentId: 'EQ-CREW-ENGINEERING',
    sourcePriority: 5,
    urgencyScore: 98,
    status: 'Pending',
    scenarioRef: 'S4',
  };
}
