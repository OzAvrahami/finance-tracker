# Finance Tracker v4.2.0 — Monthly Budget redesign

Prepared on 2026-12-21 from [v4.1.1](https://github.com/OzAvrahami/finance-tracker/releases/tag/v4.1.1). This Minor release is unpublished. The owner accepted the redesign in commit `544897e`.

## Monthly Budget

- Compare actual income and expenses with the full-month projection in separate balance cards. When planning details are missing, open the affected categories from the projection card.
- Switch months with the arrows or month picker, or return to the current month. Search, filter and sort categories without changing the budget.
- Review spending without an allocation alongside funded categories. The monthly total, allocation controls and transaction review remain available.
- See the outstanding funding amount and blocked status in a compact banner. Expand the funding details to review causes and resolution options.
- Find savings transfers under additional actions and open category insights independently.

The Hebrew right-to-left layout supports light and dark modes. The dashboard uses the space beside the sidebar on desktop and ultrawide displays and stacks cards on mobile. Fractional shekel amounts show two decimal places, while signed deficits, unavailable values and higher-precision income evidence retain their meaning.

## Compatibility

The redesign changes presentation only. Budget calculations, funding rules, month closing, permissions and API contracts are unchanged. No migration, dependency upgrade or configuration change is required.
