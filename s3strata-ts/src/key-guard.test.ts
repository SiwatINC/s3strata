import { describe, expect, test } from "bun:test";
import { assertSafeKeyPath } from "./key-guard";
import { FileManager } from "./services/file-manager";
import { ObjectStoreService } from "./services/objectstore";
import { StorageTier } from "./types/storage-tier";
import type { StorageAdapter } from "./types/storage-adapter";

const PROBE = "../../../public/evil.html";

describe("assertSafeKeyPath", () => {
	const bad: Array<[string, string]> = [
		["dot segment", "a/./b"],
		["dot-dot segment", "a/../b"],
		["only ..", ".."],
		["only .", "."],
		["leading dot-dot", "../x"],
		["trailing dot-dot", "x/.."],
		["leading slash", "/etc/passwd"],
		["backslash", "a\\b"],
		["backslash traversal", "..\\..\\x"],
		["NUL", "a\u0000b"],
		["newline", "a\nb"],
		["DEL", "a\u007fb"],
		["C1 control", "a\u0085b"],
		["empty segment", "a//b"],
		["trailing slash", "a/"],
		["empty", ""],
		["encoded dot-dot", "a/%2e%2e/b"],
		["encoded dot-dot upper", "a/%2E%2E/b"],
		["encoded slash traversal", "a%2f..%2fb"],
		["double-encoded dot-dot", "a/%252e%252e/b"],
		["encoded NUL", "a%00b"],
		["encoded backslash", "a%5cb"],
		["encoded leading slash", "%2fetc"],
		["probe string", PROBE],
		["probe string with uuid prefix", `0b0f7c1e-4f6a-4b53-8c7e-1f2a3b4c5d6e-${PROBE}`],
	];
	for (const [name, value] of bad) {
		test(`rejects ${name}`, () => {
			expect(() => assertSafeKeyPath(value)).toThrow(/Unsafe/);
		});
	}

	const good = [
		"file.pdf",
		"uuid-report.v2.pdf",
		"a/b/c.txt",
		"..hidden",
		"name..ext",
		"a/.hidden/b",
		"a/...//".replace("//", "/x"),
		"100%.pdf",
		"50%25.pdf",
		"ไฟล์.pdf",
		"a b.txt",
		"u-..",
	];
	for (const value of good) {
		test(`accepts ${JSON.stringify(value)}`, () => {
			expect(() => assertSafeKeyPath(value)).not.toThrow();
		});
	}
});

describe("end to end against a mock S3", () => {
	function setup() {
		const puts: string[] = [];
		const server = Bun.serve({
			port: 0,
			async fetch(req) {
				puts.push(`${req.method} ${new URL(req.url).pathname}`);
				await req.arrayBuffer();
				return new Response("", { status: 200 });
			},
		});
		const config = {
			endpoint: `127.0.0.1:${server.port}`,
			useSSL: false,
			accessKey: "k",
			secretKey: "s",
			hotBucket: "hot-bucket",
			coldBucket: "cold-bucket",
		};
		const created: unknown[] = [];
		const adapter = {
			create: async (d: unknown) => {
				created.push(d);
				return d;
			},
		} as unknown as StorageAdapter;
		return { puts, server, config, adapter, created };
	}

	test("FileManager.upload rejects the probe filename and sends nothing", async () => {
		const { puts, server, config, adapter, created } = setup();
		try {
			const fm = new FileManager(config as never, adapter);
			await expect(
				fm.upload(Buffer.from("<script>1</script>"), { filename: PROBE }),
			).rejects.toThrow(/Unsafe/);
			expect(puts).toEqual([]);
			expect(created).toEqual([]);
		} finally {
			server.stop(true);
		}
	});

	test("FileManager.upload rejects a traversing pathSuffix and sends nothing", async () => {
		const { puts, server, config, adapter } = setup();
		try {
			const fm = new FileManager(config as never, adapter);
			await expect(
				fm.upload(Buffer.from("x"), {
					filename: "x.html",
					pathSuffix: "u-../../../public/evil.html",
				}),
			).rejects.toThrow(/Unsafe/);
			expect(puts).toEqual([]);
		} finally {
			server.stop(true);
		}
	});

	test("FileManager.upload still stores a normal file under private/", async () => {
		const { puts, server, config, adapter } = setup();
		try {
			const fm = new FileManager(config as never, adapter);
			const file = (await fm.upload(Buffer.from("ok"), { filename: "report.pdf" })) as unknown as {
				path: string;
			};
			expect(file.path).toMatch(/^private\/[0-9a-f-]{36}-report\.pdf$/);
			expect(puts.length).toBe(1);
			expect(puts[0]).toMatch(/^PUT \/hot-bucket\/private\/[0-9a-f-]{36}-report\.pdf$/);
		} finally {
			server.stop(true);
		}
	});

	test("ObjectStoreService refuses traversing keys on every operation", async () => {
		const { puts, server, config } = setup();
		try {
			const store = new ObjectStoreService(config as never);
			const key = `private/u-${PROBE}`;
			await expect(store.upload(StorageTier.HOT, key, Buffer.from("x"))).rejects.toThrow(/Unsafe/);
			await expect(store.delete(StorageTier.HOT, key)).rejects.toThrow(/Unsafe/);
			await expect(store.download(StorageTier.HOT, key)).rejects.toThrow(/Unsafe/);
			await expect(store.exists(StorageTier.HOT, key)).rejects.toThrow(/Unsafe/);
			await expect(store.getPresignedUrl(StorageTier.HOT, key, 60)).rejects.toThrow(/Unsafe/);
			expect(() => store.getPublicUrl(StorageTier.HOT, key)).toThrow(/Unsafe/);
			await expect(
				store.move(StorageTier.HOT, "private/ok", StorageTier.COLD, key),
			).rejects.toThrow(/Unsafe/);
			expect(puts).toEqual([]);
		} finally {
			server.stop(true);
		}
	});
});
