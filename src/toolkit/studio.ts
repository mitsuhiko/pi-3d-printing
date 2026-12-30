// Bambu Studio's part, through its command line: a printer's settings put into a project (each color on the loaded
// filament nearest to it, the plates where that printer's bed is), and slicing it (time, layers, grams per filament,
// the sliced 3MF).

import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PLATFORM } from "../platform.ts";
import { hexToRgb, MAX_FILAMENTS } from "./mesh.ts";
import { indexProfiles, type Machine, machineNamed, type Profile, resolve } from "./profiles.ts";
import { writeAtomic } from "./project.ts";
import { readZip, writeZip } from "./zip.ts";

const STUDIO = PLATFORM.studio;
const BED = "Textured PEI Plate";

/** What to slice for: a machine profile and a print profile of Bambu Studio's (`""`: the machine's default). */
export type Target = { readonly machine: string; readonly process: string };

/** A filament slot of the printer, as the printer's status reports it. */
export type Tray = {
	readonly color?: string;
	readonly profile?: string;
	readonly slot?: unknown;
	readonly material?: unknown;
};

/** The filament a color of the model prints with. */
export type Chosen = {
	profile: string;
	slot: unknown;
	material: unknown;
	trayColor: string | null;
	color: string;
	filament: number;
	grams?: number | null;
	meters?: number | null;
};

/** A failure with what to answer besides its message (a log, a file). */
export class Fail extends Error {
	readonly more: Record<string, unknown>;
	constructor(message: string, more: Record<string, unknown> = {}) {
		super(message);
		this.more = more;
	}
}

function colorDistance(a: string, b: string): number {
	const x = hexToRgb(a);
	const y = hexToRgb(b);
	return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

const compatibles = new Map<string, Promise<string[]>>();

/** The filament profiles made for `machine`, by name. */
function filamentsFor(index: Map<string, Profile>, machine: string): Promise<string[]> {
	let found = compatibles.get(machine);
	if (!found) {
		found = Promise.resolve(
			[...index.keys()].filter((name) => {
				if (index.get(name)?.instantiation !== "true") return false;
				try {
					const printers = resolve(index, name).compatible_printers;
					return Array.isArray(printers) && printers.includes(machine);
				} catch {
					return false;
				}
			}),
		);
		compatibles.set(machine, found);
	}
	return found;
}

/** Colors nearer than this count as the same filament color. */
const NEAR = 120;

/** The loaded tray nearest in color (its material's profile for `machine`). When none is near in color but every
 * loaded tray holds the same filament (one spool, or an AMS of one material), the nearest of them: the color prints
 * in that filament whatever spool is changed in. Else the machine's default filament. */
async function pickFilament(
	index: Map<string, Profile>,
	machine: Machine,
	color: string,
	trays: readonly Tray[],
): Promise<Omit<Chosen, "color" | "filament">> {
	let best: { d: number; t: Tray } | null = null;
	for (const t of trays) {
		if (!t.color) continue;
		const d = colorDistance(color, t.color);
		if (!best || d < best.d) best = { d, t };
	}
	const loaded = new Set(trays.filter((t) => t.color).map((t) => t.profile ?? ""));
	const oneFilament = loaded.size === 1 && !loaded.has("");
	if (best && (best.d < NEAR || oneFilament)) {
		const t = best.t;
		let profile: string | null = null;
		if (t.profile) {
			// The machine's profiles inherit their filament id from a base profile.
			for (const name of await filamentsFor(index, machine.machine)) {
				if (resolve(index, name).filament_id === t.profile) {
					profile = name;
					break;
				}
			}
		}
		return {
			profile: profile ?? machine.filament,
			slot: t.slot ?? null,
			material: t.material ?? null,
			trayColor: t.color ?? null,
		};
	}
	return { profile: machine.filament, slot: null, material: "PLA", trayColor: null };
}

/**
 * `model` (a project's `3D/3dmodel.model`) with its plates where `machine`'s beds are: Bambu Studio lays out its beds
 * in a square grid with 20% gaps, each object in the middle of its bed.
 */
function placed(model: string, machine: Machine): string {
	const count = (model.match(/<item\b/g) ?? []).length;
	const cols = Math.ceil(Math.sqrt(Math.max(1, count)));
	const [x0, y0, x1, y1] = machine.area;
	const w = x1 - x0;
	const d = y1 - y0;
	let i = 0;
	return model.replace(
		/(<item\b[^>]*\btransform="1 0 0 0 1 0 0 0 1 )[-\d.e+]+ [-\d.e+]+( [-\d.e+]+")/g,
		(_m, a, b) => {
			const col = i % cols;
			const row = Math.floor(i / cols);
			i++;
			return `${a}${x0 + w * (0.5 + 1.2 * col)} ${y0 + d * (0.5 - 1.2 * row)}${b}`;
		},
	);
}

/**
 * Puts the prime tower where `machine` can print it. Bambu Studio's command line keeps its default place, made for a
 * 256 mm bed with one nozzle (x = 15, y = 220): kept when it is on the bed of a printer with one nozzle, else the place
 * Bambu Studio's window uses (a fraction of the bed), pulled inside the part of the bed every nozzle reaches.
 */
function towerOnBed(settings: Record<string, unknown>, machine: Machine): void {
	const width = Number(settings.prime_tower_width) || 35;
	const margin = 15;
	const [x0, y0, x1, y1] = machine.area;
	const [r0, s0, r1, s1] = machine.reach;
	const twoNozzles = r0 !== x0 || s0 !== y0 || r1 !== x1 || s1 !== y1;
	const inside = (n: number, lo: number, hi: number) => n >= lo + 5 && n + width + margin <= hi;
	const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo + margin), hi - width - margin);
	const place = (value: unknown, axis: 0 | 1) => {
		const n = Number(value);
		const [lo, hi, rlo, rhi] = axis === 0 ? [x0, x1, r0, r1] : [y0, y1, s0, s1];
		if (!twoNozzles && Number.isFinite(n) && inside(n, lo, hi)) return String(n);
		return String(Math.round(clamp(lo + machine.tower[axis] * (hi - lo), rlo, rhi)));
	};
	for (const [key, axis] of [
		["wipe_tower_x", 0],
		["wipe_tower_y", 1],
	] as const) {
		const value = settings[key];
		if (Array.isArray(value)) settings[key] = value.map((v) => place(v, axis));
	}
}

