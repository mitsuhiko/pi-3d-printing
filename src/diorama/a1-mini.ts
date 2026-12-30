// A Bambu Lab A1 mini, simplified to what its owner recognises: one column at the right with a beam reaching out to the
// left, a small bed on its foot below, the screen on the slope before the column, the cable's arch, and beside it the
// AMS lite, or without one the spool on the column's right.
//
// Published by Bambu Lab: the outside, 347 × 315 × 365 mm (store page of the A1 mini, without the cable), and the build
// volume, 180 mm each way. Everything else follows the proportions of pictures. Drawn without Bambu Lab's logo.

import { amsLite, LITE } from "./ams.ts";
import { BLACK, block, DARK, type Drawing, GREY, hung, menu, on, PALE, type Piece, plate, STEEL } from "./kit.ts";
import { beam, cable, inlet, motor, toolhead } from "./open.ts";
import { prism, rect, round, rounded, type Solid, type Vec } from "./solids.ts";

const [WIDTH, DEPTH, HEIGHT] = [347, 315, 365];
/** The column's left and front, and the base under it. */
const [COLUMN, FRONT] = [237, 196];
const BASE = 66;
/** The plate's top. */
const PLATE = 94;
/** The toolhead: its middle, its front and its front cover's lower edge. */
const HEAD: Vec = [141, 112, 258];
const MOTOR: Vec = [280, 126, 250];
/** Where the AMS lite stands, and the spool on its holder hangs. */
const LITE_AT = [WIDTH + 34, 10] as const;
const SPOOL: Vec = [304, 232, 150];

/** The base's slope that has the screen on it, from its lower edge at the front to its upper one. */
const [LOW, HIGH] = [
	[3, 6],
	[48, BASE],
] as const;

const BODY: readonly Solid<Piece>[] = [
	// The foot with the bed's rail, and the base beside it.
	prism("body", PALE, "z", rounded(97, 20, 78, 272, 12), 0, 56),
	block("body", STEEL, [118, 34, 56], [154, 280, 66]),
	block("body", PALE, [175, 112, 0], [221, 276, 46]),
	prism(
		"body",
		PALE,
		"x",
		[
			[0, 0],
			[DEPTH - 12, 0],
			[DEPTH - 12, BASE],
			[HIGH[0], BASE],
			[LOW[0], LOW[1]],
		],
		221,
		295,
		[
			on("right", 295, rounded(96, 16, 44, 34, 3), GREY),
			...[0, 1, 2].map((port) => on("right", 295, rounded(160 + port * 20, 24, 13, 18, 2), BLACK)),
		],
	),
	block("body", BLACK, [96, 50, 68], [182, 170, 83]),
	// The column with its rail, and its cap.
	block(
		"body",
		PALE,
		[COLUMN, FRONT, BASE],
		[COLUMN + 49, FRONT + 52, HEIGHT - 16],
		[
			on("front", FRONT, rect(COLUMN + 14, BASE, 20, HEIGHT - 16 - BASE), STEEL),
			...[0, 1, 2, 3, 4, 5].map((screw) => on("front", FRONT, round(COLUMN + 24, 90 + screw * 38, 3, 8), DARK)),
		],
	),
	block("body", GREY, [COLUMN, FRONT, HEIGHT - 16], [COLUMN + 49, FRONT + 52, HEIGHT]),
];

/** The screen on the base's slope. */
function screen(percent: number | null): Solid<Piece> {
	const length = Math.hypot(HIGH[0] - LOW[0], HIGH[1] - LOW[1]);
	const [back, up] = [(HIGH[0] - LOW[0]) / length, (HIGH[1] - LOW[1]) / length];
	const scale = 0.465;
	/** A point of the slope, `far` up along it, raised a little over it. */
	const slope = (far: number, over: number): readonly [number, number] => [
		LOW[0] + (5 + far) * back - over * up,
		LOW[1] + (5 + far) * up + over * back,
	];
	const tall = length - 10;
	/** The menu in its middle. */
	const under = (tall - 88 * scale) / 2;
	return prism(
		"screen",
		BLACK,
		"x",
		[slope(0, 3), slope(tall, 3), slope(tall, 0.5), slope(0, 0.5)],
		225,
		291,
		menu(percent, ([a, b]) => [225 + a * scale, ...slope(under + b * scale, 3)], [0, -up, back]),
	);
}

