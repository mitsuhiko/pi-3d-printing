// What the drawn printers share: what a drawing is, its colours, and the things several of them have.

import type { Place } from "./readings.ts";
import { type Color, type Flat, type Mark, prism, rect, round, rounded, type Solid, type Vec } from "./solids.ts";

/** What a label points to. */
export type Part = "screen" | "camera" | "chamber" | "toolhead" | "plate" | "ams" | "external";
/** Glass one looks and points through is a `door` or a `lid`. */
export type Piece = Part | "body" | "door" | "lid" | "side";

/** What of the printer's state is seen in the drawing. */
export type Look = {
	/** The job's percent, `null` without one: a plain block on the plate grows with it. */
	readonly percent: number | null;
	readonly light: boolean | null;
	readonly camera: boolean | null;
	/** The places of the AMS drawn with it, `null` without one. */
	readonly ams: readonly Place[] | null;
	readonly external: Place;
};

/**
 * By which point a label is held, across and down, as shares of its size, and there its line leaves it: by the middle
 * of a side, or by a corner of its bottom or top, where the line leaves it over or under its part, which then lies to
 * the right (1) or to the left (-1) of it.
 */
export type Hold = readonly [across: number, down: number, way?: 1 | -1];
/** Where a label is held, and where across the picture its line goes up or down. */
export type Spot = readonly [x: number, y: number, bend: number];
/** Where everything stands in a picture `width` wide. */
export type Composition = {
	readonly width: number;
	readonly height: number;
	/** The printer: the middle of its box, and its scale. */
	readonly printer: readonly [x: number, y: number, zoom: number];
} & { readonly [part in Part]?: Spot };

/** One printer, drawn. Its left front corner stands on the floor at 0, 0, its front at y 0; lengths are in mm. */
export type Drawing = {
	/** Bambu's name of the model, as `PrinterConfig.model` has it. */
	readonly model: string;
	/** What `look` has labels for, in the order they are read. */
	readonly parts: (look: Look) => readonly Part[];
	/** Which label says whether the light is on. By its camera: there also is no chamber, and nothing about a live view
	 * unless there is one, as nobody could turn one on. */
	readonly light: "chamber" | "camera";
	/** It has more nozzles than the one whose temperature is known: that is the toolhead's. */
	readonly manyNozzles?: true;
	readonly scene: (look: Look) => Solid<Piece>[];
	/** Where each part's label points to. */
	readonly anchors: (look: Look) => Readonly<Partial<Record<Part, Vec>>>;
	/** What it turns around: the middle of its box. */
	readonly center: (look: Look) => Vec;
	/** How far it turns: everything labelled stays in sight. */
	readonly turn: readonly [from: number, to: number];
	/** How its labels are held, and where everything stands, for three widths from narrow to wide. */
	readonly composed: (look: Look) => {
		readonly holds: { readonly [part in Part]?: Hold };
		readonly widths: readonly Composition[];
	};
};

export const SILVER: Color = [0.66, 0.006, 260];
/** The open printers' light grey cases and columns. */
export const PALE: Color = [0.8, 0.004, 260];
export const DARK: Color = [0.31, 0.008, 260];
export const BLACK: Color = [0.22, 0.006, 260];
export const GREY: Color = [0.5, 0.008, 260];
export const STEEL: Color = [0.76, 0.006, 260];
export const GLASS: Color = [0.45, 0.02, 250];
export const CLEAR: Color = [0.86, 0.015, 240];
export const PEI: Color = [0.56, 0.06, 75];
export const GOLD: Color = [0.76, 0.11, 85];
export const AMBER: Color = [0.72, 0.15, 60];
export const GREEN: Color = [0.76, 0.17, 150];
export const LAMP: Color = [0.99, 0.03, 95];

const [FRONT, RIGHT, TOP]: readonly Vec[] = [
	[0, -1, 0],
	[1, 0, 0],
	[0, 0, 1],
] as const;

/** An outline on a front (x, z), a right side (y, z) or a top (x, y), `at` along the third axis. */
export const on = (side: "front" | "right" | "top", at: number, outline: readonly Flat[], color: Color): Mark => ({
	kind: "area",
	side: side === "front" ? FRONT! : side === "right" ? RIGHT! : TOP!,
	points: outline.map(([a, b]): Vec => (side === "front" ? [a, at, b] : side === "right" ? [at, a, b] : [a, b, at])),
	color,
});

/** Words on a front, from `at` to the right. */
export const words = (at: Vec, text: string, size: number): Mark => ({
	kind: "text",
	side: FRONT!,
	at,
	text,
	size,
	color: DARK,
});

/** A box from `low` to `high`. */
export const block = (part: Piece, color: Color, low: Vec, high: Vec, marks: readonly Mark[] = []): Solid<Piece> =>
	prism(part, color, "z", rect(low[0], low[1], high[0] - low[0], high[1] - low[1]), low[2], high[2], marks);

