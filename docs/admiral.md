# Admiral

Status: levels 1 (launcher) and 2 (watch and relay) built. Steering from fleet and levels 3-4 are design only.

The admiral is a Claude session that does the captain's work across many ships. The captain decides how much it may do. Every ship it starts is a normal ship: its own session and its own terminal tab, so the captain can go to any of them.

## Levels

Build in this order. Each level works without the next one.

1. **Launcher.** `/admiral` reads a brief, lists the repos, and asks the captain to confirm. Then it starts one ship per repo through fleet, and exits.
2. **Gate answering.** The admiral answers some gates by a policy. It writes a shadow verdict on `gate-captain`.
3. **Follow-through.** After merge it waits for release, runs the e2e test in the acceptance environment, marks the ship done, and reports.
4. **Intake.** It checks the captain's list on a timer, proposes what to do, and starts work after the captain's yes.

## Level 1: launcher

- `/admiral` is a skill. It starts ships and exits. It does not stay to watch them. The new-ship form starts it too: "Start as: Admiral" opens it in its own tab, in the folder that holds the repos.
- It starts each ship with `POST /api/ships/new`, the same call as the new-ship form. Fleet stays the only place that starts ships.
- `quiet: true` on that call: no Ghostty raise and no tab focus. A batch would steal focus once per ship.
- The shared brief is one file in `~/.crew/<convoy>/brief.md`. Each ship's task text names its repo and points to that file.
- The repo list comes from the captain: names, or a folder plus a rule. The admiral prints the list and asks once. `--yes` skips the question.
- More than 4 ships: it warns and asks again. There is no queue.
- One failed start does not stop the others. The admiral lists each failure with the exact line to run again. It does not retry.
- Its output is one line per ship: name, repo, how to jump. The fleet sea shows the gates.

New lines in the `/crew` text, like `fleet:` and `linear:`:
- `convoy: <name>`: crew passes it to `crew-ship create --convoy`. `ship.json` gets a `convoy` field. Fleet shows it in the side panel. Old ships have no field.
- `auto: plan`: the first mate may skip the captain at `gate-spec` and `gate-tests`. Use it only when the plan is already clear, for example a spec from an earlier analysis. Reviews and tests still run.

## Hard limits

The admiral never does these alone, at any level. They go in its report for the captain's yes:
- merge an MR,
- post in the captain's name (MR comments, issue trackers, chat, pages outside the captain's own task list),
- touch production,
- answer `gate-captain`, until the captain hands it over (see below).

It may do anything local that can be undone.

## How it stays alive (level 2 and later)

The admiral session stays open in its own tab. It runs `crew-admiral-wait <convoy>` in the background. That script uses no tokens while it waits, and exits when a ship of the convoy is blocked or failed, or when all are done. The admiral handles it and starts the script again.

It reads and answers a ship through fleet: `POST /api/ships/<ship>/read` and `/api/ships/<ship>/send`. Fleet finds the ship's live pane, as jump back does, and uses herdr's `pane.read` and `pane.send_input`. It never starts a session. Answers go to the ship as `Captain (via admiral): ...`.

## Steering from fleet (after level 2)

Today the captain must go to the admiral's tab to see its questions and answer them. Fleet does not know about the admiral: the new-ship route does not track it as a ship. This feature lets the captain see and answer the admiral from fleet. The terminal tab still works the same way.

What the captain gets:
- A sign on the admiral when it waits for the captain. The admiral shows in the needs-captain panel, above the ships.
- The details of what it asks: one item per question, with the ship, the gate, the question, and the admiral's view and evidence.
- An answer box per item, and one box for free text, so the captain can also steer it ("stop the gallery-demo ship", "skip the review on docs-only ships").

How it works:
- The admiral writes its open questions to `~/.crew/<convoy>/admiral.json`, at the same time as its numbered report in the tab. Fields: `session` (the admiral's Claude session ID), `state` (`watching`, `waiting`, `done`), `asked` (time), and `items`. Each item has `n`, `ship`, `gate`, `question`, `view`, and `evidence` (links or paths).
- When the admiral handles an answer, it removes that item. When nothing is open, `state` goes back to `watching`.
- Fleet reads these files the same way it reads ship files: it polls them and never writes them.
- The captain's answer goes to the admiral's pane through the level 2 relay (`pane.send_input`), as `Captain (via fleet): <n>. <answer>`. Fleet finds the pane by the session ID in the file. Fleet never starts a session for this.
- The admiral treats an answer from fleet the same as one typed in its tab. The hard limits do not change.
- A convoy shows as one group in fleet. Its ships and the admiral are in that group.

Open questions:
- The admiral may wait inside `crew-admiral-wait`, not at its prompt. Text sent then goes to the queue. Does Claude Code read it on its next turn, or does the admiral need its own wake-up?
- Does fleet show the admiral's last few lines of output, like a ship's pane read, or only the items?
- Does fleet raise an alert when the admiral waits, or is the panel enough? Fleet has no notifications of its own today.

## Gates

- `gate-spec` and `gate-tests`: the admiral answers them only on ships with `auto: plan`. It writes why in `decisions.jsonl`.
- `gate-captain`: the captain answers. The admiral writes a shadow verdict first, from a real check (browser check, e2e on the dev server, visual diff), not from reading the diff alone. A repo with no such check gives no shadow verdict.
- Handing over `gate-captain`: per kind of task (for example dependency bumps or translation fixes), by the captain, after a good record (about 15 to 20 agreements, no miss). The admiral never promotes itself. Changes that touch sensitive data or auth stay with the captain.
- Any other gate: the admiral leaves it and lists it in its report.

## Records

- `~/.crew/<ticket>/decisions.jsonl`: one line per decision: `who`, `gate`, `verdict`, `reason`, `evidence`, `at`. Shadow verdicts go here too.
- `~/.fleet/admiral/<date>-<n>.md`: the admiral's reports.
- Fleet shows each ship's decisions in the side panel stepper.

## Review

- Crew keeps its own `review-spec` and `review-quality` agents.
- The admiral adds one independent review with review-workspace on the finished change. That review did not take part in building it.
- review-workspace needs a local-branch mode, because `gate-captain` comes before the MR exists. It never posts comments, so the local diff is enough.
- The bundle is built when a ship reaches `gate-captain`.
- The captain's comments in the workspace go back as a hand-off file. The admiral tells the first mate to run `address-review-feedback`. The fix shows as a new round.

## After merge (level 3)

- The admiral waits for the release check, then runs the e2e test in **acceptance**, never production.
- Each repo states its acceptance URL and test command in its docs. With no such section, the admiral skips the test and reports the gap.
- Green is not safe. Before the admiral lands or reports a stack of MRs, each MR needs its own independent verdict. Only the unbroken run of verified MRs from the root counts as done.

## Intake (level 4)

- Only items the captain marks for the admiral, for example `Delegate` = yes on a task row.
- The admiral proposes first. It starts work only after the captain's yes.
- Routing: a small file in each fleet maps a kind of report to a repo and a ship type. A triage step reads the report and picks a route. A second step reproduces the bug before any fix starts. A bug that does not reproduce goes back to the captain.
