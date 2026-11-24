import atexit
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

BIN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bin")
MR = ["--repo", "/r/app", "--remote", "gitlab.com/g/app", "--worktree", "/w/app", "--branch", "feat/x"]


# An empty fleet home, so the real ~/.fleet never leaks into a test.
EMPTY_HOME = tempfile.mkdtemp()
atexit.register(shutil.rmtree, EMPTY_HOME, True)


def run(root, name, args, **env):
    full = {"PATH": os.environ["PATH"], "CREW_BOARD_ROOT": root, "CLAUDE_CODE_SESSION_ID": "first", "CREW_FLEET_HOME": EMPTY_HOME, **env}
    return subprocess.run([os.path.join(BIN, name), *args], env=full, capture_output=True, text=True)


def create(root, *extra):
    return run(root, "crew-ship", ["create", "abc-1", "--title", "Add x", "--fleet", "app", *extra, *MR])


def scout(root, *extra):
    return run(root, "crew-ship", ["scout", "s-1", "--title", "Login 500", "--fleet", "app", *extra])


def ship(root, name="abc-1"):
    with open(f"{root}/{name}/ship.json") as f:
        return json.load(f)


class CrewShip(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = self.dir.name

    def tearDown(self):
        self.dir.cleanup()

    def test_bad_input_is_refused_and_nothing_is_written(self):
        base = ["--title", "t", "--fleet", "f", *MR]
        for args in (
            ["create", "a/b", *base],
            ["create", "abc-1", "--title", " ", "--fleet", "f", *MR],
            ["create", "abc-1", "--title", "t", "--fleet", "f", *[v.replace("gitlab.com/g/app", "https://x.com/a") for v in MR]],
            ["create", "abc-1", "--title", "t", "--fleet", "f", *[v.replace("/w/app", "w/app") for v in MR]],
            ["create", "abc-1", *base, "--task", "nope"],
        ):
            self.assertNotEqual(run(self.root, "crew-ship", args).returncode, 0, args)
        self.assertEqual(os.listdir(self.root), [])

    def test_valid_ship_file_add_mr_and_url(self):
        self.assertEqual(create(self.root).returncode, 0)
        data = ship(self.root)
        self.assertEqual((data["version"], data["ship"], data["task"], data["session"]["id"]), (1, "abc-1", None, "first"))
        self.assertEqual(data["mrs"][0]["url"], None)
        self.assertNotEqual(create(self.root).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "abc-1", *MR]).returncode, 0)
        self.assertEqual([m["n"] for m in ship(self.root)["mrs"]], [1, 2])
        for n, url in (("2", "nope"), ("3", "https://x.com/mr/3")):
            self.assertNotEqual(run(self.root, "crew-ship", ["url", "abc-1", n, url]).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["url", "abc-1", "2", "https://x.com/mr/2"]).returncode, 0)
        self.assertEqual(ship(self.root)["mrs"][1]["url"], "https://x.com/mr/2")

    def test_status_refreshes_session_but_not_in_a_sub_agent(self):
        create(self.root)
        status = lambda **env: run(self.root, "crew-status", ["--run", f"{self.root}/abc-1-mr1", "red", "running", "--order", "1"], **env)
        self.assertEqual(status(CLAUDE_CODE_SESSION_ID="second").returncode, 0)
        self.assertEqual(ship(self.root)["session"]["id"], "second")
        status(CLAUDE_CODE_SESSION_ID="child", CLAUDE_CODE_CHILD_SESSION="1")
        self.assertEqual(ship(self.root)["session"]["id"], "second")

    def test_status_without_a_ship_file_writes_only_the_status_file(self):
        self.assertEqual(run(self.root, "crew-status", ["--run", f"{self.root}/xyz-mr1", "red", "running", "--order", "1"]).returncode, 0)
        self.assertEqual(os.listdir(self.root), ["xyz-mr1"])

    def test_scout_writes_a_ship_file_with_no_mrs(self):
        r = scout(self.root)
        self.assertEqual(r.returncode, 0, r.stderr)
        data = ship(self.root, "s-1")
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["ship"], "s-1")
        self.assertEqual(data["title"], "Login 500")
        self.assertEqual(data["fleet"], "app")
        self.assertEqual(data["task"], None)
        self.assertEqual(data["kind"], "scout")
        self.assertEqual(data["outcome"], None)
        self.assertEqual(data["mrs"], [])
        self.assertEqual(data["session"]["id"], "first")
        self.assertTrue(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", data["created"]))

    def test_scout_refuses_bad_input_and_writes_nothing(self):
        for args in (
            ["scout", "a/b", "--title", "t", "--fleet", "f"],
            ["scout", "s-1", "--title", " ", "--fleet", "f"],
            ["scout", "s-1", "--title", "t", "--fleet", " "],
            ["scout", "s-1", "--title", "t", "--fleet", "f", "--task", "nope"],
        ):
            self.assertNotEqual(run(self.root, "crew-ship", args).returncode, 0, args)
        self.assertEqual(os.listdir(self.root), [])
        self.assertEqual(scout(self.root).returncode, 0)
        self.assertNotEqual(scout(self.root).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["mrs"], [])

    def test_scout_takes_no_mr_options(self):
        for pair in (["--repo", "/r/app"], ["--remote", "gitlab.com/g/app"], ["--worktree", "/w/app"], ["--branch", "b"]):
            self.assertNotEqual(scout(self.root, *pair).returncode, 0, pair)
        self.assertEqual(os.listdir(self.root), [])
        self.assertEqual(scout(self.root).returncode, 0)

    def test_create_keeps_a_convoy_name_and_refuses_a_bad_one(self):
        self.assertEqual(create(self.root, "--convoy", "translations-1").returncode, 0)
        self.assertEqual(ship(self.root)["convoy"], "translations-1")
        self.assertNotEqual(run(self.root, "crew-ship", ["create", "abc-2", "--title", "t", "--fleet", "f", "--convoy", "../x", *MR]).returncode, 0)

    def test_create_without_a_convoy_writes_no_convoy_field(self):
        self.assertEqual(create(self.root).returncode, 0)
        self.assertNotIn("convoy", ship(self.root))

    def test_create_writes_kind_ship_and_no_outcome(self):
        self.assertEqual(create(self.root).returncode, 0)
        data = ship(self.root)
        self.assertEqual(data["kind"], "ship")
        self.assertEqual(data["outcome"], None)

    def test_outcome_refuses_a_ship_that_is_not_a_scout(self):
        self.assertEqual(create(self.root).returncode, 0)
        self.assertNotEqual(run(self.root, "crew-ship", ["outcome", "abc-1", "not a bug"]).returncode, 0)
        self.assertEqual(ship(self.root)["outcome"], None)

    def test_add_mr_on_a_scout_makes_mr_one_and_clears_the_outcome(self):
        self.assertEqual(scout(self.root).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["outcome", "s-1", "not a bug"]).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "s-1", *MR]).returncode, 0)
        data = ship(self.root, "s-1")
        self.assertEqual([m["n"] for m in data["mrs"]], [1])
        self.assertEqual(data["mrs"][0]["branch"], "feat/x")
        self.assertEqual(data["kind"], "scout")
        self.assertEqual(data["outcome"], None)

    def test_add_mr_sets_the_task_only_when_the_ship_has_none(self):
        self.assertEqual(scout(self.root).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "s-1", "--task", "https://linear.app/x/issue/A-1", *MR]).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["task"], "https://linear.app/x/issue/A-1")
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "s-1", "--task", "https://linear.app/x/issue/A-2", *MR]).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["task"], "https://linear.app/x/issue/A-1")

    def test_outcome_sets_the_line_and_refuses_an_empty_one(self):
        self.assertNotEqual(run(self.root, "crew-ship", ["outcome", "s-1", "gone"]).returncode, 0)
        self.assertEqual(os.listdir(self.root), [])
        self.assertEqual(scout(self.root).returncode, 0)
        self.assertEqual(run(self.root, "crew-ship", ["outcome", "s-1", "not a bug: config issue on acc"]).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["outcome"], "not a bug: config issue on acc")
        for line in ("", "   "):
            self.assertNotEqual(run(self.root, "crew-ship", ["outcome", "s-1", line]).returncode, 0, repr(line))
        self.assertEqual(ship(self.root, "s-1")["outcome"], "not a bug: config issue on acc")

    def test_every_ship_write_refreshes_the_session_but_not_in_a_sub_agent(self):
        def sid(args, **env):
            self.assertEqual(run(self.root, "crew-ship", args, **env).returncode, 0, args)
            return ship(self.root, "s-1")["session"]["id"]

        self.assertEqual(sid(["scout", "s-1", "--title", "t", "--fleet", "f"], CLAUDE_CODE_SESSION_ID="a"), "a")
        self.assertEqual(sid(["outcome", "s-1", "nothing to fix"], CLAUDE_CODE_SESSION_ID="b"), "b")
        self.assertEqual(sid(["add-mr", "s-1", *MR], CLAUDE_CODE_SESSION_ID="c"), "c")
        self.assertEqual(sid(["url", "s-1", "1", "https://x.com/mr/1"], CLAUDE_CODE_SESSION_ID="d"), "d")
        self.assertEqual(sid(["add-mr", "s-1", *MR], CLAUDE_CODE_SESSION_ID="e", CLAUDE_CODE_CHILD_SESSION="1"), "d")
        self.assertEqual(create(self.root).returncode, 0)
        self.assertEqual(ship(self.root)["session"]["id"], "first")

    def test_a_main_session_that_is_flagged_child_still_refreshes_the_session(self):
        self.assertEqual(run(self.root, "crew-ship", ["scout", "s-1", "--title", "t", "--fleet", "f"], CLAUDE_CODE_SESSION_ID="a").returncode, 0)
        env = {"CLAUDE_CODE_SESSION_ID": "after-clear", "CLAUDE_CODE_CHILD_SESSION": "1", "CLAUDE_CODE_SESSION_ATTENDED": "1"}
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "s-1", *MR], **env).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["session"]["id"], "after-clear")

    def test_create_and_scout_write_the_session_also_in_a_sub_agent(self):
        env = {"CLAUDE_CODE_SESSION_ID": "child", "CLAUDE_CODE_CHILD_SESSION": "1"}
        self.assertEqual(run(self.root, "crew-ship", ["create", "abc-1", "--title", "t", "--fleet", "f", *MR], **env).returncode, 0)
        self.assertEqual(ship(self.root)["session"]["id"], "child")
        self.assertEqual(run(self.root, "crew-ship", ["scout", "s-1", "--title", "t", "--fleet", "f"], **env).returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["session"]["id"], "child")

    def test_cursor_records_its_own_chat_and_ignores_a_leaked_claude_session(self):
        env = {"CLAUDE_CODE_SESSION_ID": "leaked", "CURSOR_AGENT": "1", "CURSOR_CONVERSATION_ID": "chat-1"}
        self.assertEqual(run(self.root, "crew-ship", ["create", "abc-1", "--title", "t", "--fleet", "f", *MR], **env).returncode, 0)
        self.assertEqual(ship(self.root)["session"], {"id": "chat-1", "updated": ship(self.root)["session"]["updated"], "agent": "cursor"})
        self.assertEqual(run(self.root, "crew-ship", ["add-mr", "abc-1", *MR], **env).returncode, 0)
        self.assertEqual(ship(self.root)["session"]["id"], "chat-1")

    def test_an_old_file_with_no_kind_still_works(self):
        self.assertEqual(create(self.root).returncode, 0)
        path = f"{self.root}/abc-1/ship.json"
        with open(path) as f:
            data = json.load(f)
        data.pop("kind", None)
        data.pop("outcome", None)
        with open(path, "w") as f:
            json.dump(data, f)
        first = data["mrs"][0]
        r = run(self.root, "crew-ship", ["add-mr", "abc-1", *MR])
        self.assertEqual(r.returncode, 0, r.stderr)
        after = ship(self.root)
        self.assertEqual(after["kind"], "ship")
        self.assertEqual([m["n"] for m in after["mrs"]], [1, 2])
        self.assertEqual(after["mrs"][0], first)
        r = run(self.root, "crew-ship", ["url", "abc-1", "2", "https://x.com/mr/2"])
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_admiral_writes_the_session_and_keeps_created_on_a_refresh(self):
        args = ["admiral", "c-1", "--fleet", "Work", "--folder", "/work"]
        self.assertEqual(run(self.root, "crew-ship", args, CLAUDE_CODE_SESSION_ID="s-one").returncode, 0)
        first = json.load(open(f"{self.root}/c-1/admiral.json"))
        self.assertEqual([first["convoy"], first["fleet"], first["folder"], first["session"]["id"]], ["c-1", "Work", "/work", "s-one"])
        self.assertEqual(run(self.root, "crew-ship", args, CLAUDE_CODE_SESSION_ID="s-two").returncode, 0)
        second = json.load(open(f"{self.root}/c-1/admiral.json"))
        self.assertEqual([second["session"]["id"], second["created"]], ["s-two", first["created"]])
        self.assertFalse(os.path.exists(f"{self.root}/c-1/ship.json"))

    def test_admiral_needs_a_session_and_an_absolute_folder(self):
        self.assertNotEqual(run(self.root, "crew-ship", ["admiral", "c-1", "--fleet", "W", "--folder", "/w"], CLAUDE_CODE_SESSION_ID="").returncode, 0)
        self.assertNotEqual(run(self.root, "crew-ship", ["admiral", "c-1", "--fleet", "W", "--folder", "rel"], CLAUDE_CODE_SESSION_ID="s").returncode, 0)


