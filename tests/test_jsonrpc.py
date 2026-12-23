import io
import json
import unittest

from omniharness.infrastructure.logging import configure_logging
from omniharness.interfaces.jsonrpc import JsonRpcDispatcher


class DispatcherTests(unittest.TestCase):
    def setUp(self):
        self.logs = io.StringIO()
        self.calls = 0

        def ping():
            self.calls += 1
            return {"ok": True}

        def fail():
            raise ValueError("private diagnostic")

        self.dispatcher = JsonRpcDispatcher(
            {"system.ping": ping, "test.fail": fail}, configure_logging(self.logs)
        )

    def handle(self, value):
        return self.dispatcher.handle(json.dumps(value).encode())

    def request(self, method="system.ping", **fields):
        return {"jsonrpc": "2.0", "method": method, "id": "request", **fields}

    def test_request_ids_preserved(self):
        for request_id in ("中文", 0, 1.5, None):
            with self.subTest(request_id=request_id):
                self.assertEqual(self.handle(self.request(id=request_id)), {
                    "jsonrpc": "2.0", "id": request_id, "result": {"ok": True}
                })

    def test_parse_error(self):
        for raw in (b"{", b"\xff", b'{"id":NaN}', b"Infinity"):
            self.assertEqual(self.dispatcher.handle(raw)["error"]["code"], -32700)

    def test_invalid_requests(self):
        for value in (None, 3, {}, [], self.request(id=True), self.request(id={}),
                      {"jsonrpc": "1.0", "method": "system.ping"}, {"jsonrpc": "2.0", "method": 7}):
            with self.subTest(value=value):
                self.assertEqual(self.handle(value)["error"]["code"], -32600)

    def test_method_not_found(self):
        self.assertEqual(self.handle(self.request("unknown"))["error"]["code"], -32601)

    def test_invalid_params(self):
        for params in (None, True, 1, "text", [1], {"unexpected": 1}):
            self.assertEqual(self.handle(self.request(params=params))["error"]["code"], -32602)
        for params in ({}, []):
            self.assertEqual(self.handle(self.request(params=params))["result"], {"ok": True})

    def test_notification_has_no_response_even_on_method_error(self):
        for method in ("system.ping", "unknown", "test.fail"):
            self.assertIsNone(self.handle({"jsonrpc": "2.0", "method": method}))
        self.assertEqual(self.calls, 1)

    def test_batch_mixed_results(self):
        result = self.handle([self.request(id=5), {"jsonrpc": "2.0", "method": "system.ping"},
                              42, self.request("unknown", id=6)])
        self.assertEqual([item["id"] for item in result], [5, None, 6])
        self.assertEqual(result[1]["error"]["code"], -32600)
        self.assertIsNone(self.handle([{"jsonrpc": "2.0", "method": "system.ping"}]))

    def test_internal_error_is_stable_and_sanitized(self):
        result = self.handle(self.request("test.fail"))
        self.assertEqual(result["error"], {"code": -32603, "message": "Internal error"})
        self.assertIn("failed internally", self.logs.getvalue())
        self.assertNotIn("private diagnostic", self.logs.getvalue())
