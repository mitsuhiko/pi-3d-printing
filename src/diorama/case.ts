// The enclosed printers' case (P2S, H3C): two round posts at the front, between them the door's opening, the right side
// open to cut into, and the chamber inside.

import { BLACK, block, DARK, on, type Piece, words } from "./kit.ts";
import { type Color, type Flat, prism, rect, type Solid, type Vec } from "./solids.ts";

export type Case = {
	readonly color: Color;
	readonly size: Vec;
	/** How wide its front's posts are. */
	readonly post: number;
	/** Where the front's top bar begins. */
	readonly top: number;
	/** Its name on that bar, and where. */
	readonly name: string;
	readonly nameAt: Flat;
};

/** How deep the front is. */
const FRAME = 28;

/** The frame, and the chamber's back, left side and floor, bright inside while its light is on. */
export function frame({ color, size, post, top, name, nameAt }: Case, light: boolean | null): Solid<Piece>[] {
	const [width, depth, height] = size;
	const wall: Color = light === true ? [0.74, 0.035, 90] : DARK;
	const floor: Color = light === true ? [0.6, 0.03, 90] : BLACK;
	const corner = (x: number, way: 1 | -1) => prism<Piece>("body", color, "z", rounding(x, way, post), 0, height);
	return [
		block("body", color, [post, 0, 0], [width - post, FRAME, 30]),
		block(
			"chamber",
			DARK,
			[6, FRAME, 0],
			[width - 6, depth - 8, 12],
			[on("top", 12, rect(6, FRAME, width - 12, depth - 36), floor)],
		),
		block(
			"chamber",
			color,
			[0, depth - 8, 0],
			[width, depth, height],
			[on("front", depth - 8, rect(6, 12, width - 12, height - 12), wall)],
		),
		block(
			"chamber",
			color,
			[0, FRAME, 0],
			[6, depth - 8, height],
			[on("right", 6, rect(FRAME, 12, depth - 36, height - 12), wall)],
		),
		corner(0, 1),
		corner(width, -1),
		block("body", color, [post, 0, top], [width - post, FRAME, height], [words([nameAt[0], 0, nameAt[1]], name, 26)]),
	];
}

/** A front corner's post: round outside, from `x` inwards (`way`: 1 to the right, -1 to the left). */
function rounding(x: number, way: 1 | -1, wide: number): Flat[] {
	const radius = 24;
	const bend = Array.from({ length: 7 }, (_, step): Flat => {
		const angle = (step / 6) * (Math.PI / 2);
		return [x + way * (radius - radius * Math.cos(angle)), radius - radius * Math.sin(angle)];
	});
	return [...bend, [x + way * wide, 0], [x + way * wide, FRAME], [x, FRAME]];
}