export const glass = (solid: Solid<Piece>, opacity: number): Solid<Piece> => ({ ...solid, glass: opacity });

/** Glass around something, painted as if it stood before it at `front`: that is where it is seen. */
export const cover = (solid: Solid<Piece>, front: number, bottom = solid.low[2]): Solid<Piece> => ({
	...solid,
	low: [solid.low[0], front - 1, bottom],
	high: [solid.high[0], front - 0.5, solid.high[2]],
});

/** `#RRGGBB` as this renderer's color, its lightness kept where a side in the light and one in the shade still differ. */
export function colorOf(hex: string): Color {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	const [l, m, s] = [
		Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
		Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
		Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
	];
	const [lightness, x, y] = [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
	const hue = (Math.atan2(y, x) * 180) / Math.PI;
	const fixed = (value: number) => Number(value.toFixed(3));
	return [fixed(Math.max(0.24, lightness)), fixed(Math.hypot(x, y)), Math.round((hue + 360) % 360)];
}

/**
 * A spool standing on its rim, its axis along x from `x`, around (`y`, `z`); `half`: only what stands over its axis.
 * Its filament shows between and through its flanges.
 */
export function spool(
	part: Piece,
	place: Place,
	[x, y, z]: Vec,
	width: number,
	radius: number,
	half: boolean,
): Solid<Piece>[] {
	if (place.kind === "empty") return [];
	const outline = (r: number): Flat[] =>
		half
			? Array.from({ length: 15 }, (_, step): Flat => {
					const angle = (step / 14) * Math.PI;
					return [y + r * Math.cos(angle), z + r * Math.sin(angle)];
				})
			: round(y, z, r, 32);
	const wound = place.kind === "loaded" && place.color !== "" ? colorOf(place.color) : GREY;
	const flange = (from: number, marks: readonly Mark[] = []) =>
		prism(part, STEEL, "x", outline(radius), from, from + 5, marks);
	const all = [
		flange(x),
		prism(part, wound, "x", outline(radius * 0.88), x + 5, x + width - 5),
		flange(x + width - 5, [
			on("right", x + width, outline(radius * 0.88), wound),
			on("right", x + width, outline(radius * 0.42), GREY),
			on("right", x + width, outline(radius * 0.24), BLACK),
		]),
	];
	return place.kind === "unknown" ? all.map((solid) => glass(solid, 0.3)) : all;
}

/** The rod a spool hangs on, from its right end's knob inwards, and the spool: `at` is where its left flange is. */
export function hung(place: Place, from: number, [x, y, z]: Vec): Solid<Piece>[] {
	const rod = (low: number, high: number, radius: number) =>
		prism<Piece>("external", BLACK, "x", round(y, z, radius, 16), low, high);
	return [
		rod(from, x, 14),
		...(place.kind === "empty" ? [rod(x, x + 68, 14)] : []),
		...spool("external", place, [x, y, z], 68, 100, false),
		rod(x + 68, x + 76, 17),
	];
}

/** The plate, `at` its left front corner's top, and the job on it: a block that grows to a glass one's height,
 * whatever is really printed. */
export function plate(
	percent: number | null,
	[x, y, top]: Vec,
	[width, depth]: Flat,
	job: { readonly at: Flat; readonly size: number; readonly tall: number },
): Solid<Piece>[] {
	const [left, front] = job.at;
	const grown = (color: Color, from: number, to: number) =>
		block("plate", color, [left, front, top + from], [left + job.size, front + job.size, top + to]);
	const height = ((percent ?? 0) / 100) * job.tall;
	return [
		prism("plate", GREY, "z", rounded(x - 4, y - 4, width + 8, depth + 8, 8), top - 10, top - 3),
		prism("plate", PEI, "z", rounded(x, y, width, depth, 6), top - 3, top),
		...(height > 0 ? [grown(AMBER, 0, height)] : []),
		...(percent !== null && height < job.tall ? [glass(grown(CLEAR, height, job.tall), 0.22)] : []),
	];
}

/** What a touchscreen shows: a made-up menu, its bar as long as the job is far. `spot` puts a point of it, 142 × 88
 * from its lower left corner, in its place; `side` is where it faces. */
export function menu(percent: number | null, spot: (point: Flat) => Vec, side: Vec = FRONT!): Mark[] {
	const area = (outline: readonly Flat[], color: Color): Mark => ({
		kind: "area",
		side,
		points: outline.map(spot),
		color,
	});
	return [
		area(rounded(6, 6, 130, 76, 4), [0.3, 0.015, 250]),
		...[0, 1, 2, 3].map((row) => area(round(15, 20 + row * 16, 3.5, 10), row === 2 ? GREEN : GREY)),
		area(rounded(28, 40, 46, 34, 3), GREY),
		area(rounded(80, 40, 46, 34, 3), GREY),
		area(rect(28, 18, 98, 9), GREY),
		...(percent === null ? [] : [area(rect(28, 18, 0.98 * percent, 9), GREEN)]),
	];
}
