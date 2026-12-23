import runpy
import tempfile
import unittest
from pathlib import Path

tool = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/share-skills.py"))


class Sharing(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.library = self.home / "library"
        self.library.mkdir()
        self.roots = [self.home / d for d in tool["AGENTS"].values()]

    def make(self, root, name="demo"):
        folder = root / name
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(f"---\nname: {name}\ndescription: Demo\n---\n")
        return folder

    def sync(self, apply=True, discover=True, **config):
        return tool["sync"](self.home, self.library, apply, discover, config)

    def test_dry_run_then_link(self):
        src = self.make(self.library)
        self.assertTrue(self.sync(False))
        self.assertFalse(self.roots[0].exists())
        self.assertFalse(self.sync())
        self.assertFalse(self.sync(False))
        self.assertTrue(all((d / "demo").samefile(src) for d in self.roots))

    def test_agent_origin_and_exclusions(self):
        src = self.make(self.roots[0])
        self.make(self.roots[0], "private").joinpath(".agent-local").touch()
        self.make(self.roots[0], "skip")
        self.make(self.roots[0], "synced")
        self.assertFalse(self.sync(exclude=["skip"]))
        self.assertEqual([p.name for p in self.library.iterdir()], ["demo"])
        self.assertTrue((self.roots[-1] / "demo").samefile(src))

    def test_conflicts_and_override(self):
        for root in self.roots[:2]:
            self.make(root)
        self.assertTrue(self.sync())
        self.assertFalse((self.library / "demo").exists())
        self.assertFalse(self.sync(overrides=["claude/demo"]))
        self.assertFalse((self.roots[1] / "demo").is_symlink())
        self.assertTrue(self.sync())

    def test_dangling(self):
        self.make(self.library)
        self.roots[1].mkdir(parents=True)
        dst = self.roots[1] / "demo"
        dst.symlink_to(self.home / "missing")
        self.assertTrue(self.sync())
        self.assertEqual(dst.resolve(), self.home / "missing")

    def test_skip_managed_and_reject_mismatch(self):
        doc = self.make(self.library, "managed") / "SKILL.md"
        doc.write_text(doc.read_text() + "<!-- texttext:managed-skill -->")
        self.assertFalse(self.sync())
        (self.make(self.library) / "SKILL.md").write_text("---\nname: other\n---\n")
        self.assertTrue(self.sync())
        self.assertFalse(any(root.exists() for root in self.roots))
