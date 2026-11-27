import json
import os
import subprocess
import tempfile
import unittest

BIN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bin", "crew-note")


class CrewNoteTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()

    def note(self, *args, run=None):
        return subprocess.run([BIN, *args, "--run", run or f"{self.root}/ENG-1-mr2"], capture_output=True, text=True)

    def lines(self):
        with open(f"{self.root}/ENG-1/decisions.jsonl") as f:
            return [json.loads(l) for l in f]

    def test_notes_go_to_the_ship_folder_one_line_each(self):
        self.assertEqual(self.note("Created ENG-2 for the logout bug", "--link", "https://linear.app/x/ENG-2").returncode, 0)
        self.assertEqual(self.note("Captain chose the drawer layout", "--who", "captain").returncode, 0)
        first, second = self.lines()
        self.assertEqual((first["who"], first["note"], first["links"]), ("first-mate", "Created ENG-2 for the logout bug", ["https://linear.app/x/ENG-2"]))
        self.assertRegex(first["at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual((second["who"], second["links"]), ("captain", []))

    def test_empty_or_long_notes_are_refused(self):
        self.assertNotEqual(self.note("  ").returncode, 0)
        self.assertNotEqual(self.note("x" * 201).returncode, 0)
        self.assertFalse(os.path.exists(f"{self.root}/ENG-1/decisions.jsonl"))


if __name__ == "__main__":
    unittest.main()
