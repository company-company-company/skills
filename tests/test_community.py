import runpy
import unittest
from pathlib import Path

preview = runpy.run_path(str(Path(__file__).resolve().parents[1] /
                             "skills/community/scripts/check.py"))["preview"]


class Messages(unittest.TestCase):
    def test_offset(self):
        self.assertEqual(preview("At {time}", "2027-01-01T02:00+02:00"),
                         preview("At {time}", "2027-01-01T00:00Z"))
        with self.assertRaises(ValueError):
            preview("At {time}", "2027-01-01T02:00")

    def test_review(self):
        for body in ("@here", "@everyone", "<@123>", "<@&123>", "discord.gg/example",
                     "{time}", "🎉" * 1001):
            self.assertTrue(preview(body)[2], body)
        self.assertFalse(preview("The new build is ready.")[2])
