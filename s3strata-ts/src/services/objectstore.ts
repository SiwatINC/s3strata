import { S3Client } from "bun";
import type { S3StrataConfig, S3TierConfig } from "../config";
import { getTierConfig } from "../config";
import { assertSafeKeyPath } from "../key-guard";
import type { S3Object } from "../types/orphan";
import { StorageTier } from "../types/storage-tier";

/**
 * Low-level S3 operations abstraction
 * Handles dual-bucket (HOT/COLD) architecture
 * Supports different S3 endpoints for each tier
 */
export class ObjectStoreService {
	private readonly hotClient: ReturnType<typeof this.createClient>;
	private readonly coldClient: ReturnType<typeof this.createClient>;
	private readonly hotConfig: S3TierConfig;
	private readonly coldConfig: S3TierConfig;

	constructor(config: S3StrataConfig) {
		this.hotConfig = getTierConfig(config, StorageTier.HOT);
		this.coldConfig = getTierConfig(config, StorageTier.COLD);
		this.hotClient = this.createClient(this.hotConfig);
		this.coldClient = this.createClient(this.coldConfig);
	}

	/**
	 * Create S3 client for a specific tier configuration
	 */
	private createClient(tierConfig: S3TierConfig) {
		const protocol = tierConfig.useSSL !== false ? "https" : "http";
		const port = tierConfig.port ?? (tierConfig.useSSL !== false ? 443 : 80);

		// Only include port in endpoint if it's non-standard
		// Standard ports: 80 for http, 443 for https
		const isStandardPort =
			(protocol === "http" && port === 80) || (protocol === "https" && port === 443);
		const endpoint = isStandardPort
			? `${protocol}://${tierConfig.endpoint}`
			: `${protocol}://${tierConfig.endpoint}:${port}`;

		return {
			bucket: tierConfig.bucket,
			endpoint: tierConfig.endpoint,
			port: port,
			useSSL: tierConfig.useSSL !== false,
			credentials: {
				endpoint,
				accessKeyId: tierConfig.accessKey,
				secretAccessKey: tierConfig.secretKey,
				bucket: tierConfig.bucket,
				// Only set region when configured, so unconfigured callers keep
				// Bun's default ("auto") -- backward compatible. Servers that
				// validate the SigV4 scope strictly (e.g. Garage) need this set.
				...(tierConfig.region ? { region: tierConfig.region } : {}),
			},
		};
	}

	/**
	 * Get client for a specific tier
	 */
	private getClient(tier: StorageTier) {
		return tier === StorageTier.HOT ? this.hotClient : this.coldClient;
	}

	/**
	 * Upload a file to S3
	 */
	async upload(tier: StorageTier, path: string, data: Buffer | Blob): Promise<void> {
		assertSafeKeyPath(path);
		const client = this.getClient(tier);
		await S3Client.write(path, data, client.credentials);
	}

	/**
	 * Download a file from S3
	 */
	async download(tier: StorageTier, path: string): Promise<Buffer> {
		assertSafeKeyPath(path);
		const client = this.getClient(tier);
		const file = S3Client.file(path, client.credentials);

		if (!file) {
			throw new Error(`File not found: ${path}`);
		}

		return Buffer.from(await file.arrayBuffer());
	}

	/**
	 * Delete a file from S3
	 */
	async delete(tier: StorageTier, path: string): Promise<void> {
		assertSafeKeyPath(path);
		const client = this.getClient(tier);
		await S3Client.unlink(path, client.credentials);
	}

	/**
	 * Copy a file within or between tiers
	 */
	async copy(
		sourceTier: StorageTier,
		sourcePath: string,
		destTier: StorageTier,
		destPath: string,
	): Promise<void> {
		assertSafeKeyPath(sourcePath, "source key");
		assertSafeKeyPath(destPath, "destination key");
		// Download from source
		const data = await this.download(sourceTier, sourcePath);

		// Upload to destination
		await this.upload(destTier, destPath, data);
	}

	/**
	 * Move a file within or between tiers
	 */
	async move(
		sourceTier: StorageTier,
		sourcePath: string,
		destTier: StorageTier,
		destPath: string,
	): Promise<void> {
		// Validate both keys before copying, so a bad source cannot leave a copy behind
		assertSafeKeyPath(sourcePath, "source key");
		assertSafeKeyPath(destPath, "destination key");
		// Copy to destination
		await this.copy(sourceTier, sourcePath, destTier, destPath);

		// Delete from source
		await this.delete(sourceTier, sourcePath);
	}

	/**
	 * Check if a file exists
	 */
	async exists(tier: StorageTier, path: string): Promise<boolean> {
		assertSafeKeyPath(path);
		try {
			const client = this.getClient(tier);
			const file = S3Client.file(path, client.credentials);
			return await file.exists();
		} catch {
			return false;
		}
	}

	/**
	 * Generate a presigned URL for private file access
	 */
	async getPresignedUrl(tier: StorageTier, path: string, expiresIn: number): Promise<string> {
		assertSafeKeyPath(path);
		const client = this.getClient(tier);
		return S3Client.presign(path, {
			...client.credentials,
			expiresIn,
		});
	}

	/**
	 * Generate a public URL
	 */
	getPublicUrl(tier: StorageTier, path: string): string {
		assertSafeKeyPath(path);
		const client = this.getClient(tier);
		const protocol = client.useSSL ? "https" : "http";
		const port = client.port;
		const portSuffix = port === 443 || port === 80 ? "" : `:${port}`;

		return `${protocol}://${client.endpoint}${portSuffix}/${client.bucket}/${path}`;
	}

	/**
	 * List all objects in a specific tier's bucket
	 * Handles pagination automatically to retrieve all objects
	 */
	async listObjects(tier: StorageTier, prefix?: string): Promise<S3Object[]> {
		const client = this.getClient(tier);
		const objects: S3Object[] = [];
		let continuationToken: string | undefined;
		let isTruncated = true;

		while (isTruncated) {
			const response = await S3Client.list(
				{
					prefix,
					continuationToken,
				},
				client.credentials,
			);

			if (response.contents) {
				for (const item of response.contents) {
					objects.push({
						key: item.key,
						lastModified: item.lastModified ? new Date(item.lastModified) : undefined,
						size: item.size,
						etag: item.eTag,
						storageClass: item.storageClass,
					});
				}
			}

			isTruncated = response.isTruncated ?? false;
			continuationToken = response.nextContinuationToken;
		}

		return objects;
	}
}
