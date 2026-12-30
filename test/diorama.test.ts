// The drawn printers without a page or a printer: which models get one, what of a status it shows, and its geometry.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrinterStatus, Tray } from "../src/contract.ts";
import { DRAWINGS, drawingOf } from "../src/diorama/drawings.ts";
import { colorOf, type Drawing, type Look, type Part, type Piece } from "../src/diorama/kit.ts";
import { layout, lead, NARROWEST } from "../src/diorama/layout.ts";
import { P2S } from "../src/diorama/p2s.ts";
import { besideLabels, type Place, readingsOf } from "../src/diorama/readings.ts";
import { closeUp, type Flat, ordered, paint, prism, rect, type Solid, tube, view } from "../src/diorama/solids.ts";

const tray = (slot: string, color: string, material = "PLA"): Tray => ({
	slot,
	color,
	material,
	name: "",
	profile: "",
	remain: -1,
});
const PRINTING: PrinterStatus = {
	link: "online",
	problem: "",
	state: "RUNNING",
	job: "Sample",
	percent: 40,
	layer: 80,
	layers: 200,
	remaining: 60,
	nozzle: 219.4,
	nozzleTarget: 220,
	bed: 55,
	bedTarget: 55,
	chamber: 31,
	trays: [tray("A1", "#FF0000"), tray("A2", "", ""), tray("A3", "#00FF00"), tray("Ext", "#0000FF", "PETG")],
	light: true,
	camera: true,
	alerts: [],
	nozzleDiameter: "0.4",
	updatedAt: 0 as PrinterStatus["updatedAt"],
};
const loaded = (color: string) => ({ kind: "loaded", color }) as const;
const [EMPTY, UNKNOWN] = [{ kind: "empty" }, { kind: "unknown" }] as const;
const LOOK: Look = {
	percent: 40,
	light: true,
	camera: true,
	ams: [loaded("#FF0000"), EMPTY, loaded("#00FF00"), loaded("#FFFFFF")],
	external: loaded("#0000FF"),
};

const named = (model: string): Drawing => DRAWINGS.find((drawing) => drawing.model === model)!;
const { scene } = P2S;

test("a printer is drawn as its model, or as its profile's where no model is known", () => {
	const drawn = (model: string, machine = "") => drawingOf({ model, machine })?.model;
	for (const model of ["P2S", "H3C", "A1", "A1 mini"]) {
		assert.equal(drawn(model), model);
		assert.equal(drawn("", `Bambu Lab ${model} 0.4 nozzle`), model);
		assert.equal(drawn("", `Bambu Lab ${model} 0.8 nozzle`), model);
		assert.equal(drawn("P1S", `Bambu Lab ${model} 0.4 nozzle`), undefined, "the model counts");
		assert.equal(drawn(model, "Bambu Lab P1S 0.4 nozzle"), model, "the model counts");
	}
	for (const other of [
		"P1S",
		"X1C",
		"H2C",
		"H2D",
		"H2D Pro",
		"P2S Next",
		"A2L",
		"H3C Pro",
		"A1 maxi",
		"A1mini",
		"a1",
	]) {
		assert.equal(drawn(other), undefined, other);
		assert.equal(drawn("", `Bambu Lab ${other} 0.4 nozzle`), undefined, other);
	}
	assert.equal(drawn(""), undefined);
	assert.equal(drawn("", "My Bambu Lab A1 0.4 nozzle"), undefined);
});

/** What each model looks like with everything, without an AMS, and with nothing known. */
const NINE = Array.from({ length: 9 }, (_, at): Place => (at === 2 ? EMPTY : loaded("#FF0000")));
const looks = ({ model }: Drawing): readonly Look[] => {
	const none = { ...LOOK, ams: null };
	const unknown = { percent: null, light: null, camera: null, ams: null, external: UNKNOWN };
	const nine =
		model === "H3C"
			? [
					{ ...LOOK, ams: NINE },
					{ ...LOOK, ams: NINE, external: EMPTY },
				]
			: [];
	return [LOOK, none, { ...none, external: EMPTY }, unknown, ...nine];
};
/** Runs `each` for every model, look and width. */
const everywhere = (each: (drawing: Drawing, look: Look, width: number, where: string) => void) => {
	for (const drawing of DRAWINGS)
		for (const [at, look] of looks(drawing).entries())
			for (const width of WIDTHS) each(drawing, look, width, `${drawing.model}, look ${at}, ${width} wide`);
};