GOOD = """---
name: Example game
summary: "One line: what it is."
destination: 'Somewhere nice'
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
  - id: polish
    name: Polish
    state: open
    question: Does it feel finished?
    exit: Ship it
---

## Context

Free prose.
"""

OPEN_B = "---\nlegs:\n  - id: a\n    state: done\n  - id: b\n    state: open\n---\n"

# (brief text, id the TS parser's readBrief(...).currentLeg gives, or None). Held by hand.
SAMPLES = [
    (GOOD, "playtest"),
    (GOOD.replace("\n", "\r\n"), "playtest"),
    ("---\nlegs:\n- id: a\n  state: done\n- id: b\n  state: open\nsummary: after\n---\n", "b"),
    ('---\nsummary: plain # note\nlegs:\n  - id: a # c\n    state: open # c\n---\n', "a"),
    ('---\nlegs:\n  - id: "q1"\n    state: "OPEN"\n---\n', "q1"),
    ("---\nlegs:\n  - id: a\n    state: Open\n---\n", "a"),
    (OPEN_B.replace("done", "d\u00ff").encode("latin-1"), "b"),  # invalid UTF-8 byte: read with a replacement char
    ("\ufeff" + OPEN_B, "b"),
    ("---\nlegs: []\nsummary: s\n---\n", None),
    ("---\nsummary: s\n---\n", None),
    ("---\nlegs:\n  - id: a\n    state: done\n  - id: b\n    state: done\n---\n", None),
    ("---\nlegs:\n  - state: open\n---\n", None),
    ("---\nlegs:\n  - id: a\n---\n", None),
    # broken: no leg, and a warning
    ("---\nlegs:\n  - id: a\n    state: open\n", None),
    ("no frontmatter\n", None),
    ("---\nlegs: nope\n---\n", None),
    ("---\nsummary: 'open\n---\n", None),
    ("---\nwhat\n---\n", None),
    ("---\nlegs:\n  - id: a\n    oops\n---\n", None),
    ("---\nsummary: s\u2028x\n---\n", None),
    (b"---\nsummary: s\rx\nlegs:\n  - id: a\n    state: open\n---\n", None),
    ("---\nsummar\u00e9: s\n---\n", None),
]
BROKEN = [t for t, _ in SAMPLES[13:]]


