"""Transport-independent JSON-RPC dispatcher using explicit method registration."""

import json
import logging
import math
from typing import Callable

from .errors import ErrorCode, RpcError

Method = Callable[[], object]


def _valid_id(value: object) -> bool:
    return value is None or isinstance(value, str) or (
        type(value) is int or (type(value) is float and math.isfinite(value))
    )


def _reject_nonfinite(value: str) -> None:
    raise ValueError("Non-finite number is not JSON")


class JsonRpcDispatcher:
    """Dispatch registered no-argument system methods, including notifications."""

    def __init__(self, methods: dict[str, Method], logger: logging.Logger) -> None:
        self._methods = methods.copy()
        self._logger = logger

    def handle(self, line: bytes) -> dict | list[dict] | None:
        """Decode one JSON frame. A None result means no response is permitted."""
        try:
            message = json.loads(line.decode("utf-8"), parse_constant=_reject_nonfinite)
        except (ValueError, RecursionError):
            return RpcError(ErrorCode.PARSE_ERROR).response()

        if isinstance(message, list):
            if not message:
                return RpcError(ErrorCode.INVALID_REQUEST).response()
            responses = []
            for entry in message:
                response = self._dispatch(entry)
                if response is not None:
                    responses.append(response)
            return responses or None
        return self._dispatch(message)

    def _dispatch(self, request: object) -> dict | None:
        if not isinstance(request, dict):
            return RpcError(ErrorCode.INVALID_REQUEST).response()

        request_id = request.get("id")
        if (
            request.get("jsonrpc") != "2.0"
            or not isinstance(request.get("method"), str)
            or not _valid_id(request_id)
        ):
            return RpcError(ErrorCode.INVALID_REQUEST).response()

        notification = "id" not in request
        try:
            method = self._methods.get(request["method"])
            if method is None:
                raise RpcError(ErrorCode.METHOD_NOT_FOUND)
            # All P0 methods take no arguments. Explicit null is not structured params.
            if "params" in request and request["params"] not in ({}, []):
                raise RpcError(ErrorCode.INVALID_PARAMS)
            result = method()
            response = {"jsonrpc": "2.0", "id": request_id, "result": result}
            # Validate serialization here so errors are isolated to this request.
            json.dumps(response, allow_nan=False)
        except RpcError as error:
            response = error.response(request_id)
        except Exception:
            # Never expose stack traces, request bodies or arbitrary exception text.
            self._logger.error("System method failed internally")
            response = RpcError(ErrorCode.INTERNAL_ERROR).response(request_id)
        return None if notification else response
