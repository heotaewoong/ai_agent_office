"""공개 저장소 검사가 실제로 막는지, 그리고 걸린 낱말을 로그에 찍지 않는지 확인한다."""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

GUARD = Path(__file__).resolve().parents[1] / "public_guard.py"
TERM = "zebraquartzcompany"  # 이 시험에서만 쓰는 가짜 금지어
REALISH_KEY = "sk-" + "Q7f" + "X2mL9pRt4vN8wZ3kJ6hB1cD5"  # 진짜처럼 보이게 섞은 가짜 키


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        self.list = self.root.parent / (self.root.name + "-denylist.txt")
        self.list.write_text("# 시험용\n" + TERM + "\n", encoding="utf-8")
        self.env = {**os.environ, "PUBLIC_GUARD_DENYLIST_FILE": str(self.list), "PUBLIC_GUARD_DENYLIST": ""}
        self.git("init", "-q")
        self.git("config", "user.email", "tester@example.com")
        self.git("config", "user.name", "tester")
        (self.root / "ok.txt").write_text("hello\n", encoding="utf-8")
        self.git("add", ".")
        self.git("commit", "-qm", "first")

    def tearDown(self):
        self.dir.cleanup()
        self.list.unlink(missing_ok=True)

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)

    def guard(self, *args):
        return subprocess.run([sys.executable, str(GUARD), *args], cwd=self.root, env=self.env,
                              capture_output=True, text=True)

    def stage(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        self.git("add", name)

    def test_clean_change_passes(self):
        self.stage("notes.md", "우리 기능 설명\n")
        self.assertEqual(self.guard("--staged").returncode, 0)

    def test_private_term_is_blocked_without_echoing_it(self):
        self.stage("docs/plan.md", "참고: " + TERM.upper() + " 강의\n")
        result = self.guard("--staged")
        self.assertEqual(result.returncode, 1)
        self.assertIn("docs/plan.md:1", result.stderr)
        self.assertNotIn(TERM, (result.stdout + result.stderr).lower())

    def test_private_file_names_and_folders_are_blocked(self):
        self.stage("output/2026_note_PRIVATE.md", "x\n")
        self.stage("research_notes/a.md", "x\n")
        result = self.guard("--staged")
        self.assertEqual(result.returncode, 1)
        self.assertIn("PRIVATE", result.stderr)
        self.assertIn("research_notes/a.md", result.stderr)

    def test_realistic_secret_blocked_but_obvious_test_values_pass(self):
        self.stage("a.py", "KEY = '" + REALISH_KEY + "'\n")
        self.assertEqual(self.guard("--staged").returncode, 1)
        self.git("rm", "-q", "--cached", "a.py")
        self.stage("b.py", "FAKE = 'sk-abcdefghijklmnopqrstuvwxyz'\nTOKEN = 'xoxb-123456789012-secret'\n")
        self.assertEqual(self.guard("--staged").returncode, 0)

    def test_allow_pragma_skips_a_line(self):
        self.stage("c.py", "KEY = '" + REALISH_KEY + "'  # public-guard: allow\n")
        self.assertEqual(self.guard("--staged").returncode, 0)

    def test_server_address_hosts_are_blocked(self):
        self.stage("d.md", "https://10-1-2-3." + "sslip.io/api\n")  # 이 파일 자체가 걸리지 않게 나눠 쓴다
        self.assertEqual(self.guard("--staged").returncode, 1)

    def test_commit_message_and_push_range_are_checked(self):
        message = self.root / "msg.txt"
        message.write_text("Add " + TERM + " notes\n", encoding="utf-8")
        self.assertEqual(self.guard("--message-file", str(message)).returncode, 1)
        base = subprocess.run(["git", "rev-parse", "HEAD"], cwd=self.root, capture_output=True, text=True).stdout.strip()
        self.stage("e.md", TERM + "\n")
        self.git("commit", "-qm", "sneaky", "--no-verify")
        result = self.guard("--range", base + "..HEAD")
        self.assertEqual(result.returncode, 1)
        self.assertIn("e.md:1", result.stderr)

    def test_whole_tree_mode(self):
        self.assertEqual(self.guard("--all").returncode, 0)
        self.stage("f.md", TERM + "\n")
        self.git("commit", "-qm", "f", "--no-verify")
        self.assertEqual(self.guard("--all").returncode, 1)


if __name__ == "__main__":
    unittest.main()