test("each model has labels only for what it has and what its status says", () => {
	const parts = (model: string, look: Partial<Look>) => [...named(model).parts({ ...LOOK, ...look })].sort().join(" ");
	assert.equal(parts("P2S", {}), "ams camera chamber external plate screen toolhead");
	assert.equal(parts("P2S", { ams: null, external: UNKNOWN }), "camera chamber external plate screen toolhead");
	// Its status leaves out external spools: silence isn't an empty one.
	assert.equal(parts("H3C", { external: EMPTY }), "ams camera chamber plate screen toolhead");
	assert.equal(parts("H3C", { external: UNKNOWN, ams: null }), "camera chamber plate screen toolhead");
	assert.equal(parts("H3C", {}), "ams camera chamber external plate screen toolhead");
	// Open: no chamber, the light is the camera's. The spool hangs on it only without an AMS lite.
	for (const model of ["A1", "A1 mini"]) {
		assert.equal(parts(model, {}), "ams camera plate screen toolhead");
		assert.equal(parts(model, { ams: null }), "camera external plate screen toolhead");
	}
	assert.deepEqual(
		DRAWINGS.map(({ model, light, manyNozzles }) => [model, light, manyNozzles ?? false]),
		[
			["P2S", "chamber", false],
			["H3C", "chamber", true],
			["A1", "camera", false],
			["A1 mini", "camera", false],
		],
	);
});

test("a printing printer's status is shown as it is, its trays by place", () => {
	assert.deepEqual(readingsOf(PRINTING), {
		state: "RUNNING",
		percent: 40,
		layers: [80, 200],
		nozzle: { now: 219.4, target: 220 },
		bed: { now: 55, target: 55 },
		chamber: 31,
		light: true,
		camera: true,
		ams: [[loaded("#FF0000"), EMPTY, loaded("#00FF00"), EMPTY]],
		external: loaded("#0000FF"),
		filament: "PETG",
	});
});

test("without trays there is no AMS; a single tray is an AMS with one place; each letter is one AMS", () => {
	const ams = (...trays: Tray[]) => readingsOf({ ...PRINTING, trays }).ams.map((places) => places.length);
	assert.deepEqual(ams(), []);
	assert.deepEqual(ams(tray("Ext", "#0000FF")), []);
	assert.deepEqual(ams(tray("A1", "#FF0000")), [1]);
	assert.deepEqual(ams(tray("A1", ""), tray("A2", ""), tray("B1", "")), [4, 1]);
});

test("nothing is known of a printer that is offline, connecting, or has not reported yet, whatever it last said", () => {
	const nothing = {
		state: null,
		percent: null,
		layers: null,
		nozzle: null,
		bed: null,
		chamber: null,
		light: null,
		camera: null,
		ams: [[UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN]],
		external: UNKNOWN,
		filament: "",
	};
	assert.deepEqual(readingsOf({ ...PRINTING, link: "offline" }), nothing);
	assert.deepEqual(readingsOf({ ...PRINTING, link: "connecting" }), nothing);
	assert.deepEqual(readingsOf({ ...PRINTING, state: "" }), nothing);
});

test("a temperature or a layer count of 0 is one not reported", () => {
	const { nozzle, bed, chamber, layers } = readingsOf({ ...PRINTING, nozzle: 0, bed: 0, chamber: 0, layers: 0 });
	assert.deepEqual([nozzle, bed, chamber, layers], [null, null, null, null]);
});

test("the percent shows only while there is a job, within 0 and 100", () => {
	const percent = (state: string, value: number) => readingsOf({ ...PRINTING, state, percent: value }).percent;
	assert.equal(percent("PAUSE", 40), 40);
	assert.equal(percent("FINISH", 100), 100);
	assert.equal(percent("RUNNING", 140), 100);
	assert.equal(percent("IDLE", 100), null);
	assert.equal(percent("PREPARE", 100), null);
	assert.equal(percent("FAILED", 40), null);
});

