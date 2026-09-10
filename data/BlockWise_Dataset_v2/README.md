# BlockSaarthi Synthetic Dataset v2

## Purpose
A compact, carefully constructed synthetic dataset for the BlockSaarthi SIH prototype.
It is designed around **four demo scenarios**, not random bulk data.

## Non-negotiable provenance rule
This dataset does **not** claim to reproduce private Indian Railways database schemas or exact exports.
The `source/` files are **source-shaped synthetic records**:
- Real railway systems determine the *kind of information* represented.
- Fictional IDs, values, dates, assets, trains, and division topology are invented for the prototype.
- Where a public source documents an exact field name, the field is retained and marked in `reference/data_dictionary.csv`.
- Where the public system is documented only at concept/module level, the field is marked `Verified concept; public field name unavailable`.
- Anything under `derived/` or `scenarios/` is explicitly a **BlockSaarthi internal normalization/control layer**, not an actual railway source format.

## Systems represented
- TMS — Track Management System
- SMMS — Signalling Maintenance Management System
- TDMS — Traction Distribution Management System
- COA — Control Office Application
- RBS / BDMS — current Rolling Block / earlier Block & Disconnection workflow terminology

## Four scenarios
### S1 — Multi-department coordination
Three departments have work on SAAR-S03 with overlapping requested windows.
The optimizer should discover a coordinated/shared window rather than treating the three requests independently.

### S2 — Urgency vs train disruption
An Engineering candidate on SAAR-S05 has a near deadline while an S&T candidate is less urgent.
COA-shaped occupancy intervals make evening windows costly.
The optimizer should prioritize the urgent job while placing routine work in a lower-conflict window where feasible.

### S3 — Constraint/feasibility
SAAR-S02 contains work that appears schedulable from traffic alone, but synthetic resource availability constrains the usable window.
The correct behavior is to expose the constraint and choose a feasible alternative, or report infeasibility if no valid option exists.
Resource data here is a **prototype constraint model**, not a claim about a particular railway crew-management export.

### S4 — Emergency what-if reoptimization
A baseline plan exists on SAAR-S04. An emergency S&T request is injected.
The planner should compare the baseline and reoptimized plan and show only the meaningful local changes.

## Intended data flow
source records
-> BlockSaarthi normalization
-> urgency features/score
-> baseline planner
-> optimizer
-> plan + KPIs + decision trace

## Important correction
Do not describe TDMS as a generic crew-roster source. TDMS is a traction-distribution/traction-asset system.
If crew/resource constraints are used in the prototype, they are represented here as a **separate synthetic normalized constraint dataset**.

## Recommended implementation behavior
Do not hardcode request IDs or scenario outcomes in production code.
Use `scenario_ref`, section relationships, time windows, resource availability and train occupancy to reproduce the behavior.
The `scenarios/scenario_ground_truth.csv` file is for automated tests and demo validation.

## Strong source basis
The project reference material describes the prototype's need for synthetic data, cross-system ingestion, urgency prioritization, constraint optimization, before/after KPIs and emergency what-if planning. See the uploaded reports.
CRIS publicly documents TMS as Track Management System, TDMS as Traction Distribution Management System and COA as Control Office Application.
Public SMMS material documents maintenance fields such as Asset code, Gear Name/Number, Asset type, Schedule code, Periodicity, Last Maintenance date, Last Maintained by, Location, DCN Required, Overdue and Health.
Public RBS/BDMS material documents cross-department block/disconnection workflow and integrated/shadow block concepts.

## Files
- `reference/stations.csv`, `reference/sections.csv` — fictional topology
- `reference/data_dictionary.csv` — field-level provenance classification
- `source/tms/*` — synthetic TMS-shaped records
- `source/smms/*` — synthetic SMMS-shaped records
- `source/tdms/*` — synthetic TDMS-shaped records
- `source/coa/*` — synthetic COA operational occupancy representation
- `source/rbs/*` — synthetic RBS/BDMS block workflow records
- `derived/maintenance_candidates.csv` — BlockSaarthi normalized active work items
- `derived/urgency_features.csv` — deterministic prototype urgency inputs/output
- `derived/resource_availability.csv` — synthetic resource constraint layer
- `scenarios/*` — scenario definitions, required inputs, and baseline state

## Seed
Random seed: 26027