class CrewShipLeg(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = self.dir.name + "/crew"
        self.home = self.dir.name + "/fleet-home"
        self.repo = self.dir.name + "/repo"
        os.makedirs(self.home)
        os.makedirs(self.repo)
        self.fleets = {}

    def tearDown(self):
        self.dir.cleanup()

    def write_fleets(self):
        with open(f"{self.home}/fleets.json", "w") as f:
            json.dump(self.fleets, f)

    def with_brief(self, text, fleet="app", **extra):
        repo = f"{self.dir.name}/repo-{fleet}"
        os.makedirs(repo, exist_ok=True)
        if text is not None:
            with open(f"{repo}/FLEET.md", "wb") as f:
                f.write(text if isinstance(text, bytes) else text.encode("utf-8"))
        self.fleets[fleet] = {"repos": [repo], **extra}
        self.write_fleets()
        return f"{repo}/FLEET.md"

    def env(self, **extra):
        return {"CREW_FLEET_HOME": self.home, **extra}

    def mk(self, kind="create", fleet="app", name="abc-1", *extra, **env):
        env = self.env(**env)
        if kind == "create":
            return run(self.root, "crew-ship", ["create", name, "--title", "Add x", "--fleet", fleet, *extra, *MR], **env)
        return run(self.root, "crew-ship", ["scout", name, "--title", "Login 500", "--fleet", fleet, *extra], **env)

    def control(self):
        """A good brief on another fleet must give a leg, so a no-leg result is not just 'crew-ship does nothing'."""
        self.with_brief(OPEN_B, fleet="ctl")
        r = self.mk("create", "ctl", "ctl-1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root, "ctl-1").get("leg"), "b")

    def test_leg_flag_is_written_as_is_on_create_and_scout_and_the_brief_is_ignored(self):
        self.with_brief(OPEN_B)
        r = self.mk("create", "app", "abc-1", "--leg", "custom")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root)["leg"], "custom")
        r = self.mk("scout", "app", "s-1", "--leg", "other")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root, "s-1")["leg"], "other")

    def test_leg_flag_wins_even_when_the_brief_is_broken_and_gives_no_warning(self):
        self.with_brief("---\nlegs: nope\n---\n")
        r = self.mk("create", "app", "abc-1", "--leg", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root)["leg"], "x")
        self.assertEqual(r.stderr, "")

    def test_an_empty_leg_is_refused_and_nothing_is_written(self):
        self.with_brief(OPEN_B)
        self.assertEqual(self.mk("create", "app", "ok-1", "--leg", "x").returncode, 0)  # --leg exists
        for kind, name in (("create", "abc-1"), ("scout", "s-1")):
            for value in ("", "  "):
                r = self.mk(kind, "app", name, "--leg", value)
                self.assertNotEqual(r.returncode, 0, (kind, value))
                self.assertIn("leg", r.stderr.lower(), (kind, value))
        self.assertEqual(os.listdir(self.root), ["ok-1"])

    def test_add_mr_url_and_outcome_do_not_take_leg(self):
        self.assertEqual(self.mk("scout", "app", "s-1", "--leg", "x").returncode, 0)
        for args in (["add-mr", "s-1", "--leg", "y", *MR], ["outcome", "s-1", "x", "--leg", "y"], ["url", "s-1", "1", "https://x.com/m", "--leg", "y"]):
            self.assertNotEqual(run(self.root, "crew-ship", args, **self.env()).returncode, 0, args)
        self.assertEqual(ship(self.root, "s-1")["leg"], "x")

    def test_leg_defaults_from_the_first_repo_brief_on_create_and_scout(self):
        self.with_brief(GOOD)
        self.assertEqual(self.mk("create").returncode, 0)
        self.assertEqual(ship(self.root)["leg"], "playtest")
        self.assertEqual(self.mk("scout", "app", "s-1").returncode, 0)
        self.assertEqual(ship(self.root, "s-1")["leg"], "playtest")

    def test_only_the_first_repo_is_looked_at(self):
        self.with_brief(OPEN_B)
        os.makedirs(f"{self.dir.name}/second")
        with open(f"{self.dir.name}/second/FLEET.md", "w") as f:
            f.write("---\nlegs:\n  - id: z\n    state: open\n---\n")
        self.fleets["app"]["repos"].append(f"{self.dir.name}/second")
        self.write_fleets()
        self.assertEqual(self.mk().returncode, 0)
        self.assertEqual(ship(self.root)["leg"], "b")

    def test_a_brief_path_wins_over_repos_and_expands_the_home_dir(self):
        self.with_brief("---\nlegs:\n  - id: from-repo\n    state: open\n---\n")
        fake_home = self.dir.name + "/home"
        os.makedirs(f"{fake_home}/docs")
        with open(f"{fake_home}/docs/brief.md", "w") as f:
            f.write("---\nlegs:\n  - id: from-brief\n    state: open\n---\n")
        self.fleets["app"]["brief"] = "~/docs/brief.md"
        self.write_fleets()
        r = self.mk(HOME=fake_home)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root)["leg"], "from-brief")
        self.fleets["app"]["brief"] = f"{fake_home}/docs/brief.md"
        self.write_fleets()
        self.assertEqual(self.mk("create", "app", "abc-2").returncode, 0)
        self.assertEqual(ship(self.root, "abc-2")["leg"], "from-brief")

    def test_an_empty_or_non_string_brief_path_falls_back_to_repos(self):
        self.with_brief(OPEN_B)
        for i, bad in enumerate(("", 5, None)):
            self.fleets["app"]["brief"] = bad
            self.write_fleets()
            self.assertEqual(self.mk("create", "app", f"abc-{i}").returncode, 0)
            self.assertEqual(ship(self.root, f"abc-{i}").get("leg"), "b", repr(bad))

    def test_skips_done_legs_takes_the_first_open_with_quoted_ids_and_comments(self):
        text = '---\n# a comment line\nsummary: s\nlegs:\n  - id: "one"\n    state: done\n  # mid comment\n  - id: \'two\' # note\n    state: Open\n  - id: three\n    state: open\n---\n'
        self.with_brief(text)
        self.assertEqual(self.mk().returncode, 0)
        self.assertEqual(ship(self.root)["leg"], "two")

    def test_no_leg_key_and_exit_zero_when_there_is_no_brief_to_read(self):
        # no fleets.json at all
        r = self.mk("create", "app", "abc-1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("leg", ship(self.root))
        self.assertEqual(r.stderr, "")
        # fleets.json that is not an object, and one without the fleet
        bads = ("[]", "nope", '"x"', "{}", '{"other": {"repos": ["/nowhere"]}}', '{"app": {}}', '{"app": {"repos": []}}', '{"app": {"repos": [""]}}', '{"app": {"repos": [5]}}', '{"app": "x"}')
        for i, bad in enumerate(bads):
            with open(f"{self.home}/fleets.json", "w") as f:
                f.write(bad)
            name = f"n-{i}"
            r = self.mk("create", "app", name)
            self.assertEqual(r.returncode, 0, (bad, r.stderr))
            self.assertNotIn("leg", ship(self.root, name), bad)
            self.assertEqual(r.stderr, "", bad)
        self.control()

    def test_no_leg_key_when_the_brief_file_is_missing_or_has_no_legs(self):
        self.with_brief(None)
        r = self.mk("create", "app", "abc-1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("leg", ship(self.root))
        self.assertEqual(r.stderr, "")
        for i, text in enumerate(("---\nsummary: s\n---\n", "---\nlegs: []\n---\n")):
            self.with_brief(text)
            r = self.mk("create", "app", f"abc-{i + 2}")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("leg", ship(self.root, f"abc-{i + 2}"))
            self.assertEqual(r.stderr, "")
        self.control()

    def test_all_legs_done_or_open_leg_without_an_id_gives_no_leg_and_no_warning(self):
        for i, text in enumerate(("---\nlegs:\n  - id: a\n    state: done\n  - id: b\n    state: done\n---\n", "---\nlegs:\n  - state: open\n---\n")):
            self.with_brief(text)
            r = self.mk("create", "app", f"abc-{i}")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("leg", ship(self.root, f"abc-{i}"))
            self.assertEqual(r.stderr, "")
        self.control()

    def test_a_broken_brief_warns_once_on_stderr_and_still_writes_the_ship(self):
        for i, text in enumerate(("---\nlegs:\n  - id: a\n    state: open\n", "---\nlegs: nope\n---\n")):
            path = self.with_brief(text)
            name = f"abc-{i}"
            r = self.mk("create", "app", name)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(r.stderr, f"crew-ship: warning: brief unreadable: {path}\n")
            data = ship(self.root, name)
            self.assertNotIn("leg", data)
            self.assertEqual(data["ship"], name)
        r = self.mk("scout", "app", "s-1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("warning: brief unreadable", r.stderr)
        self.assertNotIn("leg", ship(self.root, "s-1"))

    def test_an_unreadable_brief_file_warns(self):
        path = self.with_brief(OPEN_B)
        os.remove(path)
        os.mkdir(path)  # a directory: exists, cannot be read as a file
        r = self.mk()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(f"warning: brief unreadable: {path}", r.stderr)
        self.assertNotIn("leg", ship(self.root))

    def test_add_mr_leaves_the_leg_alone(self):
        self.with_brief(OPEN_B)
        self.assertEqual(self.mk().returncode, 0)
        self.assertEqual(ship(self.root)["leg"], "b")
        self.with_brief("---\nlegs:\n  - id: later\n    state: open\n---\n")
        r = run(self.root, "crew-ship", ["add-mr", "abc-1", *MR], **self.env())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(ship(self.root)["leg"], "b")
        self.assertEqual(len(ship(self.root)["mrs"]), 2)

    def test_a_ship_without_a_brief_keeps_exactly_the_old_keys(self):
        self.control()
        self.assertEqual(self.mk().returncode, 0)
        data = ship(self.root)
        self.assertEqual(sorted(data), ["created", "fleet", "kind", "mrs", "outcome", "session", "ship", "task", "title", "version"])

    def test_the_help_of_create_and_scout_lists_leg(self):
        for cmd in ("create", "scout"):
            r = run(self.root, "crew-ship", [cmd, "--help"], **self.env())
            self.assertIn("--leg", r.stdout + r.stderr, cmd)

    def test_same_first_open_leg_as_the_fleet_brief_parser(self):
        for i, (text, want) in enumerate(SAMPLES):
            path = self.with_brief(text)
            name = f"abc-{i}"
            r = self.mk("create", "app", name)
            self.assertEqual(r.returncode, 0, (i, r.stderr))
            self.assertEqual(ship(self.root, name).get("leg"), want, (i, text))
            self.assertEqual("brief unreadable" in r.stderr, text in BROKEN, (i, r.stderr))
            if text in BROKEN:
                self.assertIn(path, r.stderr)
        self.control()


if __name__ == "__main__":
    unittest.main()
