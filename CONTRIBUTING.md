# Phase 2 onward

- Run code-review against the previous phase. Review requirements separately from standards. Keep validation in Zod and infer the TypeScript types. Keep persistence behind StudyRepository. Avoid duplicate business rules.
- For UI changes use better-interface, better-ui, better-layout, better-colors, better-typography, better-accessibility and better-writing. Verify small screens, hierarchy, spacing, keyboard focus and dark contrast (4.5:1 for normal text, 3:1 for large text).
- Apply better-motion, transitions-dev and transitions-polish to tabs, dialogs, toasts and counters. Choose motion by purpose, support interruption and reduced motion. Verify with keyboard and touch.
- Before committing run npm test, npm run lint, npm run typecheck, npm run build and python -m pytest. End each phase with the three main decisions.
