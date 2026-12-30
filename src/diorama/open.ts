// What the two open printers (A1, A1 mini) have in common: the beam with its toolhead, the box at the beam's right end
// with the camera and its light under it, and their cables. Sizes are judged from Bambu Lab's pictures.

import { BLACK, block, DARK, GOLD, GREEN, GREY, LAMP, type Look, on, PALE, type Piece, STEEL, words } from "./kit.ts";
import { bend, prism, rect, round, rounded, type Solid, tube, type Vec } from "./solids.ts";

/** The beam from `left` to `right`, its front at `y` and its middle at `z`, with the purge wiper's arm at its left end. */
export function beam(left: number, right: number, y: number, z: number): Solid<Piece>[] {
	const screws = Array.from({ length: Math.floor((right - left - 50) / 25) }, (_, at) => left + 40 + at * 25);
	return [
		block(
			"body",
			STEEL,
			[left + 24, y, z - 13],
			[right, y + 24, z + 13],
			[
				on("front", y, rect(left + 24, z - 7, right - left - 24, 14), PALE),
				...screws.map((x) => on("front", y, round(x, z, 2.6, 8), DARK)),
			],
		),
		block("body", GREY, [left, y - 4, z - 14], [left + 24, y + 28, z + 14]),
		block("body", DARK, [left + 5, y + 2, z - 46], [left + 15, y + 14, z - 14]),
		block("body", DARK, [left + 2, y - 10, z - 62], [left + 52, y + 18, z - 46]),
	];
}

/** The toolhead before the beam: `x` is its middle, `y` its front and `z` the lower edge of its front cover. */
export function toolhead(x: number, y: number, z: number): Solid<Piece>[] {
	return [
		block("toolhead", PALE, [x - 6, y + 34, z + 8], [x + 40, y + 54, z + 80]),
		prism("toolhead", PALE, "y", rounded(x - 27, z, 54, 74, 5), y, y + 34, [
			on("front", y, round(x + 5, z + 38, 14, 20), BLACK),
			on("front", y, round(x + 5, z + 38, 9, 16), GOLD),
			on("front", y, round(x + 5, z + 38, 4, 10), BLACK),
		]),
		// The fan's ducts to both sides of the nozzle in its black sock.
		prism("toolhead", GREY, "z", rounded(x - 30, y + 4, 60, 44, 8), z - 20, z),
		block("toolhead", BLACK, [x - 13, y - 2, z - 18], [x + 13, y + 3.9, z]),
		prism("toolhead", GOLD, "z", round(x, y + 20, 5, 10), z - 28, z - 20),
		// Where the filament goes in, and where the cable does.
		prism("toolhead", PALE, "z", round(x - 4, y + 18, 8, 12), z + 74, z + 128),
		prism("toolhead", BLACK, "z", round(x + 22, y + 44, 6, 10), z + 80, z + 96),
	];
}

/** Where the filament goes in. */
export const inlet = (x: number, y: number, z: number): Vec => [x - 4, y + 18, z + 128];

/** The box at the beam's right end from `low` to `high`, named `name`. Its camera looks down to the plate from under its
 * left edge, with the only light beside it. */
export function motor([x, y, z]: Vec, [right, back, top]: Vec, name: string, look: Look): Solid<Piece>[] {
	const eye = z - 8;
	return [
		block(
			"body",
			PALE,
			[x, y, z],
			[right, back, top],
			[words([x + 7, y, top - 19], name.slice(0, 2), 17), words([x + 8, y, top - 30], name.slice(3), 11)],
		),
		block("body", PALE, [x + 10, y + 22, top], [x + 24, y + 40, top + 14]),
		prism("body", PALE, "x", round(y + 31, top + 19, 6, 12), x - 26, x + 24),
		prism("camera", GREY, "y", rounded(x - 7, z - 16, 36, 16, 7), y - 4, y + 26, [
			on("front", y - 4, round(x + 1, eye, 6, 14), BLACK),
			on("front", y - 4, round(x + 1, eye, 2.8, 10), look.camera === true ? GREEN : GREY),
			on("front", y - 4, rounded(x + 10, eye - 4, 15, 8, 3.5), look.light === true ? LAMP : DARK),
		]),
	];
}

/** A black cable, light enough to be seen on a dark page. */
export const cable = (from: Vec, one: Vec, two: Vec, to: Vec): Solid<Piece> =>
	tube("body", [0.42, 0.008, 260], bend(from, one, two, to), 6);
