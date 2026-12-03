// Export types

// Export configuration
export type { S3StrataAdvancedOptions, S3StrataConfig, S3TierConfig } from "./config";
export {
	getBucketName,
	getDefaultPresignedUrlExpiration,
	getDefaultStorageTier,
	getDefaultVisibility,
	getMaxFileSize,
	getPathPrefix,
	getTierConfig,
} from "./config";
// Export constants (kept for backward compatibility, but prefer using config.advanced)
export {
	DEFAULT_PRESIGNED_URL_EXPIRATION,
	DEFAULT_STORAGE_TIER,
	DEFAULT_VISIBILITY,
	MAX_FILE_SIZE,
} from "./constants";
// Export key validation
export { assertSafeKeyPath } from "./key-guard";
// Export examples
export { PrismaStorageAdapter } from "./examples/prisma-adapter";
export { FileManager } from "./services/file-manager";

// Export services
export { ObjectStoreService } from "./services/objectstore";
export type {
	FileStorageConfig,
	GetUrlOptions,
	PhysicalFile,
	SetHotDurationOptions,
	SetTierOptions,
	SetVisibilityOptions,
	StorageAdapter,
	StorageConfig,
	UploadOptions,
} from "./types";
export { FileVisibility, StorageTier, isValidStorageTier, normalizeStorageTier } from "./types";
