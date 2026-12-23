"""OmniHarness Core."""

__version__ = "0.1.0"


def main() -> None:
    """Entry point for both the console script and the module."""
    from .server import main as run_server

    run_server()
