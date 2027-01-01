import io
import json
import unittest

from omniharness.infrastructure.logging import configure_logging
from omniharness.interfaces.schemas import MAX_FRAME_BYTES
from omniharness.server import CoreServer


class ServerTests(unittest.TestCase):
    def serve(self, data):
        logs, output = io.StringIO(), io.BytesIO()
        CoreServer(configure_logging(logs)).serve(io.BytesIO(data), output)
        return [json.loads(line) for line in output.getvalue().splitlines()], logs.getvalue()

    def test_multiple_frames_shutdown_and_logs(self):
        responses, logs = self.serve(
            b'{"jsonrpc":"2.0","method":"system.getInfo","id":1}\n'
            b'bad json\n'
            b'{"jsonrpc":"2.0","method":"system.ping","id":2}\n'
            b'{"jsonrpc":"2.0","method":"system.ping"}\n'
            b'{"jsonrpc":"2.0","method":"system.shutdown","id":3}\n'
            b'{"jsonrpc":"2.0","method":"system.ping","id":4}\n'
        )
        self.assertEqual([x["id"] for x in responses], [1, None, 2, 3])
        self.assertEqual(responses[0]["result"]["protocolVersion"], 1)
        self.assertEqual(responses[2]["result"], {"ok": True})
        self.assertEqual(responses[3]["result"], {"stopping": True})
        self.assertIn("Core started", logs)
        self.assertIn("Core stopped", logs)

    def test_eof_and_oversized_frame(self):
        responses, _ = self.serve(b"x" * (MAX_FRAME_BYTES + 5) + b'\n'
                                  b'{"jsonrpc":"2.0","method":"system.ping","id":1}\n')
        self.assertEqual(responses[0]["error"]["code"], -32700)
        self.assertEqual(responses[1]["result"], {"ok": True})

    def test_shutdown_notification(self):
        responses, _ = self.serve(b'{"jsonrpc":"2.0","method":"system.shutdown"}\n')
        self.assertEqual(responses, [])