test("the card says what the labels leave out: the job's name, the time left, how far it is while it prepares", () => {
	const beside = (change: Partial<PrinterStatus>) => besideLabels({ ...PRINTING, ...change });
	const [named, nothing] = ["Sample", ""].map((job) => ({ job, percent: null, layers: null, remaining: 0 }));
	assert.deepEqual(beside({}), { ...named, remaining: 60 });
	assert.deepEqual(beside({ state: "PAUSE" }), { ...named, remaining: 60 });
	const preparing = { ...named, percent: 40, remaining: 60 };
	assert.deepEqual(beside({ state: "PREPARE" }), { ...preparing, layers: [80, 200] });
	assert.deepEqual(beside({ state: "PREPARE", layers: 0 }), preparing);
	for (const state of ["FINISH", "FAILED", "IDLE"]) assert.deepEqual(beside({ state }), named, state);
	assert.deepEqual(beside({ state: "IDLE", job: "" }), nothing);
	for (const gone of [{ link: "offline" }, { link: "connecting" }, { state: "" }] as const)
		assert.deepEqual(beside(gone), nothing);
});

const top = (solids: readonly Solid[], part: Piece): number =>
	Math.max(...solids.filter((solid) => solid.part === part && solid.glass === undefined).map(({ high }) => high[2]));

test("the block on the plate grows with the percent, and there is none without a job", () => {
	for (const drawing of DRAWINGS) {
		const at = (percent: number | null) => top(drawing.scene({ ...LOOK, percent }), "plate");
		assert.equal(at(0), at(null));
		assert.ok(at(50) - at(0) > 20);
		assert.ok(Math.abs(at(100) - at(50) - (at(50) - at(0))) < 1e-9);
	}
});

test("the light and the camera are seen: on, off and unknown", () => {
	for (const drawing of DRAWINGS) {
		const drawn = (look: Partial<Look>) => JSON.stringify(drawing.scene({ ...LOOK, ...look }));
		assert.notEqual(drawn({ light: true }), drawn({ light: false }), drawing.model);
		assert.equal(drawn({ light: null }), drawn({ light: false }), drawing.model);
		assert.notEqual(drawn({ camera: true }), drawn({ camera: false }), drawing.model);
	}
});

test("the A1 mini is drawn the smallest, and the H3C the largest, though it is scaled down", () => {
	const height = (model: string, width: number, ams: Look["ams"]) => {
		const drawing = named(model);
		const look = { ...LOOK, ams, external: EMPTY };
		return closeUp(drawing.scene(look), [layout(drawing, look, width).seen(0.3)]).height;
	};
	for (const width of [NARROWEST, 414, 640]) {
		assert.ok(height("A1 mini", width, null) < 0.85 * height("A1", width, null));
		assert.ok(height("A1", width, null) < height("P2S", width, null));
		assert.ok(height("P2S", width, LOOK.ams) < height("H3C", width, NINE));
	}
});

test("spools have their trays' colors; an empty place has none, a printer without AMS no AMS", () => {
	const ams = (look: Partial<Look>) => scene({ ...LOOK, ...look }).filter(({ part }) => part === "ams");
	const wound = (color: string) =>
		ams({}).filter((solid) => String(solid.color) === String(colorOf(color)) && solid.glass === undefined).length;
	assert.equal(wound("#FF0000"), 1);
	assert.equal(wound("#00FF00"), 1);
	assert.equal(ams({}).length - ams({ ams: [EMPTY, EMPTY, EMPTY, EMPTY] }).length, 9, "three spools of three solids");
	assert.equal(ams({ ams: null }).length, 0);
	// Every place of the other models' AMS too, all nine of the H3C's.
	for (const [model, count] of [
		["H3C", 9],
		["H3C", 4],
		["A1", 4],
		["A1 mini", 4],
	] as const) {
		const colors = Array.from({ length: count }, (_, at) => `#${(at + 1).toString().repeat(6)}`);
		const drawn = named(model).scene({ ...LOOK, ams: colors.map(loaded), external: EMPTY });
		for (const color of colors) {
			const wound = drawn.filter((solid) => solid.part === "ams" && String(solid.color) === String(colorOf(color)));
			assert.equal(wound.length, 1, `${model}: ${color}`);
		}
	}
});

