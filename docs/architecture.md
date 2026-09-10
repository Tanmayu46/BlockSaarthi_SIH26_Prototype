# Architecture

The prototype is a single React and TypeScript application with local in-memory state. Domain records live in `src/data/demoData.ts`; business rules live in `src/engine`; the interface consumes the returned Plan object for timelines, KPIs, explanations, what-if comparison, and approval state.

The seams are intentional: `calculateUrgency`, `generateBaselinePlan`, `optimizePlan`, `validateMove`, `generateExplanation`, and `comparePlans` can later be moved behind services without changing the main planning workflow.
