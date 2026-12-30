// A Bambu Lab A1, simplified to what its owner recognises: a bed on a flat base, the tall frame behind it, the beam with
// the toolhead before that, its screen at the right front corner, the cable's arch over it all, and beside it the AMS
// lite, or without one the spool holder on the frame.
//
// Published by Bambu Lab: the outside, 465 × 410 × 430 mm (store page of the A1, without what stands over its frame), and
// the build volume, 256 mm each way. Everything else follows the proportions of pictures. Drawn without Bambu Lab's logo.

import { amsLite, LITE } from "./ams.ts";
import { BLACK, block, DARK, type Drawing, GREY, hung, menu, on, PALE, type Piece, plate } from "./kit.ts";
import { beam, cable, inlet, motor, toolhead } from "./open.ts";
import { type Color, type Flat, prism, rect, rounded, type Solid, type Vec } from "./solids.ts";

const [WIDTH, DEPTH, HEIGHT] = [465, 410, 430];
/** The frame's front, and its uprights from left to right. */
const FRAME = 205;
const [LEFT, RIGHT] = [34, 410];
/** The plate's top. */
const PLATE = 100;
/** The toolhead: its middle, its front and its front cover's lower edge. */
const HEAD: Vec = [217, 118, 280];
const MOTOR: Vec = [421, 132, 270];
/** Where the AMS lite stands, and the spool on its holder hangs. */
const LITE_AT = [WIDTH + 30, 40] as const;
const SPOOL: Vec = [338, 282, 533];

const FOOT: readonly Solid<Piece>[] = [
	block("body", BLACK, [74, 14, 0], [360, FRAME - 10, 9]),
	prism("body", PALE, "z", rounded(62, 0, 310, FRAME, 14), 9, 60, [
		on("front", 0, rect(318, 24, 14, 3), DARK),
		on("top", 60, rect(118, 40, 8, 150), GREY),
		on("top", 60, rect(308, 40, 8, 150), GREY),
	]),
	prism("body", PALE, "z", rounded(LEFT + 6, FRAME + 45, RIGHT - LEFT - 12, DEPTH - FRAME - 45, 14), 0, 58),
	block("body", BLACK, [130, 50, 62], [304, 226, 89]),
];

/** A corner of the frame, seen from the front: round outside. */
const cap = (x: number): Flat[] => {
	const [outer, inner, way] = x === LEFT ? [x, x + 48, 1] : [x + 48, x, -1];
	const low = HEIGHT - 21;
	return [
		[inner, low],
		[inner, HEIGHT],
		[outer + way * 14, HEIGHT],
		[outer + way * 4, HEIGHT - 4],
		[outer, HEIGHT - 14],
		[outer, low],
	];
};

const upright = (x: number): Solid<Piece>[] => [
	block("body", GREY, [x, FRAME, 0], [x + 48, FRAME + 45, 62]),
	block(
		"body",
		PALE,
		[x, FRAME, 62],
		[x + 48, FRAME + 45, HEIGHT - 21],
		[on("right", x + 48, rect(FRAME + 14, 62, 18, HEIGHT - 83), x === LEFT ? BLACK : PALE)],
	),
	prism("body", GREY, "y", cap(x), FRAME, FRAME + 45),
];

/** The screen on its arm over the base's right front corner: black glass in a light frame, leaning back. */
function screen(percent: number | null): Solid<Piece>[] {
	const [x, y, z] = [356, -14, 82];
	/** Up along it, and out of it: 88 of the menu's lengths are 57 mm on a slope of 5 to 4. */
	const [back, up, scale] = [0.625, 0.78, 0.65];
	const slab = (color: Color, edge: number, front: number, behind: number) => {
		const at = (far: number, deep: number): Flat => [y + far * back + deep * up, z + far * up - deep * back];
		return prism<Piece>(
			"screen",
			color,
			"x",
			[at(-edge, front), at(57 + edge, front), at(57 + edge, behind), at(-edge, behind)],
			x - edge,
			x + 142 * scale + edge,
			front < 0 ? menu(percent, ([a, b]) => [x + a * scale, ...at(b * scale, front)], [0, -up, back]) : [],
		);
	};
	return [
		block("screen", PALE, [373, 24, 24], [412, 50, 56]),
		block("screen", PALE, [388, 24, 56], [410, 40, 88]),
		slab(PALE, 4, 0, 11),
		slab(BLACK, 0, -1, 0),
	];
}

