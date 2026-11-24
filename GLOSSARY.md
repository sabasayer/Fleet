# Fleet

Fleet lets the captain watch many crew runs at once, grouped by project, and go back to any of them.

## Language

**Armada**:
Every fleet the captain has, seen together.
_Avoid_: Grand fleet

**Fleet**:
The ships of one project.

**Project**:
A scope of work the captain names: a whole repo, a multi-feature effort in one repo, or one feature across several repos.
_Avoid_: Linear project (a project is not tied to any task manager)

**Ship**:
One unit of work (a feature, bugfix or task) that a crew carries to the end. It may produce several merge requests.
_Avoid_: Run, ticket (a ship is not tied to any task manager)

**Convoy** (planned, not built):
Ships in one fleet that carry one piece of work together, for example one feature in several MRs or several repos. Each ship is one MR. A convoy reaches the harbour when its last ship is done. A fleet has no end, but a convoy does.
_Avoid_: Group, flotilla, squadron (they sound lasting, like a fleet)

**Crew member**:
One agent role on a ship, such as red, green or review-spec.
_Avoid_: Agent, worker

**Scout**:
A session that looks into a bug report before any crew run. A scout has a ship file with no merge request. It has three phases. **Scouting**: it is still looking, and it sails in the scouting band. **Turned back**: it found nothing to fix, left a one-line outcome, and went to the harbour. **A ship**: it found work and gained merge request 1. A scout keeps its name when it becomes a ship.
_Avoid_: Spike, triage, investigation ship

**Captain**:
The human who owns every fleet. The captain approves gates, or lets the admiral answer some of them.
_Avoid_: User, admiral

**Admiral** (planned, not built):
A Claude session that acts for the captain across many ships. It starts ships, answers some gates by a policy, follows a ship after merge, and reports to the captain. It runs in its own terminal tab, so the captain can go to it and talk to it. See [docs/admiral.md](docs/admiral.md).
_Avoid_: Captain (the captain is the human), manager, orchestrator

**Vice-admiral** (idea only):
An admiral for one fleet, with more knowledge of that project. Add it only when one admiral cannot hold all fleets.

**First mate**:
The Claude session that runs one ship's chain and talks to the captain, or to the admiral for gates the admiral may answer.

**Decision**:
One answer at a gate: who gave it (captain, admiral or first mate), the verdict, the reason, and links to the evidence. Each ship keeps its decisions in `decisions.jsonl`.

**Shadow verdict**:
The admiral's own answer at a gate that the captain still answers. It counts toward the record that lets the captain hand that gate to the admiral for one kind of task.

**Scout**:
A ship with no merge request yet, whose crew is one session looking into a bug report or a bug's cause. It gets its first merge request when it finds work to do, or it goes to the harbour with a one-line outcome. The crew that finds the work keeps the same terminal tab, with a fresh context.
_Avoid_: Investigation, triage (they name the activity, not the thing on the sea)

## A ship's life

**Sailing**:
A ship whose crew is still at work.

**Needs captain**:
A flag on a sailing ship: a gate waits for the captain, or a crew member failed.
_Avoid_: Blocked (a crew member's word, not a ship's)

**Released**:
A ship whose change is live where it can be tested. Each project says what that means.
_Avoid_: Deployed, pipeline green

**Release check**:
A project's own test that tells whether a merged change is released.

**Testing**:
A ship whose released change someone tests in a test environment.

**Harbour**:
Where done ships go, off the open sea.
_Avoid_: Archive, dock

**Outcome**:
The one line a scout leaves when it finds nothing to fix, such as "not a bug: config issue on acc".

## Routes

**Brief**:
The one file, `FLEET.md`, where a project says what it is, where it is going and which legs its route has. Everything in it is optional. Fleet only reads its frontmatter and never writes it. `draft: true` means an agent wrote it and the captain has not checked it.

**Route**:
The ordered list of legs of one fleet. A fleet without a route works as before.

**Leg**:
One stage of a route, with a stable `id`, a `name`, a `state` (`done` or `open`), a `question` and an `exit`. A skipped leg is marked `done`.

**Current leg**:
The first open leg of a route. It is never stored.

**Destination**:
One line about where the project is going.

**Unrouted**:
A ship with no leg, or with a leg the route does not have.
