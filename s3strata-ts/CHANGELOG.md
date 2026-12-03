# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.6.1] - 2026-12-04

### Security

- **Object keys can no longer escape their prefix.** The key was built as
  `<prefix>/<uuid>-<filename>` from a caller-supplied `filename` / `pathSuffix`
  without checks. Bun's S3 client resolves `.` and `..` path segments, so
  `filename: "../../../public/evil.html"` wrote `public/evil.html` (served as
  `text/html`) in the same bucket, letting a caller overwrite any key.
  - New `assertSafeKeyPath()` (exported) throws on: empty values, NUL and other
    control characters, backslashes, a leading `/`, empty segments (`a//b`,
    trailing `/`) and `.` / `..` segments. The raw value and its percent-decoded
    form (repeated until stable, so `%252e%252e` is caught) are both checked.
    Values are never rewritten, so there is no silent collision.
  - Applied to `filename` and `pathSuffix` in `FileManager.upload()` and to the
    path suffix in `setVisibility()`, and to every key in `ObjectStoreService`
    (`upload`, `download`, `delete`, `copy`, `move`, `exists`,
    `getPresignedUrl`, `getPublicUrl`), so a hostile key already stored in a
    database cannot be used to delete or read another object either.
  - Behaviour change: filenames that contained `..`/`.` segments, backslashes,
    control characters, `//` or a leading/trailing `/` now throw. Names such as
    `..hidden`, `a..b.pdf`, `100%.pdf` and nested `a/b.png` are unaffected.
  - Existing objects whose key already holds such a segment cannot be deleted
    or moved through the library any more; remove them with a bucket tool.
- Added `bun test` suite (`bun run test`) including the exact probe string.

## [1.6.0] - 2026-07-05

### Added

- **Configurable S3 region**: Optional `region` field on both shared config and
  per-tier config (`S3TierConfig`). It is threaded into the Bun `S3Client`
  credentials so the SigV4 credential scope uses the given region.
  - Fixes S3-compatible servers that validate the region strictly and reject
    Bun's default `"auto"` scope — e.g. Garage returns
    `Authorization header malformed, unexpected scope: '<date>/auto/s3/aws4_request'`.
    Set `region` to the server's configured region to resolve.
  - Fully backward compatible: when `region` is omitted, the client keeps Bun's
    default behavior (`"auto"`) and nothing changes for existing callers.

### Security

- Cleared all 8 `bun audit` advisories (6 high, 2 moderate) in the build
  toolchain via dependency `overrides` (minimatch, glob, rollup, picomatch,
  brace-expansion, esbuild). All were transitive **devDependencies** under
  `tsup` and never shipped in the published package, but the tree now audits
  clean. Moved `@biomejs/biome` from `dependencies` to `devDependencies` — the
  package now has zero runtime dependencies.

## [1.5.0] - 2025-11-12

### Added

- **Orphan Object Management**: New functions to detect and manage objects in S3 that don't have corresponding database records
  - `listAllObjects(prefix?)`: Internal/dev function to list all objects across HOT and COLD buckets
  - `listOrphanObjects(prefix?)`: Identify objects in S3 without PhysicalFile records
  - `deleteOrphanObjects(options)`: Delete orphan objects with support for:
    - Filtering by prefix and/or tier
    - Dry-run mode to preview deletions without executing
    - Detailed results including deleted paths and error reporting
  - `adoptOrphanObjects(options)`: Create PhysicalFile records for orphan objects with:
    - Custom filename extraction
    - Filtering by prefix and/or tier
    - Hot duration configuration for HOT tier files
    - Detailed results including adopted file IDs and errors
- New data structures for orphan management:
  - `S3Object`: Represents a single S3 object with metadata (key, size, lastModified, etag, storageClass)
  - `BucketObjects`: Objects in a single bucket with tier and count information
  - `AllBucketObjects`: Comprehensive view of objects across all buckets
  - `OrphanObject`: S3 object with tier and bucket information
  - `AdoptOrphanOptions` and `AdoptOrphanResult`: Configuration and results for adopting orphans
  - `DeleteOrphanOptions` and `DeleteOrphanResult`: Configuration and results for deleting orphans
- `ObjectStoreService.listObjects(tier, prefix?)`: Low-level method to list all objects in a specific tier's bucket with automatic pagination

### Changed

- All orphan management functions support filtering by prefix and tier for fine-grained control
- Comprehensive error handling with detailed error reporting for batch operations

## [1.4.1] - 2025-11-03

### Fixed

- **S3 Endpoint Configuration**: Fixed S3 signature errors by properly handling endpoint URLs with standard and non-standard ports
  - Standard ports (80 for HTTP, 443 for HTTPS) are now excluded from the endpoint URL
  - Non-standard ports are correctly included in the endpoint URL (e.g., `http://localhost:9000`)
  - Resolves "SignatureDoesNotMatch" errors when connecting to S3-compatible services
  - Improves compatibility with MinIO and other S3-compatible storage providers

