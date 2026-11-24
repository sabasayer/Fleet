# Crew: the `/fleet-brief` skill and "mark leg done"

Repo: sabasayer/fleet (`crew/`), plus the dojo skill outside this repo
Status: open
Blocked by: 03, 06
Assignee:

## What

Spec section "The `/fleet-brief` skill", and the "mark leg done" offers.

- A new plugin skill `fleet-brief <fleet>`. It reads the repo's README, docs and git log and drafts `FLEET.md` with `draft: true`. On a fleet that has a brief, it offers edits and warns before changing any leg `id`.
- The fleet panel's and routes view's "draft brief" button starts it in a new Claude tab, the way new ship does.
- At the end of a crew run and a `game-prototype` run, the skill asks "Mark leg X done?" when the fleet has a current leg. On yes, it sets `state: done` in the brief. It never changes anything else.
- The same offer in the dojo skill (it lives outside this repo; note the change for the captain).

## Done when

- The skill drafts a usable brief for a repo with only a README.
- The button starts the skill. The draft shows in fleet with the "draft" badge.
