// A Bambu Lab H3C, simplified to what its owner recognises: the large case behind a dark door, the row of docks for its
// nine tools at the chamber's top, the touchscreen at the left of the top bar, the black panel in the right side, and the
// AMS 3H, a smoky glass hood as wide as the case, its nine tubes fanning out to the docks.
//
// Published by Bambu Lab (store page of the H3C): the outside, 493 × 571 × 587 mm, with the AMS 3H 1016 mm high; the AMS
// 3H's 480 × 562 × 460 mm; and the build volume, 330 × 320 × 325 mm. Everything else follows the proportions of pictures.
// Drawn without Bambu Lab's logo.

import { ams, amsWidth } from "./ams.ts";
import { type Case, frame } from "./case.ts";
import {
	AMBER,
	BLACK,
	block,
	CLEAR,
	cover,
	DARK,
	type Drawing,
	GOLD,
	GREEN,
	GREY,
	glass,
	hung,
	LAMP,
	type Look,
	menu,
	on,
	type Piece,
	plate,
	STEEL,
	spool,
} from "./kit.ts";
import type { Place } from "./readings.ts";
import { bend, type Color, type Flat, prism, rect, round, rounded, type Solid, tube, type Vec } from "./solids.ts";

const [WIDTH, DEPTH, HEIGHT] = [493, 571, 587];
const SHELL: Color = [0.75, 0.005, 260];
const CASE: Case = { color: SHELL, size: [WIDTH, DEPTH, HEIGHT], post: 50, top: 520, name: "H3C", nameAt: [374, 546] };
/** The plate's top, and the toolhead's middle. */
const [PLATE, HEAD] = [112, 246];
/** The door and the hood. */
const SMOKE: Color = [0.34, 0.012, 250];
const HOOD: Color = [0.29, 0.01, 250];

/** The docks: nine at the chamber's top, right behind the door. */
const DOCKS = Array.from({ length: 9 }, (_, at) => HEAD + (at - 4) * 39);
const RACK: readonly Solid<Piece>[] = [
	block(
		"body",
		BLACK,
		[62, 34, 446],
		[430, 60, 516],
		[
			...DOCKS.map((x) => on("front", 34, rounded(x - 14, 456, 28, 48, 3), DARK)),
			...DOCKS.map((x) => on("front", 34, rect(x - 8, 482, 16, 12), AMBER)),
			...DOCKS.map((x) => on("front", 34, rect(x - 6, 462, 12, 14), GREY)),
		],
	),
	...DOCKS.map((x) =>
		block("body", STEEL, [x - 9, 36, 414], [x + 9, 52, 446], [on("front", 36, rect(x - 4, 414, 8, 24), BLACK)]),
	),
];

/** The rods and the toolhead on them. Which tool it holds isn't known, nor drawn: all docks look the same. */
const TOOLHEAD: readonly Solid<Piece>[] = [
	...[
		[150, 398],
		[150, 330],
	].map(([y, z]) => prism<Piece>("toolhead", STEEL, "x", round(y!, z!, 7, 12), 26, WIDTH - 26)),
	prism("toolhead", GREY, "z", rounded(HEAD - 36, 92, 72, 76, 10), 286, 436, [
		on("front", 92, rect(HEAD - 17, 286, 34, 150), BLACK),
		on("front", 92, round(HEAD - 8, 340, 7, 12), STEEL),
		on("front", 92, round(HEAD + 8, 340, 7, 12), STEEL),
	]),
	block("toolhead", DARK, [HEAD - 15, 84, 282], [HEAD + 15, 92, 326]),
	block("toolhead", BLACK, [HEAD - 26, 98, 268], [HEAD + 26, 150, 286]),
	prism("toolhead", GOLD, "z", round(HEAD, 122, 7, 12), 254, 268),
];

/** The camera at the front of the chamber's left wall, and the light under it. */
function chamber({ light, camera }: Look): Solid<Piece>[] {
	return [
		block(
			"camera",
			GREY,
			[6, 80, 366],
			[34, 122, 404],
			[
				on("right", 34, round(101, 385, 14, 16), BLACK),
				on("right", 34, round(101, 385, 6, 12), camera === true ? GREEN : GREY),
			],
		),
		block("chamber", light === true ? LAMP : GREY, [6, 40, 316], [15, 230, 328]),
	];
}