export const A1_MINI: Drawing = {
	model: "A1 mini",
	parts: (look) => ["screen", "toolhead", "plate", "camera", look.ams === null ? "external" : "ams"],
	light: "camera",
	scene: (look) => [
		...BODY,
		...plate(look.percent, [HEAD[0] - 90, 18, PLATE], [180, 180], { at: [HEAD[0] - 40, 70], size: 80, tall: 136 }),
		...beam(0, MOTOR[0], 170, 274),
		...toolhead(...HEAD),
		...motor(MOTOR, [334, FRONT, 308], "A1 mini", look),
		block("body", DARK, [334, 150, 278], [WIDTH, 172, 300]),
		cable([163, 156, 354], [164, 156, 520], [322, 160, 545], [324, 160, 308]),
		...(look.ams === null
			? [block("external", PALE, [286, 218, 128], [292, 246, 172]), ...hung(look.external, 292, SPOOL)]
			: [
					cable([322, 184, 250], [350, 190, 160], [378, 230, 14], [295, 250, 24]),
					...amsLite(look.ams, LITE_AT, inlet(...HEAD)),
				]),
		screen(look.percent),
	],
	anchors: ({ ams, external }) => ({
		screen: [230, 2, 7],
		toolhead: [HEAD[0] - 11, HEAD[1] - 2, HEAD[2] - 14],
		plate: [HEAD[0] - 30, 32, PLATE],
		camera: [MOTOR[0] - 6, MOTOR[1] - 4, MOTOR[2] - 13],
		...(ams === null
			? {
					external:
						external.kind === "empty"
							? [SPOOL[0] + 76, SPOOL[1], SPOOL[2]]
							: [SPOOL[0] + 68, SPOOL[1], SPOOL[2] - 60],
				}
			: { ams: [LITE_AT[0] + LITE[0] / 2 + 96, LITE_AT[1] + 112, 112] }),
	}),
	center: ({ ams }) => (ams === null ? [180, 158, 220] : [290, 180, 220]),
	turn: [-0.05, 0.72],
	composed: ({ ams }) => ({
		holds: {
			screen: [0, 0, -1],
			toolhead: ams === null ? [1, 0.5] : [0, 1, 1],
			plate: ams === null ? [1, 0.5] : [0, 0, 1],
			camera: [0, 1, -1],
			ams: [0, 0, -1],
			external: [0, 0, -1],
		},
		widths: ams === null ? ALONE : WITH_AMS,
	}),
};

const ALONE = [
	{
		width: 320,
		height: 366,
		printer: [161, 176, 0.318],
		screen: [70, 300, 90],
		toolhead: [94, 76, 98],
		plate: [92, 250, 96],
		camera: [226, 66, 240],
		external: [204, 300, 280],
	},
	{
		width: 414,
		height: 396,
		printer: [210, 195, 0.42],
		screen: [150, 330, 170],
		toolhead: [106, 90, 112],
		plate: [100, 290, 106],
		camera: [270, 66, 290],
		external: [298, 310, 340],
	},
	{
		width: 640,
		height: 460,
		printer: [316, 230, 0.56],
		screen: [270, 394, 290],
		toolhead: [150, 110, 158],
		plate: [140, 350, 150],
		camera: [430, 80, 450],
		external: [470, 350, 506],
	},
] as const;

const WITH_AMS = [
	{
		width: 320,
		height: 366,
		printer: [152, 178, 0.31],
		screen: [84, 300, 104],
		toolhead: [0, 50, 36],
		plate: [0, 250, 28],
		camera: [174, 66, 182],
		ams: [222, 300, 234],
	},
	{
		width: 414,
		height: 400,
		printer: [204, 190, 0.41],
		screen: [130, 334, 150],
		toolhead: [0, 96, 36],
		plate: [0, 274, 28],
		camera: [216, 66, 225],
		ams: [312, 334, 340],
	},
	{
		width: 640,
		height: 470,
		printer: [320, 225, 0.56],
		screen: [230, 404, 250],
		toolhead: [36, 116, 72],
		plate: [36, 340, 64],
		camera: [332, 66, 342],
		ams: [500, 404, 520],
	},
] as const;
