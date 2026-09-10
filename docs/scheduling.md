# Scheduling

Urgency is calculated from deadline pressure, asset criticality, operational impact, maintenance age, historical failure frequency, and source priority. The weighted result is clamped to 0–100 and converted into Critical, High, Medium, or Low bands.

The prototype planner ranks requests by urgency and deadline, searches for feasible minute-level placements, rejects section overlap, train occupancy, existing blocks, crew/resource overlap, unavailable windows, and deadline violations, and reuses adjacent section windows as coordinated block groups. Baseline planning keeps source order and does not actively optimize urgency or consolidation, enabling calculated before/after impact comparison.

Future production scheduling can use Python + Google OR-Tools CP-SAT with interval variables, `NoOverlap` constraints, train occupancy intervals, deadlines, crew/equipment calendars, and an urgency-weighted objective.
