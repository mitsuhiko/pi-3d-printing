// The printers this Pi owns, on the server: one object per Pi (`Printers`, a local object), talking to each Bambu Lab
// printer on the local network over its MQTT (TLS, port 8883, user `bblp`, the LAN access code), which reports its
// status and takes a `pushall` asking for all of it. Status only, but for the chamber light: a printer in cloud mode
// takes no control commands from here. An access code is read from Bambu Studio's settings on this computer (it keeps
// one per printer it saw), unless one was typed in. The printers are kept in a small file of the plugin's folder in the
// user's data; projects pick from them (the workshop's lineup).
//
// Printers announce themselves by SSDP-like broadcasts on UDP 2021; `discover` listens for a few seconds.

import dgram from "node:dgram";
import { readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
	arr,
	bool as boolSchema,
	type FacetHost,
	method,
	num as numSchema,
	obj,
	opt,
	type PiRoamPrincipal,
	str,
} from "@earendil-works/pi-roam/v1";
import { Camera } from "./camera.ts";
import {
	CameraFrame,
	FoundPrinter,
	OwnedPrinter,
	type PrinterConfig,
	type PrinterStatus,
	type Tray,
} from "./contract.ts";
import { MqttClient } from "./mqtt.ts";
import { DATA_DIR, ensureDir } from "./paths.ts";
import { printingPlugin } from "./plugin.ts";
import { machineFor } from "./toolkit/index.ts";

/** The printers this Pi owns: their setup and live status, and the ways to find more and own them. */
export const Printers = printingPlugin.local("printers", {
	version: 1,
	params: {},
	members: {
		/** The owned printers; `loaded` once the saved ones are read. */
		owned: obj({ loaded: boolSchema(), printers: arr(OwnedPrinter) }),
		discover: method(obj({}), arr(FoundPrinter)),
		/** Owns the printer at `host` with `serial` (again: its new address or access code); answers its setup. */
		own: method(obj({ host: str(), serial: str(), accessCode: opt(str()) }), OwnedPrinter),
		refresh: method(obj({ serial: str() })),
		snapshot: method(obj({ serial: str(), after: opt(numSchema()) }), CameraFrame),
		setLight: method(obj({ serial: str(), on: boolSchema() })),
	},
});

/** What is kept on disk of an owned printer. */
type Saved = { host: string; serial: string; name: string; model: string; accessCode?: string };

const SAVED = path.join(DATA_DIR, "printers.json");
/** Where the one printer of the plugin's first version was kept. */
const LEGACY = path.join(DATA_DIR, "printer.json");
const STUDIO_CONF = path.join(homedir(), "Library", "Application Support", "BambuStudio", "BambuStudio.conf");

export const OFFLINE: PrinterStatus = {
	link: "offline",
	problem: "",
	state: "",
	job: "",
	percent: 0,
	layer: 0,
	layers: 0,
	remaining: 0,
	nozzle: 0,
	nozzleTarget: 0,
	bed: 0,
	bedTarget: 0,
	chamber: 0,
	trays: [],
	light: false,
	camera: false,
	alerts: [],
	nozzleDiameter: "",
	updatedAt: 0 as PrinterStatus["updatedAt"],
};

/** Bambu Studio's access codes by serial, read now (it rewrites the file as it runs). */
export async function studioCodes(): Promise<Record<string, string>> {
	try {
		const text = await readFile(STUDIO_CONF, "utf8");
		const json = JSON.parse(text.split("# MD5")[0] ?? "{}") as Record<string, unknown>;
		const codes: Record<string, string> = {};
		for (const key of ["access_code", "user_access_code"]) {
			const map = json[key];
			if (map !== null && typeof map === "object") {
				for (const [serial, code] of Object.entries(map))
					if (typeof code === "string" && code !== "") codes[serial] = code;
			}
		}
		return codes;
	} catch {
		return {};
	}
}

