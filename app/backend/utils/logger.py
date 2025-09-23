"""
Logging configuration and utilities for LiveT translation backend.
Provides structured logging with request IDs and proper formatting.
"""

import logging
import sys
import uuid
from contextvars import ContextVar
from typing import Optional

# Context variable for request tracking
request_id_context: ContextVar[Optional[str]] = ContextVar('request_id', default=None)


class RequestFormatter(logging.Formatter):
    """Custom formatter that includes request ID in log messages."""

    def format(self, record):
        # Add request ID to the record if available
        request_id = request_id_context.get()
        if request_id:
            record.request_id = request_id
        else:
            record.request_id = "global"

        return super().format(record)


def setup_logging(log_level: str = "INFO", enable_debug: bool = False) -> None:
    """
    Setup logging configuration for the application.

    Args:
        log_level: Logging level (DEBUG, INFO, WARNING, ERROR)
        enable_debug: Whether to enable debug logging
    """
    # Determine log level
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    if enable_debug:
        numeric_level = logging.DEBUG

    # Create formatter
    formatter = RequestFormatter(
        fmt='%(asctime)s - %(name)s - %(levelname)s - [%(request_id)s] - %(message)s',
        datefmt='%Y-%m-%d %H:%M:%S'
    )

    # Setup root logger
    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)

    # Remove existing handlers
    for handler in root_logger.handlers[:]:
        root_logger.removeHandler(handler)

    # Create console handler
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(numeric_level)
    console_handler.setFormatter(formatter)
    root_logger.addHandler(console_handler)

    # Set specific logger levels
    logging.getLogger("aiohttp.access").setLevel(logging.WARNING)
    logging.getLogger("azure").setLevel(logging.WARNING)

    # Enable debug for our application if requested
    if enable_debug:
        logging.getLogger("livet").setLevel(logging.DEBUG)
        logging.getLogger("translation").setLevel(logging.DEBUG)

    print(f"Logging configured with level: {log_level}")


def get_logger(name: str) -> logging.Logger:
    """
    Get a logger instance with the specified name.

    Args:
        name: Logger name (typically __name__)

    Returns:
        Configured logger instance
    """
    return logging.getLogger(name)


def set_request_id(request_id: Optional[str] = None) -> str:
    """
    Set request ID for the current context.

    Args:
        request_id: Custom request ID, or None to generate one

    Returns:
        The request ID that was set
    """
    if request_id is None:
        request_id = str(uuid.uuid4())[:8]

    request_id_context.set(request_id)
    return request_id


def get_request_id() -> Optional[str]:
    """Get the current request ID from context."""
    return request_id_context.get()


def clear_request_id() -> None:
    """Clear the request ID from context."""
    request_id_context.set(None)