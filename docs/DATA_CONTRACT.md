# BlockWise AI — Canonical Data Contract & Domain Reference

## Overview
This document defines the canonical prototype dataset contract for **BlockWise AI** (SIH 2026 Problem Statement 26027). It maps entity concepts from the reference documents (`Platform_Overview.pdf` and `BlockWise_AI_Full_Report.pdf`) to the TypeScript application domain model (`src/types/domain.ts`).

---

## Terminology & Entity Mapping

| Reference Document Term | Prototype Domain Model (`domain.ts`) | Description |
| :--- | :--- | :--- |
| **Section** | `ControlSection` & `Station` | Physical track segment between stations + spatial schematic coordinates. |
| **BlockRequest** | `MaintenanceRequest` | Individual departmental request for track/signal/overhead maintenance window. |
| **TrainSchedule** | `TrainMovement` | Scheduled train movement (Passenger/Express/Freight) on a section. |
| **CrewAvailability** | `CrewGroup` | Roster and time availability windows for departmental field crews. |
| **EquipmentAvailability** | `Equipment` | Availability windows for specialized machinery (tamping machines, tower wagons, etc.). |
| **Plan** | `Plan` | Recommended schedule container with assignments, metrics, and explanations. |
| **BlockAssignment** | `BlockAssignment` | Specific placement of a `MaintenanceRequest` into a time slot. |

---

## Canonical Data Entities & Fields

