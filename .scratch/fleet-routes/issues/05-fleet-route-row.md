# Fleet: route row, leg filter, leg panel

Repo: sabasayer/fleet
Status: open
Blocked by: 04
Assignee: crew fleet-routes-05

## What

Spec section "On the sea": fleet level and the leg panel.

- At fleet level, a fleet with a route gets a route row above its ships, with leg names.
- A leg filter: the default is the current leg plus unrouted ships. `[` and `]` move it along the route. A click on a leg sets it. An "all" choice clears it. Filtered ships leave the sea, like search.
- Selecting a leg opens the leg panel: name, state, question, exit, and the leg's ships as links. A leg with no ships shows only its text.
- Add `[` and `]` to the keyboard help.

## Done when

- Search and the leg filter work together.
- A route with every leg done shows "arrived" and defaults the filter to "all".
