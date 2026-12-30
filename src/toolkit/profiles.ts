// Bambu Studio's printer profiles, read from its app: the machines it knows (each model and nozzle: its build volume,
// its default print and filament profiles), the print profiles each takes, and the filament profiles by name.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PLATFORM } from "../platform.ts";

export const PROFILES = PLATFORM.profiles;

export type Profile = Record<string, unknown>;

/** A printer Bambu Studio slices for: a machine profile (a model with a nozzle) and what it says of itself. */
export type Machine = {
	/** The machine profile's name: `Bambu Lab A1 0.4 nozzle`. */
	readonly machine: string;
	/** The printer model: `Bambu Lab A1`. */
	readonly model: string;
	/** The nozzle diameter: `0.4`. */
	readonly nozzle: string;
	/** The build volume in mm: x, y, z. */
	readonly volume: readonly [number, number, number];
	/** The bed's area: its lowest and highest corner in x and y. */
	readonly area: readonly [number, number, number, number];
	/** Where all its nozzles reach (a printer with two reaches less than its bed): lowest and highest corner. */
	readonly reach: readonly [number, number, number, number];
	/** Where Bambu Studio puts the prime tower, as a fraction of the bed (x, y). */
	readonly tower: readonly [number, number];
	/** The print profile it starts with: `0.20mm Standard @BBL A1`. */
	readonly process: string;
	/** The print profiles it takes, its default first. */
	readonly processes: readonly string[];
	/** The filament profile it starts with: `Bambu PLA Basic @BBL A1`. */
	readonly filament: string;
	/** What its filament profiles' names end with: `@BBL A1`. */
	readonly suffix: string;
};

const indexes = new Map<string, Promise<Map<string, Profile>>>();

/** Bambu Studio's profiles of `kind` (machine, process, filament) by name, read once. */
export function indexProfiles(kind: string): Promise<Map<string, Profile>> {
	let found = indexes.get(kind);
	if (!found) {
		found = (async () => {
			const dir = path.join(PROFILES, kind);
			const names = (await readdir(dir, { recursive: true })).filter((n) => n.endsWith(".json")).sort();
			const index = new Map<string, Profile>();
			for (const name of names) {
				try {
					const d = JSON.parse(await readFile(path.join(dir, name), "utf8")) as Profile;
					if (typeof d.name === "string") index.set(d.name, d);
				} catch {}
			}
			return index;
		})();
		found.catch(() => indexes.delete(kind));
		indexes.set(kind, found);
	}
	return found;
}

/** Profile `name` with what it inherits. */
export function resolve(index: Map<string, Profile>, name: string): Profile {
	const d = index.get(name);
	if (!d) throw new Error(`Bambu Studio has no profile "${name}"`);
	const base = typeof d.inherits === "string" && d.inherits ? resolve(index, d.inherits) : {};
	const merged: Profile = { ...base, ...d };
	delete merged.inherits;
	return merged;
}

const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

const first = (value: unknown): string => (typeof value === "string" ? value : (strings(value)[0] ?? ""));

let machines: Promise<Machine[]> | undefined;

/** Every machine Bambu Studio offers (its instantiable machine profiles), by name. */
export function listMachines(): Promise<Machine[]> {
	machines ??= (async () => {
		const [index, processes] = await Promise.all([indexProfiles("machine"), indexProfiles("process")]);
		const compatible = new Map<string, string[]>();
		for (const [name, p] of processes) {
			if (p.instantiation !== "true") continue;
			for (const printer of strings(resolve(processes, name).compatible_printers)) {
				compatible.set(printer, [...(compatible.get(printer) ?? []), name]);
			}
		}
		const out: Machine[] = [];
		for (const [name, d] of index) {
			if (d.instantiation !== "true") continue;
			try {
				const m = resolve(index, name);
				const corners = strings(m.printable_area).map((c) => c.split("x").map(Number) as [number, number]);
				const xs = corners.map((c) => c[0]);
				const ys = corners.map((c) => c[1]);
				const area: [number, number, number, number] = [
					Math.min(...xs),
					Math.min(...ys),
					Math.max(...xs),
					Math.max(...ys),
				];
				const height = Number(first(m.printable_height));
				if (!corners.length || !Number.isFinite(height)) continue;
				let reach = area;
				for (const one of strings(m.extruder_printable_area)) {
					const c = one.split(",").map((p) => p.split("x").map(Number) as [number, number]);
					const r = [
						Math.min(...c.map((p) => p[0])),
						Math.min(...c.map((p) => p[1])),
						Math.max(...c.map((p) => p[0])),
						Math.max(...c.map((p) => p[1])),
					] as const;
					reach = [
						Math.max(reach[0], r[0]),
						Math.max(reach[1], r[1]),
						Math.min(reach[2], r[2]),
						Math.min(reach[3], r[3]),
					];
				}
				const [tx = 0, ty = 1] = first(m.default_wipe_tower_pos).split("x").map(Number);
				const process = first(m.default_print_profile);
				const filament = first(m.default_filament_profile);
				const others = (compatible.get(name) ?? []).filter((p) => p !== process).sort();
				out.push({
					machine: name,
					model: first(m.printer_model),
					nozzle: first(m.nozzle_diameter) || first(m.printer_variant),
					volume: [area[2] - area[0], area[3] - area[1], height],
					area,
					reach,
					tower: [Number.isFinite(tx) ? tx : 0, Number.isFinite(ty) ? ty : 1],
					process,
					processes: process ? [process, ...others] : others,
					filament,
					suffix: filament.includes("@") ? filament.slice(filament.indexOf("@")) : "",
				});
			} catch {}
		}
		return out.sort((a, b) => a.machine.localeCompare(b.machine, "en", { numeric: true }));
	})();
	machines.catch(() => {
		machines = undefined;
	});
	return machines;
}

/** Machine profile `name`. */
export async function machineNamed(name: string): Promise<Machine> {
	const found = (await listMachines()).find((m) => m.machine === name);
	if (!found) throw new Error(`Bambu Studio has no printer profile "${name}"`);
	return found;
}

/** Bambu's names of its printer models (what a printer's broadcast and Bambu Studio's profiles call them). */
const MODELS: Readonly<Record<string, string>> = {
	X1C: "Bambu Lab X1 Carbon",
	"X1 Carbon": "Bambu Lab X1 Carbon",
};

/** The machine profile of a printer of model `model` (`H3C`, `A1 mini`, `X1C`) with a `nozzle` mm nozzle. */
export async function machineFor(model: string, nozzle = "0.4"): Promise<Machine | undefined> {
	const wanted = MODELS[model] ?? (model.startsWith("Bambu Lab ") ? model : `Bambu Lab ${model}`);
	const all = (await listMachines()).filter((m) => m.model === wanted);
	return all.find((m) => m.nozzle === nozzle) ?? all.find((m) => m.nozzle === "0.4") ?? all[0];
}
