# BlockWise AI

BlockWise AI is a hackathon prototype for division-level railway maintenance block planning. It presents a decision-support workflow for a fictional Demonstration Division (DMO): synthetic source data is loaded, maintenance requests are assigned transparent urgency scores, a deterministic constraint-aware planner generates a recommendation, and the recommendation can be explained, customized, re-optimized for an emergency, and approved by a human planning authority.

## Prototype boundary

This build uses deterministic synthetic data and in-memory application state. It does not connect to Indian Railways systems, live timetables, real APIs, or real credentials. The urgency engine is a transparent weighted formula, and the scheduling engine is a lightweight heuristic designed to demonstrate the same user-facing reasoning expected from a future optimization layer.

## Future production direction

A production implementation could normalize live TMS, SMMS, TDMS, BDMS, timetable, crew, and equipment inputs; use a trained prioritization model; and replace the prototype scheduler with Python plus Google OR-Tools CP-SAT using interval variables, no-overlap constraints, resource calendars, train occupancy, deadlines, and an urgency-weighted objective.

## Demo flow

1. Load the simulated planning snapshot.
2. Select TRD-201 to inspect the B–C corridor context.
3. Run optimization and review the coordinated schedule, KPIs, and decision trace.
4. Use the emergency scenario to inject TRD-EM-01 and compare the changed assignments.
5. Use customization to validate a proposed move, then approve the recommendation.

The visible status is a prototype approval state. Human railway personnel retain authority over any operational decision.
