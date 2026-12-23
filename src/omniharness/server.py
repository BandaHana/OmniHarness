"""Blocking, line-framed JSON-RPC server for Electron's private stdio pipes."""

import json
import logging
import platform
import sys
from typing import BinaryIO

from . import __version__
from .infrastructure.logging import configure_logging
from .interfaces.errors import ErrorCode, RpcError
from .interfaces.jsonrpc import JsonRpcDispatcher
from .interfaces.schemas import (
    MAX_FRAME_BYTES,
    PROTOCOL_VERSION,
    CoreInfo,
    PingResult,
    ShutdownResult,
)


class CoreServer:
    """Own the server lifecycle and compose the system method dispatcher."""

    def __init__(self, logger: logging.Logger) -> None:
        self._logger = logger
        self._stopping = False
        self._methods = {
            "system.getInfo": self.get_info,
            "system.ping": self.ping,
            "system.shutdown": self.shutdown,
        }
        self._dispatcher = JsonRpcDispatcher(self._methods, logger)

    def get_info(self) -> CoreInfo:
        return {
            "applicationVersion": __version__,
            "protocolVersion": PROTOCOL_VERSION,
            "pythonVersion": platform.python_version(),
            "supportedMethods": sorted(self._methods),
        }

    def ping(self) -> PingResult:
        return {"ok": True}

    def shutdown(self) -> ShutdownResult:
        self._stopping = True
        return {"stopping": True}

    def serve(self, source: BinaryIO, destination: BinaryIO) -> None:
        """Process requests in arrival order and flush each response before exit."""
        self._logger.info("Core started")
        try:
            while not self._stopping:
                line = source.readline(MAX_FRAME_BYTES + 1)
                if not line:
                    break
                if len(line) > MAX_FRAME_BYTES:
                    # Drain this frame in bounded chunks, leaving subsequent lines intact.
                    while line and not line.endswith(b"\n"):
                        line = source.readline(MAX_FRAME_BYTES + 1)
                    response = RpcError(ErrorCode.PARSE_ERROR).response()
                else:
                    response = self._dispatcher.handle(line)
                if response is not None:
                    encoded = json.dumps(response, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
                    destination.write(encoded.encode("utf-8") + b"\n")
                    destination.flush()
        except BrokenPipeError:
            self._logger.info("Host pipe closed")
        finally:
            self._logger.info("Core stopped")


def main() -> None:
    logger = configure_logging()
    CoreServer(logger).serve(sys.stdin.buffer, sys.stdout.buffer)