test("a color keeps its hue, and black stays visible", () => {
	const near = (color: readonly number[], expected: readonly number[]) =>
		color.forEach((value, at) => {
			assert.ok(Math.abs(value - expected[at]!) <= (at === 2 ? 1 : 0.005), `${color} is ${expected}`);
		});
	near(colorOf("#FF0000"), [0.628, 0.258, 29]);
	near(colorOf("#0000FF"), [0.452, 0.313, 264]);
	near(colorOf("#FFFFFF").slice(0, 2), [1, 0]);
	assert.ok(colorOf("#000000")[0] > 0.2);
});

test("paints what is behind first, and every solid once", () => {
	const seen = (yaw: number) => view(yaw, [0, 0, 0], 1, [0, 0]);
	const color = [0.5, 0, 0] as const;
	const near = prism("near", color, "z", rect(0, 0, 10, 10), 0, 10);
	const far = prism("far", color, "z", rect(0, 12, 10, 10), 0, 10);
	const over = prism("over", color, "z", rect(0, 0, 10, 22), 12, 14);
	const order = (yaw: number) => ordered([over, near, far], seen(yaw)).map(({ part }) => part);
	assert.deepEqual(order(0), ["far", "near", "over"]);
	assert.deepEqual(order(Math.PI), ["near", "far", "over"]);
	for (const drawing of DRAWINGS)
		for (const look of looks(drawing)) {
			const solids = drawing.scene(look);
			assert.equal(new Set(ordered(solids, seen(0.3))).size, solids.length);
		}
});

test("a cable is a band as thick as it is, from wherever it is seen", () => {
	const cable = tube(
		"cable",
		[0.5, 0, 0],
		[
			[0, 0, 0],
			[0, 0, 50],
			[0, 0, 100],
		],
		6,
	);
	for (const [yaw, zoom] of [
		[0, 1],
		[0.5, 0.4],
	] as const) {
		const [painted] = paint([cable], view(yaw, [0, 0, 0], zoom, [0, 0]));
		const shape = painted!.shapes[0]!;
		assert.ok(shape.kind === "path" && !shape.d.includes("NaN"));
		const across = [...shape.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x]) => Number(x));
		assert.ok(Math.abs(Math.max(...across) - Math.min(...across) - 6 * zoom) < 0.02, `${across}`);
	}
	const { height } = closeUp([cable], [view(0, [0, 0, 0], 1, [0, 0])]);
	assert.ok(Math.abs(height - 100 * Math.sqrt(2 / 3)) < 1e-9);
});

test("the frame close around the drawing holds it from every side it is seen", () => {
	for (const drawing of DRAWINGS) {
		const solids = drawing.scene(LOOK);
		const views = drawing.turn.map((yaw) => view(yaw, [0, 0, 0], 1, [0, 0]));
		const whole = closeUp(solids, views);
		for (const each of views) {
			const one = closeUp(solids, [each]);
			assert.ok(one.x >= whole.x && one.x + one.width <= whole.x + whole.width + 1e-9);
			assert.ok(one.y >= whole.y && one.y + one.height <= whole.y + whole.height + 1e-9);
		}
	}
});

/** How wide each label is at least: with its title alone, or its shortest value. */
const LEAST = { screen: 110, camera: 62, chamber: 72, plate: 44, ams: 80, external: 104, toolhead: 62 };
type Box = readonly [left: number, top: number, right: number, bottom: number];
/** How large each label gets, in 1/16 rem, measured on the page: its longest words, and a filament's name on two lines.
 * An open printer's camera has a second line for its light, an H3C with more AMS units a longer count. */