/** A warning for each color of the model no loaded filament has: what it prints with instead (none for a printer
 * not known). */
function colorWarnings(chosen: readonly Chosen[], trays: readonly Tray[]): string[] {
	if (!trays.some((t) => t.color)) return [];
	const out: string[] = [];
	for (const c of chosen) {
		if (c.grams === 0) continue;
		if (c.trayColor === null)
			out.push(`No loaded filament has the model's color ${c.color}: it is sliced with ${c.profile}`);
		else if (colorDistance(c.color, c.trayColor) >= NEAR)
			out.push(
				`No loaded filament has the model's color ${c.color}: it prints with the loaded ${c.trayColor} ` +
					`${String(c.material ?? "")} (${String(c.slot ?? "")}) unless you change the spool`.replace("  ", " "),
			);
	}
	return out;
}

/** A warning when the model has more colors than the printer has filaments loaded (none for a printer not known). */
function slotWarning(chosen: readonly Chosen[], trays: readonly Tray[]): string[] {
	const loaded = trays.filter((t) => t.color).length;
	const colors = chosen.filter((c) => c.grams !== 0).length;
	return loaded > 0 && colors > loaded
		? [`The model has ${colors} colors, the printer ${loaded} filaments loaded: some colors need a filament change`]
		: [];
}

/** A 20 mm cube as a binary STL: what Bambu Studio slices to write out the settings it would use. */
function cubeStl(): Buffer {
	const v = [
		[0, 0, 0],
		[20, 0, 0],
		[20, 20, 0],
		[0, 20, 0],
		[0, 0, 20],
		[20, 0, 20],
		[20, 20, 20],
		[0, 20, 20],
	];
	const f = [
		[0, 2, 1],
		[0, 3, 2],
		[4, 5, 6],
		[4, 6, 7],
		[0, 1, 5],
		[0, 5, 4],
		[1, 2, 6],
		[1, 6, 5],
		[2, 3, 7],
		[2, 7, 6],
		[3, 0, 4],
		[3, 4, 7],
	];
	const out = Buffer.alloc(84 + f.length * 50);
	out.writeUInt32LE(f.length, 80);
	f.forEach((t, i) => {
		t.forEach((corner, k) => {
			(v[corner] as number[]).forEach((c, j) => {
				out.writeFloatLE(c, 84 + i * 50 + 12 + k * 12 + j * 4);
			});
		});
	});
	return out;
}

