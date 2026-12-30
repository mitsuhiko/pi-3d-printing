// The computer the plugin runs on: which operating system it is, recognized once, and everything that differs by it
// (where Bambu Studio and its settings are, where fonts are, how to open a project in Bambu Studio). Every other
// file asks here instead of naming a path of one system. Environment variables override the guesses:
// `PRINTING_STUDIO` (Bambu Studio's executable), `PRINTING_PROFILES` (its `profiles/BBL` folder),
// `PRINTING_STUDIO_CONF` (its `BambuStudio.conf`).

import { execFile, spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

/** The operating systems the plugin knows. */
export type Os = "mac" | "windows" | "linux";

/** The operating system of this computer. */
export const OS: Os = process.platform === "darwin" ? "mac" : process.platform === "win32" ? "windows" : "linux";

/** What differs by operating system. */
export type Platform = {
	/** Bambu Studio's executable, run for slicing. */
	readonly studio: string;
	/** Bambu Studio's Bambu Lab printer profiles (`…/profiles/BBL`). */
	readonly profiles: string;
	/** Bambu Studio's settings file, with the printers it knows and their LAN access codes. */
	readonly studioConf: string;
	/** Folders the computer keeps fonts in. */
	readonly fonts: readonly string[];
	/** Folders to look for programs in (ffmpeg) besides `PATH`. */
	readonly bin: readonly string[];
	/** Opens `project` in Bambu Studio's window. */
	readonly openInStudio: (project: string) => Promise<void>;
};

const home = homedir();

function run(file: string, args: readonly string[]): Promise<void> {
	return new Promise((resolve, reject) => execFile(file, args, (error) => (error ? reject(error) : resolve())));
}

/** Starts `file` on its own, not waiting for it to end. */
function launch(file: string, args: readonly string[]): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn(file, args, { detached: true, stdio: "ignore" });
		child.once("error", reject);
		child.once("spawn", () => {
			child.unref();
			resolve();
		});
	});
}

function mac(): Platform {
	const app = "/Applications/BambuStudio.app";
	return {
		studio: `${app}/Contents/MacOS/BambuStudio`,
		profiles: `${app}/Contents/Resources/profiles/BBL`,
		studioConf: path.join(home, "Library", "Application Support", "BambuStudio", "BambuStudio.conf"),
		fonts: [
			"/System/Library/Fonts",
			"/Library/Fonts",
			path.join(home, "Library", "Fonts"),
			"/usr/local/share/fonts",
			path.join(home, ".local", "share", "fonts"),
		],
		bin: ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"],
		openInStudio: (project) => run("open", ["-a", "BambuStudio", project]),
	};
}

function windows(): Platform {
	const programs = process.env.ProgramFiles ?? "C:\\Program Files";
	const studioDir = path.join(programs, "Bambu Studio");
	const appData = process.env.APPDATA ?? path.join(home, "AppData", "Roaming");
	const localAppData = process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
	const studio = path.join(studioDir, "bambu-studio.exe");
	return {
		studio,
		profiles: path.join(studioDir, "resources", "profiles", "BBL"),
		studioConf: path.join(appData, "BambuStudio", "BambuStudio.conf"),
		fonts: [
			path.join(process.env.SystemRoot ?? "C:\\Windows", "Fonts"),
			path.join(localAppData, "Microsoft", "Windows", "Fonts"),
		],
		// Where winget, Chocolatey and Scoop put ffmpeg.
		bin: [
			path.join(localAppData, "Microsoft", "WinGet", "Links"),
			path.join(process.env.ProgramData ?? "C:\\ProgramData", "chocolatey", "bin"),
			path.join(home, "scoop", "shims"),
		],
		openInStudio: (project) => launch(PLATFORM.studio, [project]),
	};
}

function linux(): Platform {
	return {
		studio: "bambu-studio",
		profiles: "/usr/share/bambu-studio/profiles/BBL",
		studioConf: path.join(
			process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"),
			"BambuStudio",
			"BambuStudio.conf",
		),
		fonts: ["/usr/share/fonts", "/usr/local/share/fonts", path.join(home, ".local", "share", "fonts")],
		bin: ["/usr/local/bin", "/usr/bin", "/bin"],
		openInStudio: (project) => launch(PLATFORM.studio, [project]),
	};
}

const base = OS === "mac" ? mac() : OS === "windows" ? windows() : linux();

/** This computer's paths and commands. */
export const PLATFORM: Platform = {
	...base,
	studio: process.env.PRINTING_STUDIO ?? base.studio,
	profiles: process.env.PRINTING_PROFILES ?? base.profiles,
	studioConf: process.env.PRINTING_STUDIO_CONF ?? base.studioConf,
};

/** `p` as OpenSCAD's WebAssembly build reads it: on Windows without its drive and with forward slashes (on the
 * working directory's drive, see `vendor/openscad/run.cjs`); elsewhere unchanged. */
export function wasmPath(p: string): string {
	return OS === "windows" && /^[A-Za-z]:[\\/]/.test(p) ? p.slice(2).replace(/\\/g, "/") : p;
}

/** The environment for running a program: `PATH` with the platform's program folders added (on Windows the
 * variable may be spelled `Path`: whichever spelling it has is replaced). */
export function programEnv(): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {};
	let current = "";
	for (const [key, value] of Object.entries(process.env)) {
		if (key.toUpperCase() === "PATH") current = value ?? "";
		else env[key] = value;
	}
	env.PATH = [current, ...PLATFORM.bin].filter(Boolean).join(path.delimiter);
	return env;
}
