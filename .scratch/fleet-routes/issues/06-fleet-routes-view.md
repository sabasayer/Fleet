# Fleet: the routes view

Repo: sabasayer/fleet
Status: open
Blocked by: 05
Assignee:

## What

Spec section "On the sea": the routes view.

- `r` at armada level switches between the ships view and the routes view. The choice is kept in `localStorage` (wrapped in try/catch).
- One row per fleet. Each leg: its name, active ships (sailing or in review) in bold with a ship mark, docked ships dim, and `!N` when ships need the captain. The current leg is marked.
- A fleet without a route: one line of totals and a "draft brief" button. The button does nothing until ticket 7.
- Selecting a leg opens the leg panel. `Enter` zooms into that fleet with that leg's filter on.

## Done when

- The view fits the compact layout.
- Counts match the fleet-level filter for the same leg.
