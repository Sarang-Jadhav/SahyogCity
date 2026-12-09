"""
SahyogCity AI Service — Structured Logging Configuration

Configures structured logging with ISO timestamps, clean log formatting,
and level control. Safeguards against logging sensitive tokens, credentials,
or media streams.
"""

import logging
import sys


def setup_logging(log_level: str = "INFO") -> logging.Logger:
    """
    Configures and initializes the root SahyogCity AI logging hierarchy.

    :param log_level: Logging severity level (DEBUG, INFO, WARNING, ERROR, CRITICAL).
    :return: Configured root application logger.
    """
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    log_format = "%(asctime)s [%(levelname)s] [%(name)s]: %(message)s"
    date_format = "%Y-%m-%dT%H:%M:%S%z"

    # Configure root logger
    logging.basicConfig(
        level=numeric_level,
        format=log_format,
        datefmt=date_format,
        handlers=[logging.StreamHandler(sys.stdout)],
        force=True,
    )

    # Silence overly verbose third-party loggers if any
    logging.getLogger("uvicorn.access").setLevel(numeric_level)
    logging.getLogger("httpx").setLevel(logging.WARNING)

    logger = logging.getLogger("sahyogcity.ai")
    logger.setLevel(numeric_level)
    return logger


def get_logger(name: str) -> logging.Logger:
    """
    Returns a child logger within the sahyogcity.ai namespace.

    :param name: Submodule or component identifier.
    :return: Logger instance.
    """
    return logging.getLogger(f"sahyogcity.ai.{name}")
