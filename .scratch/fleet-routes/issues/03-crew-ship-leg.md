# Crew: ships know their leg

Repo: sabasayer/fleet (`crew/`)
Status: done
Blocked by: 01
Assignee: salih

## What

Spec section "Ships and legs".

- `crew-ship create` and `crew-ship scout` take `--leg ID`. Without it, `crew-ship` reads `~/.fleet/fleets.json` (honour `CREW_FLEET_HOME`), finds the fleet's brief the same way fleet does, and writes the first `open` leg's id. No brief, no legs or no open leg: no `leg` field. A broken brief: no `leg` field and a one-line warning, never a failure.
- It does not need the fleet server running.
- Lean mode in the crew skill and the `game-prototype` skill call `crew-ship create` at their start, like a full crew run.
- Document `leg` in `skills/crew/status.md`. Bump the plugin version.

## Done when

- Tests cover: `--leg` given, defaulted from a brief, no brief, broken brief, all legs done.
- A lean run and a `game-prototype` run show up in fleet as ships.
