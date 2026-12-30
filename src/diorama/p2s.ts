// A Bambu Lab P2S, simplified to what its owner recognises: its door at the front, the AMS on top, the external spool
// behind its right side.
//
// Published by Bambu Lab: the outside, 392 × 406 × 478 mm (store page of the P2S), and the build volume, 256 mm each way.
// Everything else follows the proportions of pictures. Drawn without Bambu Lab's logo.

import { ams, amsWidth } from "./ams.ts";
import { type Case, frame } from "./case.ts";
import {
	BLACK,
	block,
	CLEAR,
	type Drawing,
	GLASS,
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
	SILVER,
	STEEL,
} from "./kit.ts";
import { prism, round, rounded, type Solid } from "./solids.ts";

const [WIDTH, DEPTH, HEIGHT] = [392, 406, 478];
const CASE: Case = { color: SILVER, size: [WIDTH, DEPTH, HEIGHT], post: 28, top: 420, name: "P2S", nameAt: [292, 440] };

/** The plate's two lead screws at the back. */
const SCREWS: readonly Solid<Piece>[] = [52, WIDTH - 52].map((x) =>
	prism("body", STEEL, "z", round(x, 372, 6, 12), 12, 400),
);

/** The right side, with the hollow to lift it by. */
const SIDE: readonly Solid<Piece>[] = [
	block(
		"side",
		SILVER,
		[WIDTH - 6, 28, 0],
		[WIDTH, DEPTH - 8, HEIGHT],
		[
			on(
				"right",
				WIDTH,
				[
					[196, 0],
					[214, 18],
					[312, 18],
					[330, 0],
				],
				BLACK,
			),
		],
	),
];

const DOOR: readonly Solid<Piece>[] = [
	glass(
		block(
			"door",
			GLASS,
			[20, -6, 26],
			[370, -1, 422],
			[...[44, 66].flatMap((x) => [46, 402].map((z) => on("front", -6, round(x, z, 5, 12), BLACK)))],
		),
		0.3,
	),
	prism("door", STEEL, "y", rounded(338, 238, 46, 16, 7), -14, -6),
];

const LID: readonly Solid<Piece>[] = [
	glass(block("lid", CLEAR, [16, 16, HEIGHT], [WIDTH - 16, DEPTH - 16, HEIGHT + 5]), 0.34),
];

/** The touchscreen over the left of the front. */
const screen = (percent: number | null): Solid<Piece> =>
	prism(
		"screen",
		BLACK,
		"y",
		rounded(14, 442, 142, 88, 8),
		-26,
		-16,
		menu(percent, ([x, z]) => [14 + x, -26, 442 + z]),
	);

/** The rails, the beam and the toolhead on it. */
const TOOLHEAD: readonly Solid<Piece>[] = [
	...[14, WIDTH - 26].map((x) => block("toolhead", GREY, [x, 34, 404], [x + 12, 380, 414])),
	block("toolhead", STEEL, [26, 124, 396], [WIDTH - 26, 134, 414]),
	block("toolhead", STEEL, [26, 124, 366], [WIDTH - 26, 134, 374]),
	prism("toolhead", GREY, "z", rounded(150, 52, 92, 72, 8), 312, 416, [
		on("front", 52, round(196, 366, 27), BLACK),
		on("front", 52, round(196, 366, 11, 16), GREY),
	]),
	block("toolhead", GREY, [172, 66, 296], [220, 110, 312]),
	prism("toolhead", GOLD, "z", round(196, 88, 7, 12), 284, 296),
];

/** The plate's top. */
const PLATE = 108;

/** The camera on the chamber's left wall, and the light under it. */
function chamber({ light, camera }: Look): Solid<Piece>[] {
	return [
		block(
			"camera",
			GREY,
			[6, 34, 330],
			[26, 70, 366],
			[
				on("right", 26, round(52, 348, 13, 16), BLACK),
				on("right", 26, round(52, 348, 6, 12), camera === true ? GREEN : GREY),
			],
		),
		block("chamber", light === true ? LAMP : GREY, [6, 40, 272], [14, 190, 282]),
	];
}

export const P2S: Drawing = {
	model: "P2S",
	parts: (look) => [
		"screen",
		"toolhead",
		"plate",
		"chamber",
		"camera",
		...(look.ams ? ["ams" as const] : []),
		"external",
	],
	light: "chamber",
	scene: (look) => [
		...frame(CASE, look.light),
		...SCREWS,
		...chamber(look),
		...plate(look.percent, [(WIDTH - 256) / 2, 74, PLATE], [256, 256], { at: [146, 116], size: 100, tall: 120 }),
		...TOOLHEAD,
		// The external spool's holder, and the spool on it.
		block("external", BLACK, [344, DEPTH, 400], [374, DEPTH + 14, 418]),
		block("external", BLACK, [346, DEPTH + 14, 332], [370, DEPTH + 36, 430]),
		...hung(look.external, 336, [WIDTH + 8, DEPTH + 26, 318]),
		...SIDE,
		...LID,
		...(look.ams === null ? [] : ams(look.ams, [WIDTH / 2, 84, HEIGHT + 5])),
		...DOOR,
		screen(look.percent),
	],
	anchors: ({ ams, external }) => ({
		screen: [16, -26, 500],
		// Low on it: the touchscreen hides its top from some sides.
		camera: [26, 52, 334],
		chamber: [14, 60, 277],
		// Low on its front: the frame hides the rest.
		toolhead: [168, 52, 332],
		plate: [90, 84, PLATE],
		ams: [(WIDTH + amsWidth(ams?.length ?? 4)) / 2, 255, HEIGHT + 100],
		external: external.kind === "empty" ? [WIDTH + 84, DEPTH + 26, 318] : [WIDTH + 76, DEPTH + 26, 250],
	}),
	center: () => [196, 203, 330],
	turn: [-0.2, 0.72],
	composed: () => ({
		holds: {
			screen: [0, 1, 1],
			camera: [1, 0.5],
			chamber: [1, 0.5],
			plate: [1, 0.5],
			ams: [0, 1, -1],
			external: [0, 0, -1],
			toolhead: [0, 0.5],
		},
		widths: [
			{
				width: 320,
				height: 432,
				printer: [180, 183, 0.318],
				screen: [0, 66, 96],
				camera: [88, 205, 99],
				chamber: [88, 271, 106],
				plate: [92, 337, 108],
				ams: [226, 66, 238],
				external: [204, 306, 216],
				toolhead: [226, 407, 196],
			},
			{
				width: 414,
				height: 464,
				printer: [216, 190, 0.42],
				screen: [0, 66, 98],
				camera: [90, 218, 101],
				chamber: [90, 284, 108],
				plate: [92, 350, 110],
				ams: [306, 66, 318],
				external: [298, 332, 310],
				toolhead: [320, 439, 288],
			},
			{
				width: 640,
				height: 524,
				printer: [316, 250, 0.56],
				screen: [38, 150, 138],
				camera: [132, 271, 145],
				chamber: [132, 341, 152],
				plate: [132, 408, 159],
				ams: [488, 80, 500],
				external: [484, 392, 496],
				toolhead: [504, 499, 440],
			},
		],
	}),
};
