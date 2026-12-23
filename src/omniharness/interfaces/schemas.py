"""P0 protocol version and system method result contracts."""

from typing import TypedDict

PROTOCOL_VERSION = 1
MAX_FRAME_BYTES = 1024 * 1024


class CoreInfo(TypedDict):
    applicationVersion: str
    protocolVersion: int
    pythonVersion: str
    supportedMethods: list[str]


class PingResult(TypedDict):
    ok: bool


class ShutdownResult(TypedDict):
    stopping: bool
