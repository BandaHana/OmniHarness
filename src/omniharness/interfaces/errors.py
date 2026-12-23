"""Stable JSON-RPC 2.0 errors."""

from enum import IntEnum


class ErrorCode(IntEnum):
    PARSE_ERROR = -32700
    INVALID_REQUEST = -32600
    METHOD_NOT_FOUND = -32601
    INVALID_PARAMS = -32602
    INTERNAL_ERROR = -32603


MESSAGES = {
    ErrorCode.PARSE_ERROR: "Parse error",
    ErrorCode.INVALID_REQUEST: "Invalid Request",
    ErrorCode.METHOD_NOT_FOUND: "Method not found",
    ErrorCode.INVALID_PARAMS: "Invalid params",
    ErrorCode.INTERNAL_ERROR: "Internal error",
}


class RpcError(Exception):
    """A public protocol error with a stable code and message."""

    def __init__(self, code: ErrorCode) -> None:
        self.code = code
        super().__init__(MESSAGES[code])

    def response(self, request_id: object = None) -> dict:
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "error": {"code": int(self.code), "message": str(self)},
        }
