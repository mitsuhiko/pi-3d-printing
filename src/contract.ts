// The 3D Printing plugin's kinds. Data only: every facet imports it.
//
// - The workshop (`mitsuhiko.printing.workshop`, "3D Printers"): one per project. The printers a project slices for, each
//   bound to a Bambu Studio printer profile: printers this Pi owns (Bambu Lab printers on the local network, found by
//   their broadcast, their access codes read from Bambu Studio's settings; each project picks from them) with their live
//   status (job, progress, temperatures, the filaments loaded in their slots), and profiles alone (a printer elsewhere).
// - The model (`mitsuhiko.printing.model`, "3D Model"): one per thing being made, usually in the session about it. Its
//   OpenSCAD source (a text people and agents edit at once), its parameters (OpenSCAD's customizer comments) and their
//   values (shared live: whoever moves a slider moves it for everyone), the render the server makes of them (a 3D
//   preview split by color, a Bambu Studio project), pins people put on the model for the agent, saved presets, and the
//   last slice.

import {
	agentTool,
	arr,
	bool,
	Caller,
	EpochMs,
	editor,
	type IdOf,
	int,
	type JsonValue,
	map,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	type Schema,
	type Static,
	str,
	TextReplacement,
	unknown,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { printingPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

// A reader's layout, independent of shared model parameters and presets.
export const PreviewAbove = printingPlugin.preference<boolean>("preview-above", {
	version: 1,
	schema: bool(),
	default: false,
});

// A reader's choice to watch the printers' cameras: off, a view fetches no pictures.
export const CameraShown = printingPlugin.preference<boolean>("camera-shown", {
	version: 1,
	schema: bool(),
	default: true,
});

// ---------------------------------------------------------------- the printer

/** A filament slot of the printer: where it is, what is loaded, how much is left. */
export const Tray = obj({
	/** The slot as people name it: `A1`…`A9` for the AMS, `Ext` for the external spool. */
	slot: str(),
	/** `#RRGGBB`, `""` when the slot is empty. */
	color: str(),
	/** `PLA`, `PETG`, … */
	material: str(),
	/** The material's brand line (`PLA Matte`). */
	name: str(),
	/** Bambu's filament id (`GFA01`): the slicer's profile for it. */
	profile: str(),
	/** Percent left, -1 unknown. */
	remain: int(),
});
export type Tray = Static<typeof Tray>;

/** The printer's live status, as its local MQTT reports it. */
export const PrinterStatus = obj({
	/** `offline`: no connection (yet), `connecting`, or `online`. */
	link: oneOf("offline", "connecting", "online"),
	/** Why it is offline, when it is. */
	problem: str(),
	/** `IDLE`, `PREPARE`, `RUNNING`, `PAUSE`, `FINISH`, `FAILED`, `""` unknown. */
	state: str(),
	job: str(),
	percent: int(),
	layer: int(),
	layers: int(),
	/** Minutes left. */
	remaining: int(),
	nozzle: num(),
	nozzleTarget: num(),
	bed: num(),
	bedTarget: num(),
	chamber: num(),
	trays: arr(Tray),
	/** Whether the chamber light is on. */
	light: bool(),
	/** Whether the printer streams its camera on the local network (LAN Only Liveview). */
	camera: bool(),
	/** Error codes the printer reports (HMS), as text. */
	alerts: arr(str()),
	/** The nozzle's diameter in mm as the printer reports it (`0.4`), `""` unknown. */
	nozzleDiameter: str(),
	updatedAt: EpochMs,
});
export type PrinterStatus = Static<typeof PrinterStatus>;

/** A printer this Pi owns (talks to), as everyone may see it (never its access code). */
export const PrinterConfig = obj({
	host: str(),
	serial: str(),
	name: str(),
	/** Bambu's name of its model: `H3C`, `A1 mini`. */
	model: str(),
	/** Where the access code comes from: Bambu Studio's settings, typed in, or none found. */
	code: oneOf("studio", "typed", "none"),
	/** Its Bambu Studio printer profile (`""`: none found for its model) and that profile's build volume. */
	machine: str(),
	volume: arr(num()),
});
export type PrinterConfig = Static<typeof PrinterConfig>;

/** A printer this Pi owns and its live status. */
export const OwnedPrinter = obj({ config: PrinterConfig, status: PrinterStatus });
export type OwnedPrinter = Static<typeof OwnedPrinter>;

const ENTRY_FIELDS = {
	id: str(),
	name: str({ max: 200 }),
	/** Bambu Studio's machine profile: `Bambu Lab A1 0.4 nozzle`. */
	machine: str(),
	/** Bambu Studio's print profile, `""`: the machine's default. */
	process: str(),
	/** The machine's build volume in mm (x, y, z). */
	volume: arr(num()),
	/** The owned printer's serial, `""`: a profile alone (a printer elsewhere). */
	serial: str(),
};

/** A printer of a project, as the project keeps it: a printer profile, and the owned printer it is (none: a profile). */
export const PrinterEntry = obj(ENTRY_FIELDS);
export type PrinterEntry = Static<typeof PrinterEntry>;

/** A printer of a project as everyone sees it: its entry, and for an owned printer its address and live status. */
export const ProjectPrinter = obj({
	...ENTRY_FIELDS,
	owned: bool(),
	host: str(),
	model: str(),
	code: oneOf("studio", "typed", "none"),
	status: PrinterStatus,
});
export type ProjectPrinter = Static<typeof ProjectPrinter>;

/** A printer profile Bambu Studio offers: a model with a nozzle, its build volume and its print profiles. */
export const PrinterProfile = obj({
	machine: str(),
	model: str(),
	nozzle: str(),
	volume: arr(num()),
	/** Its print profiles, its default first. */
	processes: arr(str()),
});
export type PrinterProfile = Static<typeof PrinterProfile>;

/** A camera picture: JPEG as base64 (`""`: none), when it was taken, and why there is none. */
export const CameraFrame = obj({ data: str(), mimeType: str(), at: num(), problem: str() });
export type CameraFrame = Static<typeof CameraFrame>;

/** A printer found on the network by its broadcast, or owned by this Pi already (`owned`). */
export const FoundPrinter = obj({
	host: str(),
	serial: str(),
	name: str(),
	model: str(),
	studioCode: bool(),
	owned: bool(),
});
export type FoundPrinter = Static<typeof FoundPrinter>;

/** A workshop's one view. */
export const WorkshopView = printingPlugin.view("workshop");

/** Which printer of a project (an entry's id, or its name); none: the first owned one. */
const WhichPrinter = opt(str({ max: 200 }));

/**
 * The workshop: a project's printers and the live status of those this Pi owns. Read sees them; Light (Participant)
 * switches a chamber light; Edit (Editor) adds, changes and removes printers.
 */
export const WorkshopKind = printingPlugin.thing("workshop", {
	version: 1,
	make: { atLeast: editor },
	state: {
		printers: arr(ProjectPrinter),
	},
	methods: {
		/** The printers this Pi owns and those answering on the network (for a few seconds). */
		discover: method(obj({}), arr(FoundPrinter)),
		/** The printer profiles Bambu Studio offers. */
		profiles: method(obj({}), arr(PrinterProfile)),
		/**
		 * Adds a printer: an owned one by its `serial` (one not owned yet with its `host` and, unless Bambu Studio knows
		 * it, its `accessCode`; its profile its model's unless given), or a profile alone (`machine`). Answers its id.
		 */
		addPrinter: method(
			obj({
				name: opt(str({ max: 200 })),
				machine: opt(str({ max: 200 })),
				process: opt(str({ max: 200 })),
				serial: opt(str({ max: 64 })),
				host: opt(str({ max: 200 })),
				accessCode: opt(str({ max: 64 })),
			}),
			str(),
		),
		/** Changes a printer's name or profiles (a new `machine` takes its default print profile unless one is given). */
		updatePrinter: method(
			obj({
				id: str(),
				name: opt(str({ min: 1, max: 200 })),
				machine: opt(str({ max: 200 })),
				process: opt(str({ max: 200 })),
			}),
		),
		/** Removes a printer from the project (an owned one stays owned by this Pi). */
		removePrinter: method(obj({ id: str() })),
		/** Asks an owned printer for its whole status now. */
		refresh: method(obj({ printer: WhichPrinter })),
		/** Turns an owned printer's chamber light on or off. */
		setLight: method(obj({ printer: WhichPrinter, on: bool() })),
		/** An owned printer's newest camera picture (JPEG, base64) newer than `after` (ms), waiting a few seconds for one. */
		snapshot: method(obj({ printer: WhichPrinter, after: opt(num()) }), CameraFrame),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["printers", "refresh", "snapshot", "profiles"],
			atLeast: viewer,
		},
		light: { label: messages.message("tickLight"), gives: ["read", "setLight"], atLeast: participant },
		edit: {
			label: messages.message("tickSetUp"),
			gives: ["light", "discover", "addPrinter", "updatePrinter", "removePrinter"],
			atLeast: editor,
		},
	},
});
export type WorkshopId = IdOf<typeof WorkshopKind>;
export const WorkshopId = str<WorkshopId>();

// ---------------------------------------------------------------- the model

/** The model's OpenSCAD source: a text people and agents edit at once. */
export const ModelSource = printingPlugin.text("source");

/** One option of a choice parameter. */
export const ParamOption = obj({ name: str(), value: unknown() as Schema<JsonValue> });

/** A parameter, as OpenSCAD's customizer declares it in the source's comments. */
export const ParamDef = obj({
	name: str(),
	caption: opt(str()),
	group: opt(str()),
	type: str(),
	initial: unknown() as Schema<JsonValue>,
	min: opt(num()),
	max: opt(num()),
	step: opt(num()),
	options: opt(arr(ParamOption)),
});
export type ParamDef = Static<typeof ParamDef>;

/** Parameter values by name: what differs from the source's initial values. */
export const ParamValues = map(unknown() as Schema<JsonValue>);
export type ParamValues = Static<typeof ParamValues>;

/** One color of a render: its filament (1-based), how many triangles and how much surface. */
export const PaletteEntry = obj({ name: str(), color: str(), filament: int(), triangles: int(), area: num() });
export type PaletteEntry = Static<typeof PaletteEntry>;

/** The newest render: what it was made from, how it went, and what it made. */
export const RenderInfo = obj({
	/** One more for every render that finished (made a preview or failed). */
	revision: int({ min: 0 }),
	status: oneOf("none", "rendering", "ok", "failed"),
	error: str(),
	/** Size in mm (x, y, z). */
	size: arr(num()),
	fits: bool(),
	palette: arr(PaletteEntry),
	triangles: int(),
	warnings: arr(str()),
	echo: arr(str()),
	/** How many chunks `preview` answers. */
	chunks: int({ min: 0 }),
	at: EpochMs,
	took: int({ min: 0 }),
});
export type RenderInfo = Static<typeof RenderInfo>;

/** What a slice used of one filament. */
export const SliceFilament = obj({
	filament: int(),
	color: str(),
	profile: str(),
	/** The printer's slot whose loaded filament matched, `""` none. */
	slot: str(),
	material: str(),
	grams: num(),
	meters: num(),
});
export type SliceFilament = Static<typeof SliceFilament>;

/** The newest slice. */
export const SliceInfo = obj({
	status: oneOf("none", "slicing", "ok", "failed", "stale"),
	error: str(),
	/** The printer it was sliced for (its name then). */
	printer: opt(str()),
	/** The render revision it sliced. */
	revision: int({ min: 0 }),
	time: str(),
	layers: int(),
	grams: num(),
	filaments: arr(SliceFilament),
	warnings: arr(str()),
	at: EpochMs,
});
export type SliceInfo = Static<typeof SliceInfo>;

/** A pin: a note someone put on a point of the model, for the others and the agent. */
export const Pin = obj({
	id: str(),
	/** The point on the model (preview coordinates: mm, centered in x and y, standing on z = 0). */
	at: arr(num(), { min: 3, max: 3 }),
	/** The color of the surface it is on. */
	color: str(),
	text: str({ max: 2000 }),
	by: Caller,
	name: str(),
	when: EpochMs,
	done: bool(),
});
export type Pin = Static<typeof Pin>;

/** Saved parameter values by preset name. */
export const Presets = map(ParamValues);

/** What a model is made from (`make`'s input). */
export const ModelInput = obj({
	/** OpenSCAD source; none: a small starter. */
	source: opt(str({ max: 1_000_000 })),
	/** The project's 3D Printers thing it slices for. */
	workshop: opt(str()),
});

/**
 * The printer a model slices for: a project's 3D Printers thing and one of its printers (an entry's id); `""`: none
 * picked yet (the first).
 */
export const ModelTarget = obj({ workshop: str(), printer: str() });
export type ModelTarget = Static<typeof ModelTarget>;

/** The model's files on This device (for the agents: they may put meshes there that the source `import()`s). */
export const ModelFiles = obj({
	folder: str(),
	scad: str(),
	project: str(),
	sliced: str(),
});

/** A picture of the render as PNG, base64. */
export const Picture = obj({ data: str(), mimeType: str() });

/** A model's one view. */
export const ModelView = printingPlugin.view("model");

/** The longest preview chunk, in characters (the link carries a message of at most 1 MiB). */
export const PREVIEW_CHUNK = 512 * 1024;

/**
 * A 3D model. Read sees it all; Tune (Participant) moves the parameters, saves presets, puts pins and slices; Code
 * (Editor) edits the source and renders; Studio (Editor) opens the project in Bambu Studio on the Pi's computer.
 */
export const ModelKind = printingPlugin.thing("model", {
	version: 1,
	make: { atLeast: editor },
	state: {
		...ModelSource.state,
		params: arr(ParamDef),
		values: ParamValues,
		render: RenderInfo,
		slice: SliceInfo,
		target: ModelTarget,
		pins: arr(Pin),
		presets: Presets,
	},
	methods: {
		...ModelSource.methods,
		/** Chunk `index` of the newest preview (`render.chunks` of them), with the revision it belongs to. */
		preview: method(obj({ index: int({ min: 0 }) }), obj({ revision: int(), data: str() })),
		/** Sets parameter values (`null` resets one to its initial value), then renders. */
		setValues: method(obj({ values: ParamValues, reset: opt(bool()) })),
		/** Saves the current values as preset `name`, or loads it (`load: true`), or deletes it (`remove: true`). */
		preset: method(obj({ name: str({ min: 1, max: 100 }), load: opt(bool()), remove: opt(bool()) })),
		/** Puts a pin on the model; answers its id. */
		pin: method(
			obj({ at: arr(num(), { min: 3, max: 3 }), color: str({ max: 16 }), text: str({ min: 1, max: 2000 }) }),
			str(),
		),
		/** Marks a pin done (or not), or removes it. */
		pinDone: method(obj({ id: str(), done: bool(), remove: opt(bool()) })),
		/**
		 * Slices the newest render for a printer (an entry's id or name) of a project's 3D Printers thing, with its
		 * profiles and, an owned one's, its loaded filaments; left out: the model's target (the last one sliced for).
		 */
		sliceNow: method(obj({ workshop: opt(str()), printer: opt(str({ max: 200 })) }), SliceInfo),
		/** Picks the printer the model slices for (everyone sees it): its plate in the view, whether the model fits. */
		setTarget: method(ModelTarget),
		/** Renders the source with the current values now; answers the render. */
		renderNow: method(obj({}), RenderInfo),
		/** Replaces exact text in the source (an agent's edit), then renders. */
		replace: method(obj({ edits: arr(TextReplacement, { min: 1 }) }), RenderInfo),
		/** Writes the source whole, then renders. */
		writeSource: method(obj({ source: str({ max: 1_000_000 }) }), RenderInfo),
		/** Reads the source whole. */
		readSource: method(obj({}), str()),
		/** Imports a mesh file (STL or 3MF) on This device into the model's folder and makes the source show it. */
		importFile: method(obj({ path: str({ min: 1, max: 4096 }) }), RenderInfo),
		/** A picture of the render from one side. */
		picture: method(obj({ view: opt(oneOf("iso", "front", "back", "left", "right", "top", "bottom")) }), Picture),
		/**
		 * Chunk `index` of a file to download, base64: `project` (the Bambu Studio project with the target printer's
		 * settings) or `sliced` (the sliced `.gcode.3mf`, when the slice is current). Answers the file's name and its
		 * chunk count too.
		 */
		download: method(
			obj({ file: oneOf("project", "sliced"), index: int({ min: 0 }) }),
			obj({ name: str(), chunks: int(), data: str() }),
		),
		/** The model's files on This device. */
		files: method(obj({}), ModelFiles),
		/** Opens the project (sliced when it is current, else the render's) in Bambu Studio on the Pi's computer. */
		openInStudio: method(obj({}), nul()),
	},
	events: { ...ModelSource.events },
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: [
				...ModelSource.reads,
				"params",
				"values",
				"render",
				"slice",
				"target",
				"pins",
				"presets",
				"preview",
				"readSource",
			],
			atLeast: viewer,
		},
		tune: {
			label: messages.message("tickTune"),
			gives: ["read", "setValues", "preset", "pin", "pinDone", "sliceNow", "setTarget", "download"],
			atLeast: participant,
		},
		code: {
			label: messages.message("tickCode"),
			gives: ["tune", ...ModelSource.writes, "renderNow", "replace", "writeSource", "openInStudio"],
			atLeast: editor,
		},
		agent: {
			label: messages.message("tickAgent"),
			for: "agents",
			gives: ["code", "importFile", "picture", "files"],
			atLeast: editor,
		},
	},
	input: ModelInput,
});
export type ModelId = IdOf<typeof ModelKind>;
export const ModelId = str<ModelId>();

