// OpenSCAD, run from its WebAssembly build (`vendor/openscad/openscad.js`, through `vendor/openscad/run.cjs`) in a Node child process:
// the same arguments and files as the `openscad` command, nothing to install. Fonts: Liberation (OpenSCAD's default,
// in `vendor/openscad/fonts`) always; the computer's own fonts too when the source names a font (reading them takes a while).

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { pluginFile } from "@earendil-works/chord/plugins";
import { DATA_DIR } from "../paths.ts";
import { PLATFORM, wasmPath } from "../platform.ts";

const SYSTEM_FONTS = PLATFORM.fonts;
/** Where OpenSCAD's own app looks for libraries (`include <BOSL2/std.scad>`). */
const LIBRARIES = [
	path.join(homedir(), "Documents", "OpenSCAD", "libraries"),
	path.join(homedir(), ".local", "share", "OpenSCAD", "libraries"),
];

const xmlText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

let configs: Promise<{ bundled: string; system: string }> | undefined;

/** fontconfig's settings, written once: the bundled fonts only, or with the computer's. */
function fontConfigs(): Promise<{ bundled: string; system: string }> {
	configs ??= (async () => {
		const dir = path.join(DATA_DIR, "fontconfig");
		const cache = path.join(dir, "cache");
		await mkdir(cache, { recursive: true });
		const write = async (name: string, dirs: string[]) => {
			const file = path.join(dir, name);
			const lines = dirs.map((d) => `  <dir>${xmlText(wasmPath(d))}</dir>`).join("\n");
			await writeFile(
				file,
				`<?xml version="1.0"?>\n<fontconfig>\n${lines}\n  <cachedir>${xmlText(wasmPath(cache))}</cachedir>\n</fontconfig>\n`,
			);
			return file;
		};
		return {
			bundled: await write("bundled.conf", [pluginFile("vendor/openscad/fonts")]),
			system: await write("system.conf", [
				pluginFile("vendor/openscad/fonts"),
				...SYSTEM_FONTS.filter((d) => existsSync(d)),
			]),
		};
	})();
	return configs;
}

/** A JSON value as an OpenSCAD literal for `-D`. */
export function scadValue(value: unknown): string {
	if (typeof value === "boolean") return value ? "true" : "false";
	if (typeof value === "number") return Number.isFinite(value) ? String(value) : "0";
	if (typeof value === "string") return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(scadValue).join(",")}]`;
	throw new Error(`unsupported value ${JSON.stringify(value)}`);
}

/** `-D name=value` for each of `values` with a name OpenSCAD takes. */
export function defines(values: Readonly<Record<string, unknown>>): string[] {
	const args: string[] = [];
	for (const [name, value] of Object.entries(values)) {
		if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) args.push("-D", `${name}=${scadValue(value)}`);
	}
	return args;
}

export type Run = { readonly code: number; readonly stdout: string; readonly log: string };

/** Runs OpenSCAD with `args` in `cwd` (the folder of the source, which reads `source`'s fonts and libraries). */
export async function runOpenscad(
	args: readonly string[],
	cwd: string,
	source: string,
	timeoutMs = 300_000,
): Promise<Run> {
	const fonts = await fontConfigs();
	const libraries = LIBRARIES.filter((d) => existsSync(d));
	const env: NodeJS.ProcessEnv = {
		...process.env,
		FONTCONFIG_FILE: /\bfont\s*=/.test(source) ? fonts.system : fonts.bundled,
		OPENSCADPATH: [process.env.OPENSCADPATH, ...libraries].filter(Boolean).join(path.delimiter),
	};
	return new Promise((resolve) => {
		execFile(
			process.execPath,
			[pluginFile("vendor/openscad/run.cjs"), ...args],
			{ cwd, env, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
			(error, stdout, stderr) => {
				const timedOut = error && "killed" in error && error.killed && !error.code;
				if (timedOut) {
					resolve({ code: 124, stdout, log: `OpenSCAD took longer than ${timeoutMs / 1000} s` });
					return;
				}
				const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
				resolve({ code, stdout, log: `${stdout}${stderr}` });
			},
		);
	});
}

export type LogLines = { echo: string[]; warnings: string[]; errors: string[] };

/** OpenSCAD's `echo()` output, warnings and errors in `log`. */
export function logLines(log: string): LogLines {
	const echo: string[] = [];
	const warnings: string[] = [];
	const errors: string[] = [];
	for (const line of log.split(/\r?\n/)) {
		if (line.startsWith("ECHO:")) echo.push(line.slice(5).trim());
		else if (line.startsWith("WARNING:")) warnings.push(line.slice(8).trim());
		else if (line.startsWith("ERROR:") || line.includes("Parser error"))
			errors.push(line.replace("ERROR:", "").trim());
	}
	return { echo: echo.slice(0, 50), warnings: warnings.slice(0, 50), errors: errors.slice(0, 20) };
}

/** A customizer parameter as OpenSCAD exports it. */
export type ParamExport = { name: string; [key: string]: unknown };

export type ParamDefs = { parameters: ParamExport[]; [key: string]: unknown };

/** The customizer parameters of `scad` (the file's name, in `cwd`). */
export async function paramDefs(scad: string, cwd: string, source: string): Promise<ParamDefs> {
	const run = await runOpenscad(["--export-format", "param", "-o", "-", scad], cwd, source, 60_000);
	const text = run.stdout.trim();
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start < 0 || end < start) return { parameters: [] };
	try {
		const defs = JSON.parse(text.slice(start, end + 1)) as Partial<ParamDefs>;
		return { ...defs, parameters: Array.isArray(defs.parameters) ? defs.parameters : [] };
	} catch {
		return { parameters: [] };
	}
}