### 1. Section (`ControlSection`)
Represents a track segment in the division.

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sectionId` | `string` | Yes | Unique identifier for track section (e.g., `'BC'`) | `sections[].sectionId` | Scheduler, Baseline, Timelines, Map, Tables |
| `divisionId` | `string` | Yes | Parent division ID (e.g., `'DMO'`) | `sections[].divisionId` | Metadata |
| `name` | `string` | Yes | Station range label (e.g., `'B–C'`) | `sections[].name` | UI Section Headers, Explanations, Drawer |
| `fromStation` | `string` | Yes | Starting station name | `sections[].fromStation` | Timeline Labels |
| `toStation` | `string` | Yes | Ending station name | `sections[].toStation` | Timeline Labels |

#### Station Schematic Overlay (`Station`)
| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `stationId` | `string` | Yes | Station identifier | `stations[].stationId` | Network Map SVG |
| `sectionId` | `string` | Yes | Primary section association | `stations[].sectionId` | Network Map SVG |
| `name` | `string` | Yes | Display station name | `stations[].name` | Network Map Labels |
| `x` | `number` | Yes | SVG canvas X coordinate | `stations[].x` | Network Map Rendering |
| `y` | `number` | Yes | SVG canvas Y coordinate | `stations[].y` | Network Map Rendering |

---

### 2. MaintenanceRequest / BlockRequest (`MaintenanceRequest`)
Represents a pending maintenance task submitted by a field engineer (JE/Pway, JE/TRD, JE/S&T).

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `requestId` | `string` | Yes | Unique request ID (e.g., `'ENG-104'`) | `requests[].requestId` | All Engines, UI Tables, Map, Drawer |
| `sourceSystem` | `string` | Yes | Sourcing railway system (`'SIMULATED TMS/TDMS/SMMS'`) | `requests[].sourceSystem` | UI Table, Drawer |
| `sourceRecordId` | `string` | Yes | Original system defect ID (e.g., `'TMS-8841'`) | `requests[].sourceRecordId` | UI Drawer |
| `department` | `Department` | Yes | `'Engineering / P.Way'` \| `'TRD'` \| `'S&T'` | `requests[].department` | UI Filtering, Colors, Grouping |
| `divisionId` | `string` | Yes | Division ID (`'DMO'`) | `requests[].divisionId` | Filter context |
| `sectionId` | `string` | Yes | Target section ID (e.g., `'BC'`) | `requests[].sectionId` | Scheduler, Baseline, Map, Timelines |
| `stationOrLocation` | `string` | Yes | Location detail (e.g., `'Km 48/2'`) | `requests[].stationOrLocation` | UI Drawer |
| `assetId` | `string` | Yes | Physical asset identifier | `requests[].assetId` | UI Drawer |
| `problem` | `string` | Yes | Defect description | `requests[].problem` | UI Drawer |
| `workType` | `string` | Yes | Maintenance activity classification | `requests[].workType` | UI Table, Explanations |
| `durationMinutes` | `number` | Yes | Required block duration in minutes | `requests[].durationMinutes` | Scheduler, Baseline, Constraints |
| `requestedDate` | `string` | Yes | Date request was raised | `requests[].requestedDate` | UI Drawer |
| `deadline` | `number` | Yes | Mandatory latest end time (minute 0–1440) | `requests[].deadline` | Urgency Engine, Scheduler, Constraints |
| `lastMaintenanceDate` | `string` | Yes | Date of prior maintenance | `requests[].lastMaintenanceDate` | UI Drawer |
| `assetCriticality` | `number` | Yes | Criticality rating (1–5) | `requests[].assetCriticality` | Urgency Engine |
| `operationalImpact` | `number` | Yes | Traffic impact rating (1–5) | `requests[].operationalImpact` | Urgency Engine |
| `maintenanceAgeDays` | `number` | Yes | Days elapsed since last maintenance | `requests[].maintenanceAgeDays` | Urgency Engine |
| `historicalFailureFrequency` | `number` | Yes | Failure frequency rating (1–5) | `requests[].historicalFailureFrequency` | Urgency Engine |
| `requiredCrewId` | `string` | Yes | Crew team ID needed | `requests[].requiredCrewId` | Scheduler, Crew Constraints |
| `requiredEquipmentId` | `string` | Yes | Machinery ID needed | `requests[].requiredEquipmentId` | Scheduler, Equipment Constraints |
| `sourcePriority` | `number` | Yes | Field engineer rating (1–5) | `requests[].sourcePriority` | Urgency Engine |
| `urgencyScore` | `number` | Yes | Calculated 0–100 urgency score | Computed on load | Urgency Engine, Scheduler Sorting |
| `status` | `string` | Yes | `'Pending'` \| `'Scheduled'` | `requests[].status` | Request state |

---

### 3. TrainMovement / TrainSchedule (`TrainMovement`)
Represents scheduled train occupancies that block track windows.

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `trainId` | `string` | Yes | Train number/identifier (e.g., `'12625'`) | `trains[].trainId` | Train Impact Engine, Timeline |
| `trainName` | `string` | Yes | Train service name | `trains[].trainName` | UI Timeline Tooltips |
| `trainType` | `string` | Yes | `'Express'` \| `'Passenger'` \| `'Freight'` | `trains[].trainType` | UI Tooltips |
| `sectionId` | `string` | Yes | Track section occupied | `trains[].sectionId` | Scheduler Overlap Check, Timeline |
| `entryTime` | `number` | Yes | Section entry minute (0–1440) | `trains[].entryTime` | Scheduler Constraints, Timeline |
| `exitTime` | `number` | Yes | Section exit minute (0–1440) | `trains[].exitTime` | Scheduler Constraints, Timeline |
| `passengerOrFreight` | `string` | Yes | `'Passenger'` \| `'Freight'` | `trains[].passengerOrFreight` | Filter context |
| `serviceImportance` | `number` | Yes | Priority index (1–5) | `trains[].serviceImportance` | Train Impact Penalty Weighting |

---

### 4. CrewAvailability / CrewGroup (`CrewGroup`)
Represents work shift availability for field crews.

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `crewId` | `string` | Yes | Unique crew ID (e.g., `'ENG-C1'`) | `crews[].crewId` | Scheduler Crew Constraints |
| `department` | `Department` | Yes | Department owner | `crews[].department` | UI Drawer, Explanations |
| `name` | `string` | Yes | Crew team name | `crews[].name` | Explanations |
| `skills` | `string` | Yes | Work skills description | `crews[].skills` | UI Metadata |
| `availabilityWindows` | `Array<[number, number]>` | Yes | Shift start & end minutes `[[0,360], [720,900]]` | `crews[].availabilityWindows` | Scheduler Constraint Validation |

---

### 5. EquipmentAvailability / Equipment (`Equipment`)
Represents availability windows for track machinery and tools.

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `equipmentId` | `string` | Yes | Equipment ID (e.g., `'TM-01'`) | `equipment[].equipmentId` | Scheduler Equipment Constraints |
| `type` | `string` | Yes | Machine category (e.g., `'Track machine'`) | `equipment[].type` | Explanations |
| `name` | `string` | Yes | Display machine name | `equipment[].name` | Explanations |
| `availabilityWindows` | `Array<[number, number]>` | Yes | Operational windows in minutes | `equipment[].availabilityWindows` | Scheduler Constraint Validation |

---

### 6. ExistingBlock (`ExistingBlock`)
Represents pre-approved or locked maintenance reservations.

| Field Name | Type | Required | Meaning | Source in Dataset | Consumed By |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `blockId` | `string` | Yes | Reservation ID (e.g., `'BLK-07'`) | `existingBlocks[].blockId` | Scheduler Overlap Check |
| `sectionId` | `string` | Yes | Target section ID | `existingBlocks[].sectionId` | Scheduler Overlap Check |
| `startTime` | `number` | Yes | Start minute | `existingBlocks[].startTime` | Scheduler Overlap Check |
| `endTime` | `number` | Yes | End minute | `existingBlocks[].endTime` | Scheduler Overlap Check |
| `status` | `string` | Yes | Approval status | `existingBlocks[].status` | Scheduler |
| `departments` | `Department[]` | Yes | Reserving departments | `existingBlocks[].departments` | UI Metadata |

---

### 7. Plan (`Plan`)
Canonical output object of the scheduler engines.

| Field Name | Type | Required | Meaning | Consumed By |
| :--- | :--- | :--- | :--- | :--- |
| `planId` | `string` | Yes | Plan ID (e.g., `'PLAN-OPT'`) | UI State, Comparison |
| `divisionId` | `string` | Yes | Division ID | UI Context |
| `horizonType` | `HorizonType` | Yes | `'daily'` \| `'weekly'` \| `'monthly'` | Horizon Engine, UI Heading |
| `horizonStart` | `string` | Yes | ISO start date | Horizon Engine |
| `horizonEnd` | `string` | Yes | ISO end date | Horizon Engine |
| `generatedAt` | `string` | Yes | Timestamp ISO string | Plan Metadata |
| `status` | `PlanStatus` | Yes | `'RECOMMENDED'` \| `'APPROVED'` | Plan Heading Status Badge |
| `assignments` | `BlockAssignment[]` | Yes | Array of scheduled assignments | Timeline, Horizon Board, Impact Engine |
| `unscheduled` | `UnscheduledRequest[]` | Yes | List of requests that could not be placed | KPI Strip, Plan Warnings |
| `metrics` | `PlanMetrics` | Yes | Computed plan KPIs | KPI Strip, Impact Comparison |
| `warnings` | `string[]` | Yes | Constraint/deadline warnings | UI Warning Strip |
| `assumptions` | `string[]` | Yes | Solver assumption notes | UI Details |
| `objectiveSummary` | `string` | Yes | Human-readable objective description | UI Impact Panel |

---

### 8. BlockAssignment (`BlockAssignment`)
Represents an individual scheduled block within a `Plan`.

| Field Name | Type | Required | Meaning | Consumed By |
| :--- | :--- | :--- | :--- | :--- |
| `assignmentId` | `string` | Yes | Unique assignment ID | Timeline Selection |
| `planId` | `string` | Yes | Associated plan ID | Reference |
| `requestId` | `string` | Yes | Associated maintenance request ID | Explanations, Drawer, Request Link |
| `sectionId` | `string` | Yes | Track section ID | Timeline Row Placement |
| `start` | `number` | Yes | Scheduled start minute (0–1440) | Timeline Left % |
| `end` | `number` | Yes | Scheduled end minute | Timeline Right % |
| `duration` | `number` | Yes | Duration in minutes | Timeline Width % |
| `crewId` | `string` | Yes | Assigned crew ID | Explanations |
| `equipmentId` | `string` | Yes | Assigned equipment ID | Explanations |
| `blockGroupId` | `string` | Yes | Group ID for consolidated blocks | Consolidation Badge, Explanations |
| `trainImpacts` | `string[]` | Yes | Array of impacted train IDs | Explanations, KPIs |
| `isConsolidated` | `boolean` | Yes | True if combined with same-section work | Timeline Chip, KPI Metrics |
| `dayOffset` | `number` | Yes | Day index for multi-horizon display | Horizon Board |

---

## Integrity Constraints
1. **Uniqueness**: `requestId`, `trainId`, `sectionId`, `crewId`, `equipmentId`, `blockId` must be unique in their respective collections.
2. **Referential Integrity**: All `sectionId` references in requests, trains, stations, and existing blocks must resolve to a valid `ControlSection`.
3. **Resource References**: All `requiredCrewId` and `requiredEquipmentId` in requests must resolve to a valid `CrewGroup` and `Equipment`.
4. **Time Bounds**: All minute-based fields (`deadline`, `entryTime`, `exitTime`, `startTime`, `endTime`, `availabilityWindows`) must fall within `[0, 1440]`.
