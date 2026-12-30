// What of a printer's status is known. A status starts with zeros and keeps its last values once the printer is gone, so
// everything here is `null` while it isn't connected or never said how it is. Right after it comes back the last values
// count until its first report: the status doesn't tell them apart.

import type { PrinterStatus, Tray } from "../contract.ts";

/** A place for a spool: a loaded one's color (`""`: not said), `empty`, or `unknown`. */
export type Place =
	| { readonly kind: "loaded"; readonly color: string }
	| { readonly kind: "empty" }
	| { readonly kind: "unknown" };

/** A temperature and its target (0: none). */
export type Heat = { readonly now: number; readonly target: number };

export type Readings = {
	/** `IDLE`, `RUNNING`, …; `null` unknown. */
	readonly state: string | null;
	/** Percent of the job, while there is one to show. */
	readonly percent: number | null;
	/** The layer it is at, and of how many. */
	readonly layers: readonly [at: number, of: number] | null;
	readonly nozzle: Heat | null;
	readonly bed: Heat | null;
	readonly chamber: number | null;
	readonly light: boolean | null;
	readonly camera: boolean | null;
	/** Each AMS and its places; none: the printer has no AMS, or never said so. */
	readonly ams: readonly (readonly Place[])[];
	readonly external: Place;
	/** What is on the external spool, `""` not said. */
	readonly filament: string;
};

const JOB = new Set(["RUNNING", "PAUSE", "FINISH"]);

/** What is known of a printer with `status` now. */
export function readingsOf(status: PrinterStatus): Readings {
	const known = status.link === "online" && status.state !== "";
	const job = known && JOB.has(status.state);
	const heat = (now: number, target: number): Heat | null => (known && now > 0 ? { now, target } : null);
	const external = status.trays.find((tray) => tray.slot === "Ext");
	return {
		state: known ? status.state : null,
		percent: job ? Math.max(0, Math.min(100, status.percent)) : null,
		layers: job && status.layers > 0 ? [status.layer, status.layers] : null,
		nozzle: heat(status.nozzle, status.nozzleTarget),
		bed: heat(status.bed, status.bedTarget),
		chamber: known && status.chamber > 0 ? status.chamber : null,
		light: known ? status.light : null,
		camera: known ? status.camera : null,
		ams: amsOf(status.trays).map((places) => places.map((tray) => placeOf(tray, known))),
		external: placeOf(external, known),
		filament: known ? external?.name || external?.material || "" : "",
	};
}

/** What the labels leave out about the job, for the view to say beside them. */
export type BesideLabels = {
	readonly job: string;
	/** How far it is while it prepares: the label says only that it does. */
	readonly percent: number | null;
	readonly layers: readonly [at: number, of: number] | null;
	/** Minutes left, 0: not said. */
	readonly remaining: number;
};

export function besideLabels(status: PrinterStatus): BesideLabels {
	const { state } = readingsOf(status);
	const prepares = state === "PREPARE";
	return {
		job: state === null ? "" : status.job,
		percent: prepares ? status.percent : null,
		layers: prepares && status.layers > 0 ? [status.layer, status.layers] : null,
		remaining: prepares || state === "RUNNING" || state === "PAUSE" ? status.remaining : 0,
	};
}

/** An AMS with several places has four. */
const PLACES = 4;

/** The trays of each AMS (`A1`, `A2`, …, `B1`, …) by place, `undefined` where none was reported. */
function amsOf(trays: readonly Tray[]): (Tray | undefined)[][] {
	const units = Map.groupBy(
		trays.filter((tray) => tray.slot !== "Ext"),
		(tray) => tray.slot.slice(0, 1),
	);
	return [...units.values()].map((unit) =>
		Array.from({ length: unit.length === 1 ? 1 : Math.max(PLACES, unit.length) }, (_, at) =>
			unit.length === 1 ? unit[0] : unit.find((tray) => tray.slot.slice(1) === String(at + 1)),
		),
	);
}

function placeOf(tray: Tray | undefined, known: boolean): Place {
	if (!known) return { kind: "unknown" };
	return tray === undefined || tray.material === "" ? { kind: "empty" } : { kind: "loaded", color: tray.color };
}
