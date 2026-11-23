# Fleet: read the brief

Repo: sabasayer/fleet
Status: open
Blocked by: none
Assignee:

## What

Spec sections "Model" and "The brief". The server finds each fleet's `FLEET.md` (`brief` in `fleets.json`, else the root of `repos[0]`) and reads its YAML frontmatter. No dependencies: a small parser for the shapes the spec uses (strings, a boolean, a list of flat maps) is enough. `/api/state` gains, per fleet: `brief: { status: 'none' | 'ok' | 'unreadable', summary, destination, draft, legs, currentLeg }`. Each ship gains `leg` (from `ship.json`, may be absent) and `routed` (true when its fleet's route has that leg).

Add **Brief**, **Route**, **Leg**, **Current leg**, **Destination** and **Unrouted** to `GLOSSARY.md`. Document the file and the `brief` field in the README.

## Done when

- Tests cover: no file, a good file, a broken file, a missing optional field, a route with every leg done (no current leg, "arrived"), a ship with an unknown leg.
- A broken brief never breaks `/api/state`.
- The page does not change yet.
