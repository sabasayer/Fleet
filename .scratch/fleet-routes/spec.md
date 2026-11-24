# Spec: fleet routes

Status: ready-for-agent
Map: [map.md](map.md). Words follow [GLOSSARY.md](../../GLOSSARY.md). Grilled with the captain on 2026-11-23.

## Why

Fleet shows ships. It does not show where a whole project is: what stage it is in, what comes next, and what it is for. A long project (a game prototype, a multi-ticket effort) has many ships over many weeks. The captain wants to see the journey, not only today's ships.

## Model

- A **route** belongs to a fleet. It is an ordered list of **legs**. No new layer: a fleet with a route is what we first called a voyage. A fleet without a route works as it does today.
- A **leg** has a stable `id`, a `name`, a `state` (`done` or `open`), a `question` and an `exit`.
- The **current leg** is the first `open` leg. It is never stored. A skipped leg is marked `done`, with "skipped" in its exit.
- Parked ideas are not legs. They stay in the brief's prose or the project's own docs.
- Legs can be inserted or reordered at any time. The order is the list order. Renaming `name` is free. Changing an `id` makes its ships **unrouted**.
- When every leg is `done`, the route shows "arrived". The fleet stays on the armada. The captain adds new legs when the project goes on.

## The brief

One file per fleet: `FLEET.md`. Everything in it is optional.

```markdown
---
name: Example game
summary: One line about what the project is.
destination: One line about where it is going.
draft: true
legs:
  - id: toy1
    name: "Toy 1: core loop"
    state: done
    question: Is the core loop fun?
    exit: Soft pass after 6 playtests
  - id: playtest
    name: Outside playtest
    state: open
    question: Does a new player ask for another go?
    exit: One session with a new player
---

## Context

Free prose. Fleet never reads it.
```

- Fleet finds it at the root of the fleet's first repo (`repos[0]` in `fleets.json`), or at a `brief` path in `fleets.json`. `brief` wins.
- Fleet reads only the frontmatter. A missing file means "no brief". A broken file shows "brief unreadable" and never breaks the page.
- `draft: true` means an agent wrote it and the captain has not checked it. The captain removes the flag.
- Fleet never writes the brief. Fleet never interprets the text of any field. It only shows it.

## Ships and legs

- `crew-ship create` and `crew-ship scout` take `--leg ID`. The default is the fleet's current leg, read from the brief. No brief, no route or no open leg: no `leg` field.
- `ship.json` gets an optional `leg` field, like `convoy`.
- A ship with no `leg`, or with a `leg` the route does not have, is **unrouted**.
- Lean mode and the `game-prototype` skill call `crew-ship create`, so game runs become ships.
- At the end of a crew run, a `game-prototype` run and a dojo session, the skill offers "Mark leg X done?". The captain confirms. The skill edits the brief.

## On the sea

- **Ships view (armada, today's view):** each lane head with a route gets a compact strip: `●●●◉○○ outside playtest`.
- **Routes view (armada):** `r` switches between the ships view and the routes view. The page remembers the choice per browser. One row per fleet. Each leg shows its active ships (sailing or in review) in bold, its docked ships dim, and `!N` when N ships need the captain. A fleet without a route shows its totals and a "draft brief" button. Selecting a leg opens the leg panel. `Enter` zooms into the fleet with that leg's filter on.
- **Fleet level:** a route row with leg names above the ships. `[` and `]` move the leg filter along the route. The default filter is the current leg plus unrouted ships. Filtered ships leave the sea, like search. Each ship shows a small leg tag.
- **Leg panel:** name, state, question, exit, and the leg's ships as links. A leg with no ships shows only its text. No actions in v1.
- **Fleet panel:** opened from the lane head. Summary, destination, draft status, and an "open brief" button that runs `crew-open` on the file.
- **"Draft brief" button:** starts `/fleet-brief <fleet>` in a new Claude tab, the way new ship starts a session.

## The `/fleet-brief` skill

- Reads the repo's docs, its README and its git log, and drafts `FLEET.md` with `draft: true`.
- Proposes legs from the project's history: done legs from what is finished, open legs from stated plans.
- Run again on a fleet that has a brief, it offers edits. It warns before changing any leg `id`.

## Not in v1

- The admiral reads briefs for context.
- The destination on a flag at the end of the route.
- Links from a leg to its docs or ticket folder.
- Hiding fleets that arrived.
- Rendering the brief's prose in fleet.