/** Listens for printers' broadcasts for `ms`. */
export function listen(ms: number): Promise<{ host: string; serial: string; name: string; model: string }[]> {
	return new Promise((resolve) => {
		const found = new Map<string, { host: string; serial: string; name: string; model: string }>();
		const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
		const done = () => {
			try {
				socket.close();
			} catch {}
			resolve([...found.values()]);
		};
		socket.on("error", done);
		socket.on("message", (data, info) => {
			const text = data.toString("utf8");
			const header = (name: string) => new RegExp(`^${name}:\\s*(.*)$`, "im").exec(text)?.[1]?.trim() ?? "";
			const serial = header("USN");
			if (serial === "" || found.has(serial)) return;
			found.set(serial, {
				host: header("Location") || info.address,
				serial,
				name: header("DevName.bambu.com") || serial,
				model: modelOf(serial, header("DevModel.bambu.com")),
			});
		});
		socket.bind(2021, () => setTimeout(done, ms));
	});
}

/** Bambu's model codes as people know them. */
function modelName(code: string): string {
	const names: Record<string, string> = {
		N10: "H3C",
		O1C: "H2C",
		O1D: "H2D",
		O1S: "H2S",
		BL_P001: "X1C",
		C11: "P1P",
		C12: "P1S",
		N1: "A1 mini",
		N2S: "A1",
		N7: "P2S",
	};
	return names[code] ?? code;
}

/** The model a serial number names by its first three characters (`sn_prefix` in Bambu Studio's `printers/*.json`),
 * whatever code the printer announces; `""` unknown. */
function modelFromSerial(serial: string): string {
	const prefixes: Record<string, string> = {
		"00M": "X1C",
		"00W": "X1",
		"03W": "X1E",
		"01S": "P1P",
		"01P": "P1S",
		"22E": "P2S",
		"030": "A1 mini",
		"039": "A1",
		"093": "H2S",
		"094": "H2D",
		"31B": "H2C",
		"32X": "H3C",
	};
	return prefixes[serial.slice(0, 3).toUpperCase()] ?? "";
}

/** The model of printer `serial`: what its serial names, as a model can announce codes not known here; else the first
 * of `known` that says one (a name or a code, announced or saved). */
export function modelOf(serial: string, ...known: (string | undefined)[]): string {
	return modelFromSerial(serial) || modelName(known.find((one) => one) ?? "");
}

/** One owned printer's connection: its MQTT client, its merged report, its camera. */
class Connection {
	readonly saved: Saved;
	config: PrinterConfig;
	status: PrinterStatus = OFFLINE;
	readonly camera = new Camera();
	#client: MqttClient | undefined;
	#raw: Record<string, unknown> = {};
	#code = "";
	#flush: ReturnType<typeof setTimeout> | undefined;
	#ended = false;
	readonly #changed: () => void;

	constructor(saved: Saved, changed: () => void) {
		this.saved = saved;
		this.#changed = changed;
		this.config = {
			host: saved.host,
			serial: saved.serial,
			name: saved.name,
			model: saved.model,
			code: "none",
			machine: "",
			volume: [],
		};
	}