/** The right side: the black panel at its top, and the hollow to lift it by. */
const SIDE: readonly Solid<Piece>[] = [
	block(
		"side",
		SHELL,
		[WIDTH - 6, 28, 0],
		[WIDTH, DEPTH - 8, HEIGHT],
		[
			on("right", WIDTH, rounded(48, 420, 486, 142, 14), BLACK),
			on("right", WIDTH, rounded(58, 430, 466, 122, 8), [0.27, 0.008, 260]),
			on(
				"right",
				WIDTH,
				[
					[250, 0],
					[268, 20],
					[414, 20],
					[432, 0],
				],
				BLACK,
			),
		],
	),
];

const DOOR: readonly Solid<Piece>[] = [
	glass(block("door", SMOKE, [46, -6, 26], [446, -1, 522]), 0.3),
	prism("door", BLACK, "y", rounded(430, 226, 13, 92, 6), -15, -6),
];

/** The top, which an AMS 3H stands on. Without one we have not seen it: plain. */
const LID = prism<Piece>("lid", DARK, "z", rounded(4, 4, WIDTH - 8, DEPTH - 8, 24), HEIGHT, HEIGHT + 5);

/** The AMS 3H's sides, the floor its spools stand on, and its top. */
const [LEFT, RIGHT, FLOOR, TOP] = [7, WIDTH - 6, 800, 1016];
/** Five of its nine places stand in front, four behind between them: 1, 3, 5, 7, 9 and 2, 4, 6, 8. */
const STAND = Array.from({ length: 9 }, (_, at): Flat => [LEFT + 22 + at * 45.5, at % 2 === 0 ? 112 : 322]);

function hood(places: readonly Place[]): Solid<Piece>[] {
	const side = rounded(2, FLOOR, 566, TOP - FLOOR, 92, 8);
	/** The lid's glass and the light on it, in front of the spools. */
	const over = (solid: Solid<Piece>, opacity: number) => cover(glass(solid, opacity), 2, FLOOR + 14);
	const edge = (points: readonly Vec[], width: number) => tube<Piece>("ams", CLEAR, points, width);
	/** Where the light falls on it: the middle of its upper front edge. */
	const [shineY, shineZ] = side[13]!;
	return [
		// Below, set in a little: a window, and behind it the tubes from the spools down to the docks.
		prism("ams", HOOD, "z", rounded(LEFT + 14, 12, RIGHT - LEFT - 28, 546, 35), HEIGHT + 5, FLOOR, [
			on(
				"front",
				12,
				[
					[70, HEIGHT + 5],
					[422, HEIGHT + 5],
					[408, FLOOR - 14],
					[84, FLOOR - 14],
				],
				SMOKE,
			),
		]),
		...DOCKS.map((x, at) => {
			const above = HEAD + (at - 4) * 13;
			return tube<Piece>(
				"ams",
				STEEL,
				bend([x, 11, HEIGHT + 5], [x, 11, HEIGHT + 110], [above, 11, FLOOR - 90], [above, 11, FLOOR]),
				4.5,
			);
		}),
		// Above: the spools, whole, under the round lid.
		prism("ams", HOOD, "x", side, LEFT, LEFT + 5),
		block("ams", DARK, [LEFT + 6, 40, FLOOR], [RIGHT - 1, 426, FLOOR + 14]),
		...places.slice(0, STAND.length).flatMap((place, at) => {
			const [x, y] = STAND[at]!;
			return spool("ams", place, [x, y, FLOOR + 112], 68, 96, false);
		}),
		// Behind them what drives it all, as round as the lid.
		prism("ams", HOOD, "x", [...side.slice(0, 9), [428, TOP], [428, FLOOR], ...side.slice(27)], LEFT + 6, RIGHT - 1),
		over(prism<Piece>("ams", SMOKE, "x", side, LEFT, RIGHT), 0.3),
		over(
			edge(
				[
					[LEFT + 36, shineY, shineZ],
					[RIGHT - 24, shineY, shineZ],
				],
				34,
			),
			0.13,
		),
		over(
			edge(
				[...side, side[0]!].map(([y, z]): Vec => [RIGHT, y, z]),
				3.5,
			),
			0.4,
		),
		block("ams", BLACK, [HEAD - 90, -8, FLOOR + 6], [HEAD + 90, 0, FLOOR + 30]),
	];
}