## [1.4.0] - 2025-11-03

### Added

- **Prisma Compatibility**: `PhysicalFile.storage_tier` now accepts string literals `"HOT" | "COLD"` in addition to the `StorageTier` enum
  - Fixes type incompatibility issues when using Prisma-generated enum types
  - No breaking changes - existing code using `StorageTier` enum continues to work
- New utility functions for storage tier validation:
  - `normalizeStorageTier(tier)`: Converts string literals to `StorageTier` enum
  - `isValidStorageTier(value)`: Type guard to validate storage tier values

### Changed

- `FileManager` methods now internally normalize `storage_tier` values for consistent behavior
- All file operations accept both enum and string literal values seamlessly

### Fixed

- Type error when passing Prisma-generated `PhysicalFile` objects to `FileManager` methods

## [1.3.0] - 2025-11-03

### Added

- **Advanced Configuration Options**: New `advanced` object in `S3StrataConfig` to customize default behaviors
  - `defaultPresignedUrlExpiration`: Customize default presigned URL expiration time (default: 14400 = 4 hours)
  - `maxFileSize`: Set maximum allowed file size in bytes (default: Infinity = no limit)
  - `defaultStorageTier`: Configure default storage tier for uploads (default: StorageTier.HOT)
  - `defaultVisibility`: Set default visibility for new files (default: FileVisibility.PRIVATE)
- New `S3StrataAdvancedOptions` interface for type-safe configuration
- Helper functions to access configured values:
  - `getDefaultPresignedUrlExpiration(config)`
  - `getMaxFileSize(config)`
  - `getDefaultStorageTier(config)`
  - `getDefaultVisibility(config)`

### Changed

- `FileManager` now uses configurable defaults instead of hardcoded constants
- Default `maxFileSize` changed from 100MB to Infinity (no limit) - use `advanced.maxFileSize` to set limits
- All hardcoded constants now have configurable alternatives via `advanced` options

### Documentation

- Updated README with Advanced Configuration Options section
- Added examples demonstrating the use of advanced configuration
- Updated TypeScript type exports to include `S3StrataAdvancedOptions`

## [1.2.0] - 2025-11-03

### Added

- `listFiles()` method to `FileManager` to retrieve all file records from the database.

### Changed

- `StorageAdapter` interface updated with a new `findAll()` method.

### Fixed

- Corrected Bun's `S3Client` configuration for improved compatibility with S3-compatible services like MinIO.
- Fixed the `exists()` method to accurately report file existence in the object store.

## [1.1.0] - 2025-11-03

### Added

- **Multi-Endpoint Support**: Configure different S3 endpoints and credentials for HOT and COLD tiers
  - Use different S3 providers (e.g., AWS S3 for HOT, Backblaze B2 for COLD)
  - Support for different regions per tier
  - Backward compatible with shared endpoint configuration
- New `S3TierConfig` interface for tier-specific configuration
- `getTierConfig()` helper function to resolve tier configuration
- Comprehensive MULTI_ENDPOINT.md guide with use cases and examples
- Example configurations for AWS S3 + Backblaze B2, AWS S3 + Wasabi, and more

### Changed

- `S3StrataConfig` now supports both shared and separate endpoint modes
- `ObjectStoreService` updated to handle different endpoints per tier
- All tier-specific operations now respect per-tier endpoint configuration

### Documentation Updates

- Updated README with multi-endpoint configuration examples
- Added MULTI_ENDPOINT.md with detailed use cases and cost comparisons
- Updated usage examples to demonstrate both configuration modes

## [1.0.0] - 2025-11-02

### Added

- Initial release of S3Strata
- Dual-bucket architecture (HOT/COLD storage tiers)
- File visibility control (PUBLIC/PRIVATE)
- Smart URL generation (direct URLs for public, presigned for private)
- Hot storage duration with automatic archival
- Database-agnostic design via StorageAdapter interface
- `ObjectStoreService` for low-level S3 operations
- `FileManager` for high-level file management
- `PrismaStorageAdapter` example implementation
- Complete TypeScript type definitions
- Comprehensive documentation and examples

### Features

- Upload files to HOT or COLD storage
- Set file visibility (PUBLIC/PRIVATE)
- Generate URLs (direct or presigned)
- Move files between storage tiers
- Change file visibility
- Set hot storage duration with expiration
- Automatic archival of expired HOT files
- Delete files from storage and database
- Check file existence
- Full TypeScript support

### Documentation

- README with complete API documentation
- PRISMA_SETUP guide for Prisma users
- MIGRATION guide for upgrading from old package
- Usage examples (in-memory and Prisma)
- MIT License
