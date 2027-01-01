"""Offline handoff regression test using only temporary local Git repositories."""
import contextlib
import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

api = runpy.run_path(str(Path(__file__).with_name("local-codex.py")))
git = api["git"]


class Handoff(unittest.TestCase):
    def test_checkpoint_and_choices(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.chdir(tmp):
            def reply(*args, cwd, **kwargs):
                Path(cwd, "status.txt").write_text('{"0":"@both","1":"@theirs"}')
                return api["subprocess"].CompletedProcess([], 0)

            hunk = "<<<<<<< HEAD\nfork\n=======\nupstream\n>>>>>>> tag\n"
            files = {str(i): {"text": "header\n" + hunk * 2, "stages": {}} for i in range(30)}
            req = {"files": files, "context": "", "rules": ""}
            with patch.object(api["subprocess"], "run", side_effect=reply) as run:
                single = {**req, "files": {"first": files["0"]}}
                self.assertEqual(api["solve"](single)["first"], "header\nfork\nupstream\nupstream\n")
                api["solve"](single)
                self.assertEqual(run.call_count, 1)
            with patch.dict(api["solve"].__globals__, solve_batch=lambda part: {
                    k: "resolved" for k in part["files"]}):
                self.assertEqual(len(api["solve"](req)), 30)
                self.assertGreaterEqual(len(list(Path.cwd().glob("batch-*"))), 3)

    def test_partial_batch_never_publishes_and_retries_only_uncertain_file(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.chdir(tmp):
            replies = iter(['{"0":"@ours","1":null}', '{"0":"@theirs"}'])

            def reply(*args, cwd, **kwargs):
                Path(cwd, "status.txt").write_text(next(replies))
                return api["subprocess"].CompletedProcess([], 0)

            hunk = "<<<<<<< HEAD\nfork\n=======\nupstream\n>>>>>>> tag\n"
            files = {name: {"text": hunk, "stages": {}} for name in ["a.ts", "b.ts"]}
            req = {"files": files, "context": "", "rules": ""}
            with patch.object(api["subprocess"], "run", side_effect=reply) as run:
                with self.assertRaises(ValueError):
                    api["solve"](req)
                self.assertEqual(api["solve"](req), {"a.ts": "fork\n", "b.ts": "upstream\n"})
                self.assertNotIn(b"a.ts", run.call_args.kwargs["input"])
                self.assertIn(b"b.ts", run.call_args.kwargs["input"])

    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.chdir(tmp):
            remote = str(Path(tmp) / "mail.git")
            git("init", "--bare", remote)
            git("init", "-b", "main")
            git("config", "user.name", "Test")
            git("config", "user.email", "test@example.com")
            git("remote", "add", "origin", remote)
            path = Path("hello.txt")
            for branch, text in [("main", "Hello"), ("other", "Hello world!"), ("main", "Hello Ryan")]:
                if branch == "other":
                    git("checkout", "-b", branch)
                elif path.exists():
                    git("checkout", branch)
                path.write_bytes((text+"\n").encode())
                git("add", "hello.txt")
                git("commit", "-m", "fixture")
            with self.assertRaises(api["subprocess"].CalledProcessError):
                git("merge", "other")
            payload = api["packet"]("merge", "Use Ryan and keep the exclamation mark.")
            key = hashlib.sha256(payload).hexdigest()
            api["publish"](remote, api["QUEUE"]+key, payload)
            files = json.loads(payload)["files"]
            for bad in [{}, {"hello.txt": None}, {"hello.txt": "<<<<<<< HEAD\n"}]:
                with self.assertRaises(ValueError):
                    api["validate"](files, bad)
            with patch.dict(api["worker"].__globals__, solve=lambda req: {"hello.txt": "Hello Ryan!\n"}):
                api["worker"](remote)
            api["resolve"]("merge", "Use Ryan and keep the exclamation mark.")
            self.assertEqual(path.read_text(), "Hello Ryan!\n")
            self.assertFalse(git("ls-files", "-u"))
            self.assertFalse(api["refs"](remote))


if __name__ == "__main__":
    unittest.main()