/** Runs Bambu Studio's command line; answers its output. */
function studio(args: readonly string[], timeoutMs: number): Promise<string> {
	return new Promise((done) => {
		execFile(
			STUDIO,
			args,
			{ timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
			(error, stdout, stderr) => {
				done(`${stdout ?? ""}${stderr ?? ""}${error && !stdout && !stderr ? error.message : ""}`);
			},
		);
	});
}

const plateCount = (zip: Map<string, Buffer>) =>
	(
		zip
			.get("Metadata/model_settings.config")
			?.toString("utf8")
			.match(/<plate>/g) ?? []
	).length;

/**
 * Writes `ready`: `project` with `target`'s machine, process and filament settings (each color on the loaded filament
 * nearest to it) in its `Metadata/project_settings.config`, so Bambu Studio opens it as a whole project rather than
 * geometry only. Answers the filaments chosen. `prof` is the folder for the profiles handed to Bambu Studio.
 */
async function settleInto(
	project: string,
	ready: string,
	target: Target,
	trays: readonly Tray[],
	prof: string,
): Promise<Chosen[]> {
	const preview = JSON.parse(await readFile(path.join(path.dirname(project), "preview.json"), "utf8")) as {
		parts: { color: string; filament: number }[];
	};
	const palette = preview.parts.slice(0, MAX_FILAMENTS).map((p) => ({ color: p.color, filament: p.filament }));
	const [machines, processes, filaments] = await Promise.all([
		indexProfiles("machine"),
		indexProfiles("process"),
		indexProfiles("filament"),
	]);
	await mkdir(prof, { recursive: true });
	const machine = await machineNamed(target.machine);
	const m = resolve(machines, machine.machine);
	const p = resolve(processes, target.process || machine.process);
	p.curr_bed_type = BED;
	m.from = "system";
	p.from = "system";
	await writeFile(path.join(prof, "machine.json"), JSON.stringify(m));
	await writeFile(path.join(prof, "process.json"), JSON.stringify(p));
	const chosen: Chosen[] = [];
	const files: string[] = [];
	for (const e of [...palette].sort((a, b) => a.filament - b.filament)) {
		const pick = await pickFilament(filaments, machine, e.color, trays);
		const f = resolve(filaments, pick.profile);
		f.filament_colour = [e.color];
		f.from = "system";
		const file = path.join(prof, `filament${e.filament}.json`);
		await writeFile(file, JSON.stringify(f));
		files.push(file);
		chosen.push({ ...pick, color: e.color, filament: e.filament });
	}
	const tmp = await mkdtemp(path.join(tmpdir(), "pi-printing-"));
	try {
		await writeFile(path.join(tmp, "cube.stl"), cubeStl());
		const log = await studio(
			[
				"--allow-mix-temp",
				"--load-settings",
				`${prof}/machine.json;${prof}/process.json`,
				"--load-filaments",
				files.join(";"),
				"--slice",
				"0",
				"--outputdir",
				tmp,
				"--export-3mf",
				"template.3mf",
				path.join(tmp, "cube.stl"),
			],
			600_000,
		);
		const template = await readFile(path.join(tmp, "template.3mf")).catch(() => {
			throw new Fail("Bambu Studio could not prepare the printer's settings", { log: log.slice(-3000) });
		});
		const settings = JSON.parse(
			(readZip(template).get("Metadata/project_settings.config") as Buffer).toString("utf8"),
		) as Record<string, unknown>;
		settings.curr_bed_type = BED;
		towerOnBed(settings, machine);
		const source = readZip(await readFile(project));
		const count = plateCount(source);
		for (const key of ["wipe_tower_x", "wipe_tower_y"]) {
			const value = settings[key];
			if (count > 1 && Array.isArray(value) && value.length) settings[key] = new Array(count).fill(value[0]);
		}
		const entries: [string, string | Buffer][] = [...source]
			.filter(([name]) => name !== "Metadata/project_settings.config")
			.map(([name, data]) => [name, name === "3D/3dmodel.model" ? placed(data.toString("utf8"), machine) : data]);
		entries.push(["Metadata/project_settings.config", JSON.stringify(settings, null, 1)]);
		await writeAtomic(ready, writeZip(entries));
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
	return chosen;
}

/** The project with `target`'s settings and filaments in it, unsliced (what Bambu Studio opens as a whole project). */
export async function settle(project: string, ready: string, target: Target, trays: readonly Tray[]) {
	await mkdir(path.dirname(ready), { recursive: true });
	const prof = await mkdtemp(path.join(tmpdir(), "pi-printing-profiles-"));
	try {
		const chosen = await settleInto(project, ready, target, trays, prof);
		return { project: ready, filaments: chosen };
	} finally {
		await rm(prof, { recursive: true, force: true });
	}
}

/** Slices the project with `target`'s profiles in `out`: time, layers, grams per filament, the sliced 3MF. */
export async function slice(project: string, out: string, target: Target, trays: readonly Tray[]) {
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	const ready = path.join(out, "project.3mf");
	const chosen = await settleInto(project, ready, target, trays, path.join(out, "profiles"));
	const sliced = path.join(out, "sliced");
	await mkdir(sliced);
	const log = await studio(
		["--allow-mix-temp", "--slice", "0", "--outputdir", sliced, "--export-3mf", "sliced.gcode.3mf", ready],
		1_800_000,
	);
	await writeFile(path.join(sliced, "log.txt"), log);
	let result: { return_code?: number; error_string?: string } = {};
	try {
		result = JSON.parse(await readFile(path.join(sliced, "result.json"), "utf8"));
	} catch {}
	const gcodes = (await readdir(sliced)).filter((n) => /^plate_.*\.gcode$/.test(n)).sort();
	if ((result.return_code ?? -1) !== 0 || !gcodes.length) {
		throw new Fail(`Slicing failed: ${result.error_string || "no G-code"}`, {
			log: log.slice(-3000),
			project: ready,
		});
	}
	const count = plateCount(readZip(await readFile(ready)));
	if (gcodes.length !== count) {
		throw new Fail(`Expected ${count} plates, but Bambu Studio sliced ${gcodes.length}`, { project: ready });
	}
	const grams: number[] = [];
	const meters: number[] = [];
	let layers = 0;
	const times: (string | null)[] = [];
	for (const gcode of gcodes) {
		const head = (await readFile(path.join(sliced, gcode))).subarray(0, 200_000).toString("utf8");
		const find = (pattern: RegExp) => pattern.exec(head)?.[1]?.trim() ?? null;
		for (const [values, unit] of [
			[grams, "weight \\[g\\]"],
			[meters, "length \\[mm\\]"],
		] as const) {
			const row = find(new RegExp(`; total filament ${unit} : (.*)`)) ?? "";
			row.split(",").forEach((value, i) => {
				if (!value.trim()) return;
				while (values.length <= i) values.push(0);
				values[i] = (values[i] as number) + Number(value);
			});
		}
		layers += Number(find(/; total layer number: (\d+)/) ?? 0);
		times.push(find(/; total estimated time: (.*)/) ?? find(/model printing time: ([^;]*)/));
	}
	let time = times[0] ?? null;
	if (times.length > 1) {
		const units: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 };
		let secs = 0;
		for (const t of times)
			for (const m of (t ?? "").matchAll(/(\d+)\s*([dhms])/g)) secs += Number(m[1]) * (units[m[2] as string] ?? 0);
		time =
			secs && times.every(Boolean)
				? `${Math.floor(secs / 3600)}h ${Math.floor(secs / 60) % 60}m ${secs % 60}s`
				: null;
	}
	for (const c of chosen) {
		const i = c.filament - 1;
		c.grams = i < grams.length ? Math.round((grams[i] as number) * 100) / 100 : null;
		c.meters = i < meters.length ? Math.round(((meters[i] as number) / 1000) * 100) / 100 : null;
	}
	const used = chosen.filter((c) => c.grams);
	return {
		time,
		layers: layers || null,
		grams: grams.length ? Math.round(grams.reduce((a, b) => a + b, 0) * 100) / 100 : null,
		filaments: used.length ? used : chosen,
		project: ready,
		gcode3mf: path.join(sliced, "sliced.gcode.3mf"),
		warnings: [
			...slotWarning(chosen, trays),
			...colorWarnings(chosen, trays),
			...(log.match(/\[warning\][^\n]*/gi) ?? []).slice(0, 10),
		],
	};
}
