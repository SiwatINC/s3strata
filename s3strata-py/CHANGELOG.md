# Changelog

## [Unreleased]

### Fixed

- Shared-endpoint config: the HOT tier prefixes resolved to `None` when
  `public_hot_prefix` / `private_hot_prefix` were unset (operator precedence in
  `get_tier_config`), producing keys like `None/<uuid>-name`. They now default
  to `public` / `private` like the COLD tier.
- `mypy s3strata` is clean under the py38 target: `Union` instead of `X | Y`,
  typed `S3Client` (dev dependency `boto3-stubs[s3]`), explicit keyword
  arguments in `list_objects`. The dev `mypy` is pinned `<1.15` because newer
  releases no longer accept `python_version = "3.8"`.

## [1.5.1] - 2026-12-04

### Security

- **Object keys can no longer escape their prefix.** The key was built as
  `<prefix>/<uuid>-<filename>` from a caller-supplied `filename` / `path_suffix`
  without checks, so `filename="../../../public/evil.html"` could address a
  different key than the one built (sibling TypeScript package: confirmed
  overwrite of `public/evil.html` as `text/html`).
  - New `assert_safe_key_path()` and `UnsafeKeyError` (a `ValueError`, both
    exported) reject: empty values, NUL and other control characters,
    backslashes, a leading `/`, empty segments (`a//b`, trailing `/`) and
    `.` / `..` segments, checking the raw value and its percent-decoded form
    (repeated until stable). Values are never rewritten.
  - Applied to `filename` and `path_suffix` in `FileManager.upload()` and to the
    path suffix in `set_visibility()`, and to every key in `ObjectStoreService`
    (`upload`, `download`, `delete`, `copy`, `move`, `exists`,
    `get_presigned_url`, `get_public_url`).
- Added `tests/test_key_guard.py` including the exact probe string.
