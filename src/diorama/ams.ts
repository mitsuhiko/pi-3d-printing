// The AMS as it stands on an enclosed printer, a box with a round lid, and the AMS lite beside an open one.

import {
	AMBER,
	BLACK,
	block,
	CLEAR,
	cover,
	DARK,
	GOLD,
	GREY,
	glass,
	on,
	PALE,
	type Piece,
	SILVER,
	STEEL,
	spool,
} from "./kit.ts";
import type { Place } from "./readings.ts";
import {
	bend,
	type Color,
	type Flat,
	type Mark,
	prism,
	rect,
	round,
	rounded,
	type Solid,
	tube,
	type Vec,
} from "./solids.ts";

/** Published by Bambu Lab: an AMS 2 Pro's outside. */
const [WIDTH, DEPTH, HEIGHT] = [372, 280, 226];
/** What one place of an AMS takes of its width, and how wide one with `places` is: with four the published width. */
const PITCH = 84;
export const amsWidth = (places: number): number => WIDTH - (4 - Math.min(4, places)) * PITCH;

/** An AMS with its spools, its middle at `x`; an empty place shows the rollers a spool stands on. */
export function ams(places: readonly Place[], [x, front, low]: Vec): Solid<Piece>[] {
	const width = amsWidth(places.length);
	const step = (width - 36) / places.length;
	const left = x - width / 2;
	const [middle, rim] = [front + DEPTH / 2, low + 108];
	const at = (place: number) => left + 18 + place * step;
	const dome = Array.from({ length: 19 }, (_, bend): Flat => {
		const angle = (bend / 18) * Math.PI;
		return [middle + (DEPTH / 2 - 8) * Math.cos(angle), rim + (HEIGHT - 108) * Math.sin(angle)];
	});
	return [
		prism("ams", DARK, "z", rounded(left, front, width, DEPTH, 14), low, rim, [
			on("front", front, rect(left + 18, low + 14, width - 36, 74), BLACK),
			...places.flatMap((_, place) => [
				on("front", front, rounded(at(place) + 16, low + 14, step - 44, 40, 8), GREY),
				on("front", front, rect(at(place) + 24, low + 60, step - 60, 14), AMBER),
			]),
			...places.flatMap((_, place) =>
				[-44, 28].map((y) => on("top", rim, rounded(at(place) + 6, middle + y, step - 14, 16, 4), GREY)),
			),
		]),
		...places.flatMap((place, index) => spool("ams", place, [at(index) + 4, middle, rim], step - 14, 100, true)),
		cover(glass(prism<Piece>("ams", CLEAR, "x", dome, left + 6, left + width - 6), 0.2), front, rim),
	];
}

const FEEDER: Color = [0.36, 0.008, 260];

/** Published by Bambu Lab: an AMS lite's 397 × 208 × 342 mm; here it stands with its narrow side to the front. */
export const LITE: Vec = [208, 397, 342];
/** Its four arms, two to each side of its body, one pair low in front, one high behind; in which order Bambu Lab counts
 * them we have not seen. */
const ARMS: readonly (readonly [side: -1 | 1, y: number, z: number])[] = [
	[-1, 285, 242],
	[-1, 112, 112],
	[1, 112, 112],
	[1, 285, 242],
];

/** An AMS lite at `x`, `y`, its places on its arms, and the tubes from its feeders to `inlet` on the toolhead. */
export function amsLite(places: readonly Place[], [x, y]: Flat, inlet: Vec): Solid<Piece>[] {
	const middle = x + LITE[0] / 2;
	const beside = (side: -1 | 1, from: number, to: number): [number, number] =>
		side === 1 ? [middle + from, middle + to] : [middle - to, middle - from];
	return [
		// Its two legs, spread to the front, and the neck up to its body.
		...([-1, 1] as const).map((side) =>
			prism<Piece>(
				"ams",
				DARK,
				"z",
				[
					[middle - side * 24, y + 330],
					[middle + side * 24, y + 330],
					[middle + side * 88, y + 70],
					[middle + side * 66, y + 60],
				],
				0,
				12,
			),
		),
		prism(
			"ams",
			DARK,
			"x",
			[
				[y + 250, 12],
				[y + 326, 12],
				[y + 260, 170],
				[y + 206, 150],
			],
			middle - 20,
			middle + 20,
		),
		...ARMS.flatMap(([side, across, up], at): Solid<Piece>[] => {
			const place = places[at] ?? { kind: "empty" };
			const [from, to] = beside(side, 20, 90);
			const arm = (low: number, high: number, radius: number, marks: readonly Mark[] = []) =>
				prism<Piece>("ams", SILVER, "x", round(y + across, up, radius, 16), low, high, marks);
			if (place.kind === "empty") return [arm(...beside(side, 18, 62), 27), arm(...beside(side, 62, 92), 19)];
			// Of an arm with a spool only its end is seen, and that at the right alone.
			const end =
				side === 1 ? [arm(to, to + 7, 22, [on("right", to + 7, round(y + across, up, 12, 16), DARK)])] : [];
			return [...spool("ams", place, [from, y + across, up], to - from, 100, false), ...end];
		}),
		prism("ams", PALE, "x", around([y + 112, 112], [y + 285, 242], 40), middle - 17, middle + 17),
		// To each side two feeders in one, their funnel before them with its yellow knob, and a tube from each.
		...([-1, 1] as const).flatMap((side): Solid<Piece>[] => {
			const [near, far, front] = [middle + side * 40, middle + side * 80, y + 128];
			const [left, right] = [Math.min(near, far), Math.max(near, far)];
			const funnel = middle + side * 60;
			return [
				prism("ams", FEEDER, "z", around([left, front + 23], [right, front + 23], 22), 258, LITE[2], [
					...[left, right].map((x) => on("top", LITE[2], round(x, front + 23, 15, 16), GREY)),
				]),
				block(
					"ams",
					DARK,
					[funnel - 22, front - 18, 236],
					[funnel + 22, front, 288],
					[on("front", front - 18, round(funnel, 262, 9, 14), GOLD)],
				),
				...[-9, 9].flatMap((off) => [
					prism<Piece>("ams", GOLD, "z", round(funnel + off, front - 9, 4.5, 8), 288, 298),
					tube<Piece>(
						"ams",
						STEEL,
						bend(
							[funnel + off, front - 9, 298],
							[funnel + off, front - 9, 560],
							[inlet[0] + 40, inlet[1], inlet[2] + 210],
							inlet,
						),
						3.5,
					),
				]),
			];
		}),
	];
}

/** The outline around two circles of `radius`. */
function around([a, b]: Flat, [c, d]: Flat, radius: number): Flat[] {
	const along = Math.atan2(d - b, c - a);
	const half = (x: number, y: number, from: number) =>
		Array.from({ length: 9 }, (_, step): Flat => {
			const angle = along + from + (step / 8) * Math.PI;
			return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
		});
	return [...half(a, b, Math.PI / 2), ...half(c, d, -Math.PI / 2)];
}