export const A1: Drawing = {
	model: "A1",
	parts: (look) => ["screen", "toolhead", "plate", "camera", look.ams === null ? "external" : "ams"],
	light: "camera",
	scene: (look) => [
		...FOOT,
		...plate(look.percent, [HEAD[0] - 128, 10, PLATE], [256, 256], { at: [167, 88], size: 100, tall: 150 }),
		...upright(LEFT),
		...upright(RIGHT - 48),
		block("body", PALE, [LEFT + 48, FRAME + 8, HEIGHT - 20], [RIGHT - 48, FRAME + 38, HEIGHT - 2]),
		...beam(0, MOTOR[0], 176, 295),
		...toolhead(...HEAD),
		...motor(MOTOR, [WIDTH, FRAME, 330], "A1", look),
		cable([239, 162, 376], [240, 162, 560], [446, 165, 600], [448, 165, 330]),
		cable([452, 196, 270], [486, 200, 150], [496, 250, 20], [410, 262, 28]),
		...(look.ams === null
			? [
					// The holder: a clamp on the frame, its arm leaning back, and the rod to the right.
					block("external", PALE, [298, FRAME + 2, HEIGHT], [330, FRAME + 48, HEIGHT + 16]),
					prism(
						"external",
						PALE,
						"x",
						[
							[FRAME + 10, HEIGHT + 16],
							[FRAME + 44, HEIGHT + 16],
							[SPOOL[1] + 18, SPOOL[2] + 14],
							[SPOOL[1] - 14, SPOOL[2] + 14],
						],
						304,
						326,
					),
					...hung(look.external, 326, SPOOL),
				]
			: amsLite(look.ams, LITE_AT, inlet(...HEAD))),
		...screen(look.percent),
	],
	anchors: ({ ams, external }) => ({
		screen: [366, -14, 80],
		toolhead: [HEAD[0] - 11, HEAD[1] - 2, HEAD[2] - 14],
		plate: [170, 26, PLATE],
		camera: [MOTOR[0] - 6, MOTOR[1] - 4, MOTOR[2] - 13],
		...(ams === null
			? {
					external:
						external.kind === "empty"
							? [SPOOL[0] + 76, SPOOL[1], SPOOL[2]]
							: [SPOOL[0] + 68, SPOOL[1], SPOOL[2] - 70],
				}
			: { ams: [LITE_AT[0] + LITE[0] / 2 + 96, LITE_AT[1] + 112, 112] }),
	}),
	center: ({ ams }) => (ams === null ? [232, 205, 290] : [350, 205, 260]),
	turn: [-0.05, 0.72],
	composed: ({ ams }) => ({
		holds: {
			screen: [0, 0, -1],
			toolhead: ams === null ? [1, 0.5] : [0, 1, 1],
			plate: ams === null ? [1, 0.5] : [0, 0, 1],
			// From above beside the AMS lite, else from below: the spool is over it.
			camera: ams === null ? [0, 0, -1] : [0, 1, -1],
			ams: [0, 0, -1],
			external: [0, 1, -1],
		},
		widths: ams === null ? ALONE : WITH_AMS,
	}),
};

const ALONE = [
	{
		width: 320,
		height: 424,
		printer: [166, 215, 0.318],
		screen: [101, 358, 121],
		toolhead: [94, 96, 98],
		plate: [92, 300, 96],
		camera: [232, 346, 262],
		external: [204, 66, 250],
	},
	{
		width: 414,
		height: 450,
		printer: [226, 226, 0.42],
		screen: [196, 384, 216],
		toolhead: [100, 150, 106],
		plate: [100, 330, 106],
		camera: [326, 300, 344],
		external: [298, 66, 330],
	},
	{
		width: 640,
		height: 546,
		printer: [316, 262, 0.56],
		screen: [340, 478, 360],
		toolhead: [150, 171, 158],
		plate: [140, 408, 150],
		camera: [484, 370, 504],
		external: [470, 80, 496],
	},
] as const;

const WITH_AMS = [
	{
		width: 320,
		height: 420,
		printer: [165, 196, 0.27],
		screen: [84, 354, 104],
		toolhead: [0, 50, 36],
		plate: [0, 278, 28],
		camera: [150, 66, 160],
		ams: [222, 354, 234],
	},
	{
		width: 414,
		height: 424,
		printer: [212, 205, 0.36],
		screen: [130, 358, 150],
		toolhead: [0, 106, 36],
		plate: [0, 296, 28],
		camera: [236, 66, 246],
		ams: [312, 358, 340],
	},
	{
		width: 640,
		height: 520,
		printer: [330, 262, 0.52],
		screen: [230, 440, 250],
		toolhead: [36, 130, 72],
		plate: [36, 392, 64],
		camera: [360, 66, 372],
		ams: [500, 440, 520],
	},
] as const;