/** The installed names of the tools whose calls get cards. */
export const MODEL_MAKE_TOOL = agentTool(ModelKind.name, "make");
export const MODEL_LOOK_TOOL = agentTool(ModelKind.name, "look");
export const MODEL_SLICE_TOOL = agentTool(ModelKind.name, "slice");

/** A pin as it reaches the session's agent: the model, its name then, and the pin. A changed shape is a new kind. */
export type PinSentData = {
	readonly model: ModelId;
	readonly name: string;
	readonly id: string;
	readonly text: string;
	readonly at: number[];
	readonly color: string;
};

/** A pin in a session's transcript: a person's note on a point of a model, for the agent. */
export const PinSent = printingPlugin.entry<PinSentData>("pin");

/** The starter source of a new model. */
export const STARTER_SOURCE = `// A new model. Parameters below show up as sliders; color() picks the filament.
/* [Size] */
// Width in mm
width = 40; // [10:1:150]
// Depth in mm
depth = 30; // [10:1:150]
// Height in mm
height = 12; // [2:0.5:80]
// Corner radius
radius = 4; // [0:0.5:20]

/* [Colors] */
body_color = "#3A86FF"; // color

/* [Hidden] */
$fn = 64;

color(body_color)
  linear_extrude(height)
    offset(r = radius) offset(delta = -radius)
      square([width, depth], center = true);
`;
