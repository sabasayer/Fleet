# Map: fleet routes build

Label: wayfinder:map

## Destination

Fleets can carry a route and a brief, as the [spec](spec.md) says. The captain sees where each project is, what comes next, and how many ships each leg has, at a glance.

## Notes

- **This map does the work.** Each build ticket is one `/crew` ship.
- **Build on Sonnet.** Start build tickets with `claude --model sonnet` (or a Sonnet sub-agent). Opus only drives the map and decision tickets.
- Follow the build order and the `Blocked by:` lines.
- When a build hits a question the spec does not answer, stop. Open a decision ticket here. Do not guess.
- The repo is public: made-up names in tests, fixtures and PR texts. No company names or ticket IDs.
- Tracker: local markdown. Tickets are in `issues/`. Claim a ticket with `Assignee:` before work.

## Build order

1. [Fleet: read the brief](issues/01-fleet-read-brief.md)
2. [Dogfood: a brief for a real game project](issues/02-dogfood-brief.md) (HITL, outside this repo)
3. [Crew: ships know their leg](issues/03-crew-ship-leg.md)
4. [Fleet: fleet panel, route strip, leg tags](issues/04-fleet-panel-route-strip.md)
5. [Fleet: route row, leg filter, leg panel](issues/05-fleet-route-row.md)
6. [Fleet: the routes view](issues/06-fleet-routes-view.md)
7. [Crew: the `/fleet-brief` skill and "mark leg done"](issues/07-fleet-brief-skill.md)

Tickets 1 and 2 give value with no UI. Ticket 2 runs while the rest is built.

## Decisions so far

- Grilling, 2026-11-23: a voyage is a fleet with a route. The brief lives in the repo as `FLEET.md`. The current leg is derived. Ships carry `leg`, defaulted by `crew-ship`. Parked ideas are not legs. A fleet that arrives stays. See the [spec](spec.md).

## Not yet specified

- How `crew-ship` (Python) finds `fleets.json` and the brief. It must not depend on the fleet server running.
- The exact look of the route strip and routes view. Ticket 4 and 6 may want a quick prototype first.
