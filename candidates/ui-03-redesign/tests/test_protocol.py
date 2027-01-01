import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

from omniharness import __version__


class ProtocolProcessTests(unittest.TestCase):
    def test_real_module_process(self):
        source = Path(__file__).resolve().parents[1] / "src"
        messages = [
            {"jsonrpc": "2.0", "method": "system.getInfo", "id": 1},
            {"jsonrpc": "2.0", "method": "system.ping", "id": 2},
            {"jsonrpc": "2.0", "method": "system.shutdown", "id": 3},
        ]
        result = subprocess.run(
            [sys.executable, "-E", "-s", "-u", "-m", "omniharness"],
            cwd=source, input="\n".join(map(json.dumps, messages)) + "\n",
            capture_output=True, text=True, timeout=10, env=os.environ.copy()
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        replies = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual([r["id"] for r in replies], [1, 2, 3])
        self.assertEqual(replies[0]["result"]["applicationVersion"], __version__)
        self.assertEqual(replies[0]["result"]["supportedMethods"],
                         ["system.getInfo", "system.ping", "system.shutdown"])
        self.assertEqual(replies[1]["result"], {"ok": True})
        self.assertIn("Core started", result.stderr)
        self.assertIn("Core stopped", result.stderr)
