"""Object key / path validation.

S3 clients and HTTP stacks may resolve ``.`` and ``..`` path segments, so a
caller supplied filename such as ``../../../public/evil.html`` can make a write
land on a different key than the one the library built. Every key or path
suffix is checked here and rejected (never rewritten) when it could be
resolved to something else.
"""

import re

_PERCENT_ESCAPE = re.compile(r"%([0-9a-fA-F]{2})")
_MAX_DECODE_PASSES = 8
# C0 controls (includes NUL), DEL and C1 controls
_CONTROL_CHARS = re.compile("[\u0000-\u001f\u007f-\u009f]")


class UnsafeKeyError(ValueError):
    """Raised when an object key or path suffix is unsafe to use."""


def _decode_for_inspection(value: str) -> str:
    """Percent-decode every valid %XX escape, repeatedly, until stable."""
    current = value
    for _ in range(_MAX_DECODE_PASSES):
        following = _PERCENT_ESCAPE.sub(lambda m: chr(int(m.group(1), 16)), current)
        if following == current:
            return current
        current = following
    raise UnsafeKeyError("Unsafe object key: excessive percent-encoding")


def _inspect(value: str, label: str, original: str) -> None:
    if not value:
        raise UnsafeKeyError(f"Unsafe {label}: empty")
    if _CONTROL_CHARS.search(value):
        raise UnsafeKeyError(f"Unsafe {label}: contains NUL or control characters: {original!r}")
    if "\\" in value:
        raise UnsafeKeyError(f"Unsafe {label}: contains a backslash: {original!r}")
    if value.startswith("/"):
        raise UnsafeKeyError(f'Unsafe {label}: must not start with "/": {original!r}')
    for segment in value.split("/"):
        if segment in (".", ".."):
            raise UnsafeKeyError(
                f'Unsafe {label}: contains a "{segment}" path segment: {original!r}'
            )
        if segment == "":
            raise UnsafeKeyError(f"Unsafe {label}: contains an empty path segment: {original!r}")


def assert_safe_key_path(value: str, label: str = "object key") -> None:
    """Raise UnsafeKeyError unless ``value`` is safe to use as (part of) an object key.

    Checks the raw value and its percent-decoded form. Never modifies the value.
    Rejects: empty values, NUL / control characters, backslashes, a leading ``/``,
    empty segments (``a//b``, trailing ``/``) and ``.`` / ``..`` segments.
    """
    if not isinstance(value, str):
        raise UnsafeKeyError(f"Unsafe {label}: not a string")
    _inspect(value, label, value)
    decoded = _decode_for_inspection(value)
    if decoded != value:
        _inspect(decoded, label, value)
