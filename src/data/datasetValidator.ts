export interface DatasetV2Raw {
  manifest: {
    dataset_name: string;
    version: string;
    seed: number;
    scenario_count: number;
    records: Record<string, number>;
  };
  reference: {
    sections: Array<{
      section_id: string;
      from_station_id: string;
      to_station_id: string;
      length_km: number;
      chainage_start_km: number;
      chainage_end_km: number;
    }>;
    stations: Array<{
      station_id: string;
      station_name: string;
      station_role: string;
      latitude: number;
      longitude: number;
    }>;
    dataDictionary: Array<{
      system: string;
      module: string;
      field_name: string;
      data_type: string;
      provenance_classification: string;
    }>;
  };
  derived: {
    maintenanceCandidates: Array<{
      request_ref: string;
      department: string;
      source_system: string;
      source_ref: string;
      section_ref: string;
      location_km: number;
      work_summary: string;
      reported_at: string;
      deadline: string;
      duration_min: number;
      scenario_ref: string;
    }>;
    urgencyFeatures: Array<{
      request_ref: string;
      source_system: string;
      source_ref: string;
      days_to_deadline: number;
      age_days: number;
      urgency_score: number;
    }>;
    resourceAvailability: Array<{
      resource_ref: string;
      department: string;
      section_ref: string;
      available_from: string;
      available_to: string;
      capability: string;
    }>;
  };
  source: {
    occupancyIntervals: Array<{
      train_ref: string;
      service_type: string;
      section_ref: string;
      entry_time: string;
      exit_time: string;
    }>;
    existingApprovedBlocks: Array<{
      demand_ref: string;
      department: string;
      section_ref: string;
      requested_start: string;
      requested_end: string;
      status: string;
      work_summary: string;
    }>;
    rbsDemands: Array<{
      demand_ref: string;
      department: string;
      section_ref: string;
      requested_start: string;
      requested_end: string;
      status: string;
      work_summary: string;
    }>;
    tmsDefects: Array<Record<string, any>>;
    smmsFailures: Array<Record<string, any>>;
    tdmsFailures: Array<Record<string, any>>;
  };
  scenarios: {
    inputs: Array<{
      scenario_ref: string;
      request_ref: string;
      rbs_ref?: string;
      role: string;
      why_needed: string;
    }>;
    groundTruth: Array<Record<string, any>>;
    scenario4BaselinePlan: Array<Record<string, any>>;
  };
}

export function validateDatasetV2(dataset: DatasetV2Raw): void {
  const sections = dataset.reference.sections;
  const stations = dataset.reference.stations;
  const candidates = dataset.derived.maintenanceCandidates;
  const urgency = dataset.derived.urgencyFeatures;
  const resources = dataset.derived.resourceAvailability;
  const occupancy = dataset.source.occupancyIntervals;

  // 1. Section uniqueness & station validity
  const sectionIds = new Set<string>();
  sections.forEach((s) => {
    if (sectionIds.has(s.section_id)) {
      throw new Error(`[Dataset V2 Validation Error] Duplicate section ID: ${s.section_id}`);
    }
    sectionIds.add(s.section_id);
  });

  const stationIds = new Set<string>();
  stations.forEach((st) => {
    if (stationIds.has(st.station_id)) {
      throw new Error(`[Dataset V2 Validation Error] Duplicate station ID: ${st.station_id}`);
    }
    stationIds.add(st.station_id);
  });

  sections.forEach((s) => {
    if (!stationIds.has(s.from_station_id)) {
      throw new Error(`[Dataset V2 Validation Error] Section ${s.section_id} references unknown from_station_id: ${s.from_station_id}`);
    }
    if (!stationIds.has(s.to_station_id)) {
      throw new Error(`[Dataset V2 Validation Error] Section ${s.section_id} references unknown to_station_id: ${s.to_station_id}`);
    }
  });

  // 2. Request uniqueness & relationships
  const requestIds = new Set<string>();
  candidates.forEach((c) => {
    if (requestIds.has(c.request_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Duplicate request_ref: ${c.request_ref}`);
    }
    requestIds.add(c.request_ref);

    if (!sectionIds.has(c.section_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Request ${c.request_ref} references unknown section_ref: ${c.section_ref}`);
    }

    if (c.duration_min <= 0) {
      throw new Error(`[Dataset V2 Validation Error] Request ${c.request_ref} has invalid duration_min: ${c.duration_min}`);
    }
  });

  // 3. Urgency features cross-check
  const urgencyMap = new Set(urgency.map((u) => u.request_ref));
  candidates.forEach((c) => {
    if (!urgencyMap.has(c.request_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Request ${c.request_ref} missing from urgency_features.csv`);
    }
  });

  // 4. Resource availability cross-check
  const resourceIds = new Set<string>();
  resources.forEach((r) => {
    if (resourceIds.has(r.resource_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Duplicate resource_ref: ${r.resource_ref}`);
    }
    resourceIds.add(r.resource_ref);

    if (!sectionIds.has(r.section_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Resource ${r.resource_ref} references unknown section_ref: ${r.section_ref}`);
    }
  });

  // 5. Occupancy intervals cross-check
  occupancy.forEach((occ) => {
    if (!sectionIds.has(occ.section_ref)) {
      throw new Error(`[Dataset V2 Validation Error] Occupancy interval ${occ.train_ref} references unknown section_ref: ${occ.section_ref}`);
    }
  });
}