	#set(status: PrinterStatus): void {
		this.status = status;
		this.#changed();
	}

	#publish(): void {
		if (this.#flush !== undefined) return;
		this.#flush = setTimeout(() => {
			this.#flush = undefined;
			if (this.#ended) return;
			const before = this.status;
			this.#set(statusOf(this.#raw, before));
			if (this.status.nozzleDiameter !== before.nozzleDiameter) void this.#profile();
			const ipcam = isObject(this.#raw.ipcam) ? this.#raw.ipcam : undefined;
			const url = text(ipcam?.rtsp_url);
			this.camera.set(
				url.startsWith("rtsp") ? url.replace("://", `://bblp:${encodeURIComponent(this.#code)}@`) : "",
			);
		}, 250);
	}

	/** The printer profile of its model and nozzle. */
	async #profile(): Promise<void> {
		const machine = await machineFor(this.saved.model, this.status.nozzleDiameter || "0.4").catch(() => undefined);
		this.config = { ...this.config, machine: machine?.machine ?? "", volume: machine ? [...machine.volume] : [] };
		this.#changed();
	}

	async connect(): Promise<void> {
		this.disconnect();
		if (this.#ended) return;
		const saved = this.saved;
		const codes = await studioCodes();
		this.#code = saved.accessCode || codes[saved.serial] || "";
		this.config = {
			...this.config,
			host: saved.host,
			name: saved.name,
			model: saved.model,
			code: saved.accessCode ? "typed" : this.#code ? "studio" : "none",
		};
		await this.#profile();
		if (!this.#code) {
			this.#set({ ...OFFLINE, problem: "No access code for this printer" });
			return;
		}
		this.#set({ ...this.status, link: "connecting", problem: "" });
		const c = new MqttClient({
			host: saved.host,
			port: 8883,
			username: "bblp",
			password: this.#code,
			clientId: `pi-printing-${Math.random().toString(36).slice(2, 10)}`,
		});
		this.#client = c;
		c.subscribe(`device/${saved.serial}/report`);
		c.on("connect", () => {
			c.publish(
				`device/${saved.serial}/request`,
				JSON.stringify({ pushing: { sequence_id: "0", command: "pushall" } }),
			);
			this.#set({ ...this.status, link: "online", problem: "" });
		});
		c.on("message", (_topic: string, payload: Buffer) => {
			try {
				const message = JSON.parse(payload.toString("utf8")) as { print?: Record<string, unknown> };
				if (message.print === undefined) return;
				this.#raw = merge(this.#raw, message.print);
				this.#publish();
			} catch {}
		});
		c.on("error", (error: Error) => {
			this.#set({ ...this.status, link: "offline", problem: error.message });
		});
		c.on("close", () => {
			if (this.#client === c && this.status.link !== "offline") this.#set({ ...this.status, link: "offline" });
		});
	}

	disconnect(): void {
		this.#client?.end();
		this.#client = undefined;
		this.#raw = {};
	}

	end(): void {
		this.#ended = true;
		this.camera.stop();
		if (this.#flush !== undefined) clearTimeout(this.#flush);
		this.disconnect();
	}

	async refresh(): Promise<void> {
		if (this.#client === undefined) return this.connect();
		this.#client.publish(
			`device/${this.saved.serial}/request`,
			JSON.stringify({ pushing: { sequence_id: String(Date.now()), command: "pushall" } }),
		);
	}

	setLight(on: boolean): void {
		if (this.#client === undefined || !this.#client.connected) throw new Error("the printer is offline");
		const command = {
			system: {
				sequence_id: String(Date.now()),
				command: "ledctrl",
				led_node: "chamber_light",
				led_mode: on ? "on" : "off",
				led_on_time: 500,
				led_off_time: 500,
				loop_times: 0,
				interval_time: 0,
			},
		};
		this.#client.publish(`device/${this.saved.serial}/request`, JSON.stringify(command));
		this.#raw = merge(this.#raw, { lights_report: [{ node: "chamber_light", mode: on ? "on" : "off" }] });
		this.#set({ ...this.status, light: on });
	}

	async snapshot(after: number) {
		const frame = await this.camera.frame(after);
		if (frame === undefined) {
			const problem = this.status.camera
				? this.camera.problem || "no picture yet"
				: "the printer streams no camera: turn on LAN Only Liveview";
			return { data: "", mimeType: "image/jpeg", at: 0, problem };
		}
		return { data: frame.jpeg.toString("base64"), mimeType: "image/jpeg", at: frame.at, problem: "" };
	}
}

/** The saved printers: `printers.json`, else the first version's one printer. */
async function readSaved(): Promise<Saved[] | undefined> {
	try {
		const kept = JSON.parse(await readFile(SAVED, "utf8")) as { printers?: Saved[] };
		return Array.isArray(kept.printers) ? kept.printers : [];
	} catch {}
	try {
		const one = JSON.parse(await readFile(LEGACY, "utf8")) as Saved;
		return one.serial ? [one] : [];
	} catch {}
	return undefined;
}

async function writeSaved(printers: readonly Saved[]): Promise<void> {
	await ensureDir(DATA_DIR);
	const tmp = `${SAVED}.tmp`;
	await writeFile(tmp, JSON.stringify({ printers }, null, 2), { mode: 0o600 });
	await rename(tmp, SAVED);
}

/** Serves `Printers` on `host`. */
export function servePrinters(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Printers, (_params, self) => {
		const owned = self.writable<{ loaded: boolean; printers: OwnedPrinter[] }>({ loaded: false, printers: [] });
		const connections = new Map<string, Connection>();
		let loaded = false;
		let ended = false;
		const changed = () => {
			if (ended) return;
			owned.set({
				loaded,
				printers: [...connections.values()].map((c) => ({ config: c.config, status: c.status })),
			});
		};
		const add = (kept: Saved) => {
			const saved = { ...kept, model: modelOf(kept.serial, kept.model) };
			connections.get(saved.serial)?.end();
			const c = new Connection(saved, changed);
			connections.set(saved.serial, c);
			changed();
			void c.connect();
			return c;
		};
		const connection = (serial: string) => {
			const c = connections.get(serial);
			if (c === undefined) throw new Error(`printing: this Pi owns no printer ${serial}`);
			return c;
		};
		const init = async () => {
			let saved = await readSaved();
			if (saved === undefined) {
				// Nothing set up: the first printer that answers with an access code Bambu Studio knows.
				const codes = await studioCodes();
				const found = (await listen(6_000)).find((one) => codes[one.serial] !== undefined);
				saved = found ? [{ host: found.host, serial: found.serial, name: found.name, model: found.model }] : [];
				if (!ended) await writeSaved(saved);
			}
			if (ended) return;
			for (const one of saved) add(one);
			loaded = true;
			changed();
		};
		self.open(
			async () => {
				void init();
				return null;
			},
			() => {
				ended = true;
				for (const c of connections.values()) c.end();
			},
		);

		return {
			owned: self.derive([owned], ([value]) => value),
			discover: async () => {
				const codes = await studioCodes();
				const heard = await listen(6_000);
				const mine = [...connections.values()].map((c) => ({
					host: c.saved.host,
					serial: c.saved.serial,
					name: c.saved.name,
					model: c.saved.model,
					studioCode: codes[c.saved.serial] !== undefined,
					owned: true,
				}));
				const others = heard
					.filter((one) => !connections.has(one.serial))
					.map((one) => ({ ...one, studioCode: codes[one.serial] !== undefined, owned: false }));
				return [...mine, ...others];
			},
			own: async ({ host, serial, accessCode }) => {
				const before = connections.get(serial)?.saved;
				const heard = before !== undefined && !accessCode && host === before.host ? [] : await listen(3_000);
				const found = heard.find((one) => one.serial === serial);
				const saved: Saved = {
					host,
					serial,
					name: found?.name ?? before?.name ?? serial,
					model: modelOf(serial, found?.model, before?.model),
					...(accessCode ? { accessCode } : before?.accessCode ? { accessCode: before.accessCode } : {}),
				};
				const c = before !== undefined && host === before.host && !accessCode ? connection(serial) : add(saved);
				await writeSaved([...connections.values()].map((one) => one.saved));
				if (c.config.machine === "") await c.connect();
				return { config: c.config, status: c.status };
			},
			setLight: async ({ serial, on }) => {
				connection(serial).setLight(on);
				return null;
			},
			snapshot: async ({ serial, after }) => connection(serial).snapshot(after ?? 0),
			refresh: async ({ serial }) => {
				await connection(serial).refresh();
				return null;
			},
		};
	});
}

/** `next` merged into `base`: objects deeply, anything else replaced. */
function merge(base: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = { ...base };
	for (const [key, value] of Object.entries(next)) {
		const before = out[key];
		out[key] = isObject(value) && isObject(before) ? merge(before, value) : value;
	}
	return out;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function num(value: unknown): number {
	const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : Number.NaN;
	return Number.isFinite(n) ? n : 0;
}

function text(value: unknown): string {
	return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

/** The status people see, from the printer's merged report. */
export function statusOf(raw: Record<string, unknown>, before: PrinterStatus): PrinterStatus {
	const trays: Tray[] = [];
	const ams = isObject(raw.ams) ? raw.ams : undefined;
	const units = Array.isArray(ams?.ams) ? (ams.ams as unknown[]) : [];
	units.forEach((unit, unitIndex) => {
		if (!isObject(unit)) return;
		const letter = String.fromCharCode(65 + unitIndex);
		const slots = Array.isArray(unit.tray) ? (unit.tray as unknown[]) : [];
		for (const tray of slots) {
			if (!isObject(tray)) continue;
			trays.push(trayOf(tray, `${letter}${num(tray.id) + 1}`));
		}
	});
	// The external spool: `vt_tray`, or `vir_slot` with one entry on newer printers (P2S). With several external slots
	// it isn't known here which is which, so those stay out.
	const virtual = Array.isArray(raw.vir_slot) && raw.vir_slot.length === 1 ? (raw.vir_slot as unknown[]) : [];
	const external = [raw.vt_tray, ...virtual].find((one) => isObject(one) && text(one.tray_type) !== "");
	if (isObject(external)) trays.push(trayOf(external, "Ext"));
	const hms = Array.isArray(raw.hms) ? (raw.hms as unknown[]) : [];
	const alerts = hms.flatMap((one) => {
		if (!isObject(one)) return [];
		const attr = num(one.attr) >>> 0;
		const code = num(one.code) >>> 0;
		const hex = (n: number) => n.toString(16).toUpperCase().padStart(8, "0");
		const a = hex(attr);
		const c = hex(code);
		return [`HMS_${a.slice(0, 4)}_${a.slice(4)}_${c.slice(0, 4)}_${c.slice(4)}`];
	});
	return {
		link: before.link === "offline" ? "online" : before.link,
		problem: "",
		state: text(raw.gcode_state),
		job: text(raw.subtask_name),
		percent: num(raw.mc_percent),
		layer: num(raw.layer_num),
		layers: num(raw.total_layer_num),
		remaining: num(raw.mc_remaining_time),
		nozzle: round(num(raw.nozzle_temper)),
		nozzleTarget: round(num(raw.nozzle_target_temper)),
		bed: round(num(raw.bed_temper)),
		bedTarget: round(num(raw.bed_target_temper)),
		chamber: chamberOf(raw),
		trays,
		light: (Array.isArray(raw.lights_report) ? (raw.lights_report as unknown[]) : []).some(
			(one) => isObject(one) && one.node === "chamber_light" && one.mode === "on",
		),
		camera: text((isObject(raw.ipcam) ? raw.ipcam : {}).rtsp_url).startsWith("rtsp"),
		alerts,
		nozzleDiameter: nozzleOf(raw),
		updatedAt: Date.now() as PrinterStatus["updatedAt"],
	};
}

/** The chamber's temperature: `chamber_temper`, or on newer printers (P2S) `device.ctc.info.temp`, which can hold the
 * target in its high 16 bits and the current temperature in its low ones. */
function chamberOf(raw: Record<string, unknown>): number {
	if (raw.chamber_temper !== undefined) return round(num(raw.chamber_temper));
	const device = isObject(raw.device) ? raw.device : {};
	const ctc = isObject(device.ctc) ? device.ctc : {};
	return num((isObject(ctc.info) ? ctc.info : {}).temp) & 0xffff;
}

/** The nozzle's diameter as the printer reports it (`0.4`), `""` unknown. */
function nozzleOf(raw: Record<string, unknown>): string {
	const n = num(raw.nozzle_diameter);
	return n > 0 ? String(Math.round(n * 10) / 10) : "";
}

function round(n: number): number {
	return Math.round(n * 10) / 10;
}

function trayOf(tray: Record<string, unknown>, slot: string): Tray {
	const color = text(tray.tray_color);
	return {
		slot,
		color: color.length >= 6 ? `#${color.slice(0, 6).toUpperCase()}` : "",
		material: text(tray.tray_type),
		name: text(tray.tray_sub_brands),
		profile: text(tray.tray_info_idx),
		remain: tray.remain === undefined ? -1 : num(tray.remain),
	};
}
