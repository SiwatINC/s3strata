/**
 * Object key / path validation.
 *
 * S3 clients (Bun's included) resolve `.` and `..` path segments, so a caller
 * supplied filename such as `../../../public/evil.html` can make a write land
 * on a different key than the one the library built. Every key or path suffix
 * is checked here and rejected (never rewritten) when it could be resolved to
 * something else.
 */

// Matches an ASCII-range or any %XX escape; malformed escapes are left alone.
const PERCENT_ESCAPE = /%([0-9a-fA-F]{2})/g;
const MAX_DECODE_PASSES = 8;

// C0 controls (includes NUL), DEL and C1 controls
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control-character check
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/**
 * Percent-decode every valid `%XX` escape, repeatedly, until the value stops
 * changing (so `%252e` is seen as `.`). Bytes are mapped one-to-one to
 * characters; only ASCII results matter to the checks below.
 */
function decodeForInspection(value: string): string {
	let current = value;
	for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
		const next = current.replace(PERCENT_ESCAPE, (_m, hex: string) =>
			String.fromCharCode(Number.parseInt(hex, 16)),
		);
		if (next === current) return current;
		current = next;
	}
	// Still changing after MAX_DECODE_PASSES: nested encoding this deep is hostile.
	throw new Error("Unsafe object key: excessive percent-encoding");
}

function inspect(value: string, label: string, original: string): void {
	if (value.length === 0) {
		throw new Error(`Unsafe ${label}: empty`);
	}
	if (CONTROL_CHARS.test(value)) {
		throw new Error(
			`Unsafe ${label}: contains NUL or control characters: ${JSON.stringify(original)}`,
		);
	}
	if (value.includes("\\")) {
		throw new Error(`Unsafe ${label}: contains a backslash: ${JSON.stringify(original)}`);
	}
	if (value.startsWith("/")) {
		throw new Error(`Unsafe ${label}: must not start with "/": ${JSON.stringify(original)}`);
	}
	for (const segment of value.split("/")) {
		if (segment === "." || segment === "..") {
			throw new Error(
				`Unsafe ${label}: contains a "${segment}" path segment: ${JSON.stringify(original)}`,
			);
		}
		if (segment === "") {
			throw new Error(
				`Unsafe ${label}: contains an empty path segment: ${JSON.stringify(original)}`,
			);
		}
	}
}

/**
 * Throw unless `value` is safe to use as (part of) an object key.
 * Checks the raw value and its percent-decoded form. Never modifies the value.
 *
 * Rejects: empty values, NUL / control characters, backslashes, a leading `/`,
 * empty segments (`a//b`, trailing `/`) and `.` / `..` segments.
 */
export function assertSafeKeyPath(value: string, label = "object key"): void {
	if (typeof value !== "string") {
		throw new Error(`Unsafe ${label}: not a string`);
	}
	inspect(value, label, value);
	const decoded = decodeForInspection(value);
	if (decoded !== value) {
		inspect(decoded, label, value);
	}
}
