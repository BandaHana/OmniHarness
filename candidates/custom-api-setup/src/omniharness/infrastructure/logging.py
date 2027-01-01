"""Keep diagnostic output independent from the protocol stream."""

import logging
import sys
from typing import TextIO


def configure_logging(stream: TextIO | None = None) -> logging.Logger:
    logger = logging.getLogger("omniharness")
    logger.handlers.clear()
    handler = logging.StreamHandler(stream if stream is not None else sys.stderr)
    handler.setFormatter(logging.Formatter("%(levelname)s omniharness: %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return logger
