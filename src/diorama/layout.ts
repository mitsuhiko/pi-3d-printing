// Where everything of the diorama stands: the printer, its labels around it, and the lines between them. Each drawing is
// composed for three widths (`Drawing.composed`); everything between two of them is a mix, so that it moves without a
// jump while the pane is resized. Lengths are in units of 1/16 rem, so that text and places grow as one.

import type { Composition, Drawing, Hold, Look, Part, Spot } from "./kit.ts";
import { type Flat, type View, view } from "./solids.ts";

/** Narrower than this no label fits beside a printer: they stand under the picture. */
export const NARROWEST = 320;

export type Layout = {
	readonly width: number;
	readonly height: number;
	/** Each label it has: how it is held, and where. */
	readonly places: { readonly [part in Part]?: readonly [hold: Hold, spot: Spot] };
	/** The printer turned by `yaw`. */
	readonly seen: (yaw: number) => View;
};

/** `drawing`'s composition for a picture `width` wide; wider than its widest, that one, to be drawn larger. */
export function layout(drawing: Drawing, look: Look, width: number): Layout {
	const { holds, widths: composed } = drawing.composed(look);
	const next = Math.max(
		1,
		composed.findIndex((each, index) => each.width >= width || index === composed.length - 1),
	);
	const [narrow, wide] = [composed[next - 1]!, composed[next]!];
	const share = Math.max(0, Math.min(1, (width - narrow.width) / (wide.width - narrow.width)));
	const mix = (pick: (each: Composition) => number): number => pick(narrow) + (pick(wide) - pick(narrow)) * share;
	const three = (pick: (each: Composition) => Spot): Spot => [
		mix((each) => pick(each)[0]),
		mix((each) => pick(each)[1]),
		mix((each) => pick(each)[2]),
	];
	const [x, y, zoom] = three(({ printer }) => printer);
	const center = drawing.center(look);
	return {
		width: Math.min(width, wide.width),
		height: mix(({ height }) => height),
		places: Object.fromEntries(
			drawing.parts(look).map((part) => [part, [holds[part]!, three((each) => each[part]!)]]),
		),
		seen: (yaw) => view(yaw, center, zoom, [x, y]),
	};
}

const RING = 3;
const ROUND = 8;

/** The line from the ring on a part, `at`, to where its label is held. */
export function lead([x, y]: Flat, [, down, side]: Hold, [toX, toY, bend]: Spot): string {
	const ring = `M${x - RING} ${y}a${RING} ${RING} 0 1 0 ${2 * RING} 0a${RING} ${RING} 0 1 0 ${-2 * RING} 0`;
	if (down === 0.5) {
		// Out of the label's side, up or down at the bend, and level again to the part.
		const way = toX > x ? 1 : -1;
		const over = way === 1 ? Math.max(bend, x + RING + ROUND) : Math.min(bend, x - RING - ROUND);
		// Nearly level it goes straight, a little off the label's middle, instead of in a tiny step.
		const off = Math.abs(y - toY);
		const out = toY + Math.sign(y - toY) * (off <= ROUND ? off : Math.max(0, 2 * ROUND - off));
		const fall = Math.sign(out - y);
		const round = Math.min(ROUND, Math.abs(out - y) / 2, Math.abs(toX - over));
		return `${ring}M${x + RING * way} ${y}H${over - round * way}Q${over} ${y} ${over} ${y + round * fall}V${out - round * fall}Q${over} ${out} ${over + round * way} ${out}H${toX}`;
	}
	// Straight between part and label; where the part lies beside the label, level to it at the end.
	const way = side ?? -1;
	const over = way === 1 ? Math.min(x, bend) : Math.max(x, bend);
	const rise = Math.sign(y - toY);
	const round = Math.min(ROUND, Math.abs(x - over) - RING);
	if (round <= 0) return `${ring}M${x} ${y - RING * rise}V${toY}`;
	return `${ring}M${x - RING * way} ${y}H${over + round * way}Q${over} ${y} ${over} ${y - round * rise}V${toY}`;
}