/** More places than an AMS has elsewhere: that is the AMS 3H. */
const isHood = (places: readonly Place[]) => places.length > 4;

export const H3C: Drawing = {
	model: "H3C",
	parts: ({ ams, external }) => [
		"screen",
		"toolhead",
		"plate",
		"chamber",
		"camera",
		...(ams === null ? [] : ["ams" as const]),
		// Its status names no external spool even with one on it, unless it is the only one: silence says nothing.
		...(external.kind === "loaded" ? ["external" as const] : []),
	],
	light: "chamber",
	manyNozzles: true,
	scene: (look) => [
		...frame(CASE, look.light),
		prism("body", STEEL, "z", round(HEAD, 540, 7, 12), 12, 500),
		...chamber(look),
		...plate(look.percent, [HEAD - 165, 72, PLATE], [330, 320], { at: [HEAD - 50, 100], size: 100, tall: 120 }),
		// The bed's light bar, whose light isn't known.
		block("plate", [0.73, 0.07, 255], [HEAD - 150, 62, PLATE - 14], [HEAD + 150, 67, PLATE - 5]),
		...TOOLHEAD,
		...RACK,
		...(look.external.kind === "loaded"
			? [
					block("external", BLACK, [440, DEPTH, 372], [470, DEPTH + 40, 400]),
					...hung(look.external, 436, [WIDTH + 8, DEPTH + 26, 318]),
				]
			: []),
		...SIDE,
		LID,
		...(look.ams === null ? [] : isHood(look.ams) ? hood(look.ams) : ams(look.ams, [WIDTH / 2, 120, HEIGHT + 5])),
		...DOOR,
		prism(
			"screen",
			BLACK,
			"y",
			rounded(58, 540, 142, 88, 8),
			-26,
			-16,
			menu(look.percent, ([x, z]) => [58 + x, -26, 540 + z]),
		),
	],
	anchors: ({ ams }) => ({
		screen: [62, -26, 600],
		camera: [34, 101, 374],
		chamber: [15, 70, 322],
		toolhead: [HEAD - 24, 92, 306],
		plate: [HEAD - 150, 84, PLATE],
		ams: ams !== null && !isHood(ams) ? [(WIDTH + amsWidth(ams.length)) / 2, 290, HEIGHT + 100] : [RIGHT, 250, 880],
		external: [WIDTH + 76, DEPTH + 26, 250],
	}),
	center: ({ ams }) => [WIDTH / 2, DEPTH / 2, ams === null ? 300 : 470],
	turn: [-0.2, 0.72],
	composed: () => ({
		holds: {
			screen: [0, 1, 1],
			camera: [1, 0.5],
			chamber: [1, 0.5],
			plate: [1, 0.5],
			// By its right edge: with AMS units connected to its own it gets wide.
			ams: [1, 1, -1],
			external: [0, 0, -1],
			toolhead: [0, 0.5],
		},
		widths: WIDTHS,
	}),
};

const WIDTHS = [
	{
		width: 320,
		height: 502,
		printer: [188, 232, 0.255],
		screen: [0, 66, 92],
		camera: [88, 282, 92],
		chamber: [82, 348, 92],
		plate: [92, 414, 98],
		ams: [320, 66, 262],
		external: [204, 372, 240],
		toolhead: [226, 477, 196],
	},
	{
		width: 414,
		height: 546,
		printer: [216, 270, 0.35],
		screen: [0, 66, 92],
		camera: [90, 300, 94],
		chamber: [90, 366, 100],
		plate: [92, 432, 102],
		ams: [410, 66, 352],
		external: [298, 410, 330],
		toolhead: [320, 520, 288],
	},
	{
		width: 640,
		height: 640,
		printer: [320, 310, 0.48],
		screen: [34, 110, 136],
		camera: [132, 330, 140],
		chamber: [132, 400, 146],
		plate: [132, 470, 152],
		ams: [620, 90, 560],
		external: [490, 440, 520],
		toolhead: [500, 590, 440],
	},
] as const;