const LABELS: Readonly<Record<Part, Flat>> = {
	screen: [130, 66],
	camera: [88, 66],
	chamber: [78, 66],
	plate: [92, 50],
	ams: [94, 66],
	external: [116, 66],
	toolhead: [94, 50],
};
const WIDTHS = [NARROWEST, 328, 344, 360, 380, 400, 414, 448, 486, 518, 538, 570, 600, 640, 800];

function boxes(drawing: Drawing, look: Look, width: number): readonly (readonly [Part, Box])[] {
	const { places } = layout(drawing, look, width);
	return drawing.parts(look).map((part): readonly [Part, Box] => {
		const [[across, down], [x, y]] = places[part]!;
		const [most, tall] = LABELS[part];
		const wide = part === "ams" && drawing.model === "H3C" ? 110 : most;
		const high = part === "camera" && drawing.light === "chamber" ? 50 : tall;
		const [left, top] = [x - across * wide, y - down * high];
		return [part, [left, top, left + wide, top + high]];
	});
}

test("no label covers another, or leaves the picture, however wide it is", () => {
	everywhere((drawing, look, width, at) => {
		const { width: across, height } = layout(drawing, look, width);
		const all = boxes(drawing, look, width);
		for (const [index, [name, [left, top, right, bottom]]] of all.entries()) {
			const where = `${name}: ${at}`;
			assert.ok(left >= -0.5 && top >= -0.5 && right <= across + 0.5 && bottom <= height + 0.5, where);
			for (const [other, box] of all.slice(index + 1))
				assert.ok(left >= box[2] || box[0] >= right || top >= box[3] || box[1] >= bottom, `${where} on ${other}`);
		}
	});
});

test("no label covers the part it speaks of, however the printer is turned", () => {
	const inside = (outline: readonly Flat[], [x, y]: Flat): boolean =>
		outline.reduce((is, [toX, toY], at) => {
			const [fromX, fromY] = outline.at(at - 1)!;
			return fromY > y !== toY > y && x < fromX + ((toX - fromX) * (y - fromY)) / (toY - fromY) ? !is : is;
		}, false);
	everywhere((drawing, look, width, at) => {
		const labels = new Map<Piece, Box>(boxes(drawing, look, width));
		const solids = drawing.scene(look);
		const [from, to] = drawing.turn;
		for (const yaw of [from, 0.05, 0.3, 0.5, to]) {
			const { project } = layout(drawing, look, width).seen(yaw);
			for (const { part, faces } of solids) {
				const box = labels.get(part);
				if (box === undefined) continue;
				const [left, top, right, bottom] = box;
				for (const face of faces) {
					const outline = face.points.map(project);
					if (Math.max(...outline.map(([x]) => x)) < left || Math.min(...outline.map(([x]) => x)) > right)
						continue;
					for (let x = left + 2; x < right; x += 6)
						for (let y = top + 2; y < bottom; y += 6)
							assert.ok(!inside(outline, [x, y]), `${part}, turned ${yaw}: ${at}`);
				}
			}
		}
	});
});

test("each line runs from the ring on its part to where its label is held", () => {
	everywhere((drawing, look, width, at) => {
		const { places, seen } = layout(drawing, look, width);
		for (const yaw of drawing.turn)
			for (const part of drawing.parts(look)) {
				const [hold, spot] = places[part]!;
				const line = lead(seen(yaw).project(drawing.anchors(look)[part]!), hold, spot);
				const where = `${part}, turned ${yaw}: ${at}: ${line}`;
				assert.ok(!line.includes("NaN"), where);
				const [x, y] = spot;
				if (hold[1] === 0.5) {
					const out = /([\d.]+)H([\d.]+)$/.exec(line);
					assert.ok(out !== null && Math.abs(Number(out[1]) - y) <= 8 && Number(out[2]) === x, where);
				} else {
					assert.ok(line.endsWith(`V${y}`), where);
					// It meets the label's edge, clear of its round corners.
					const end = Number(/([\d.]+) [\d.-]+V[\d.]+$/.exec(line)?.[1]);
					const left = x - hold[0] * LEAST[part];
					assert.ok(end >= left + 6 && end <= left + LEAST[part] - 6, where);
				}
			}
	});
});
