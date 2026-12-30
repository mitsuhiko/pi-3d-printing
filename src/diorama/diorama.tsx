// A printer drawn in the 3D Printers view (drawings.ts has those there are), after the workbench diorama of
// https://github.com/selop/raspberry-pi5-pi-roam: drag it sideways to turn it, and read on the labels what the
// printer does right now. The picture is decoration; what it says is on the labels as text, and what one can
// do with the printer stands around it.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	Fragment,
	memo,
	type PointerEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { ProjectPrinter } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./diorama.module.css";
import type { Drawing, Look, Part } from "./kit.ts";
import { type Layout, layout, lead, NARROWEST } from "./layout.ts";
import { type Place, type Readings, readingsOf } from "./readings.ts";
import { closeUp, type Flat, paint, type Vec } from "./solids.ts";

const YAW = 0.3;

/** `printer` as its model's `drawing`: live for one this Pi owns, a still drawing for a profile alone. */
export function Diorama({ printer, drawing }: { readonly printer: ProjectPrinter; readonly drawing: Drawing }) {
	const { t } = useMessages(messages);
	const [yaw, setYaw] = useState(YAW);
	const bench = useRef<HTMLElement>(null);
	const width = useWidth(bench);
	const compact = width < NARROWEST;
	const [pointed, point] = usePointed();
	const readings = readingsOf(printer.status);
	const look = useSame<Look>({
		percent: readings.percent,
		light: readings.light,
		camera: readings.camera,
		ams: drawnAms(readings.ams),
		external: printer.owned ? readings.external : { kind: "empty" },
	});
	const composed = useMemo(() => layout(drawing, look, width), [drawing, look, width]);
	const parts = drawing.parts(look);
	const over = parts.find((part) => part === pointed);
	return (
		<section
			aria-label={t("drawing", printer.name)}
			className={styles.bench}
			data-compact={compact ? "" : undefined}
			data-over={over}
			data-drawing={drawing.model}
			onPointerLeave={({ pointerType }) => {
				if (pointerType !== "touch") point(undefined);
			}}
			onPointerOver={({ pointerType, target }) => {
				// While it is turned the picture holds the pointer, and nothing of it is pointed at.
				if (pointerType !== "touch") point(partAt(target, parts));
			}}
			onPointerUp={({ pointerType, target }) => {
				// A tap: a finger that scrolls ends in a cancel, and one that turned the picture on the picture itself.
				if (pointerType !== "touch") return;
				const part = partAt(target, parts);
				point(part === over ? undefined : part);
			}}
			ref={bench}
		>
			<span className={styles.turns}>
				<Scene
					compact={compact}
					composed={composed}
					drawing={drawing}
					look={look}
					onYaw={setYaw}
					unknown={printer.owned && readings.state === null}
					yaw={yaw}
				/>
			</span>
			<ul className={styles.labels}>
				{parts.map((part) => (
					<li
						className={styles.place}
						data-part={part}
						key={part}
						style={compact ? undefined : place(composed, part)}
					>
						<div className={styles.label}>
							<span className={styles.title}>
								{t(part === "toolhead" && drawing.manyNozzles ? "toolhead" : TITLES[part])}
							</span>
							{printer.owned ? (
								<span className={styles.state}>
									<State light={drawing.light} part={part} printer={printer} readings={readings} />
								</span>
							) : null}
						</div>
					</li>
				))}
			</ul>
		</section>
	);
}

const TITLES = {
	screen: "touchscreen",
	toolhead: "nozzle",
	plate: "bed",
	chamber: "chamber",
	camera: "camera",
	ams: "ams",
	external: "externalSpool",
} as const satisfies Record<Part, string>;

/** The AMS that is drawn: the first, but the H3C's own with its nine places before one connected to it. */
function drawnAms(units: readonly (readonly Place[])[]): readonly Place[] | null {
	return units.find((places) => places.length > 4) ?? units[0] ?? null;
}

function place({ width, height, places }: Layout, part: Part) {
	const [[across, down], [x, y]] = places[part]!;
	return {
		left: `${(x / width) * 100}%`,
		top: `${(y / height) * 100}%`,
		translate: `${-across * 100}% ${-down * 100}%`,
	};
}

/** The labelled part that `target`, a label or something in the picture, belongs to. */
function partAt(target: EventTarget, parts: readonly Part[]): Part | undefined {
	const named = target instanceof Element ? target.closest("[data-part]")?.getAttribute("data-part") : undefined;
	return parts.find((part) => part === named);
}

/** The part pointed at, once the pointer has rested on it: what it only passes on its way doesn't flash up. */
function usePointed(): readonly [Part | undefined, (part: Part | undefined) => void] {
	const [pointed, setPointed] = useState<Part>();
	const next = useRef(pointed);
	const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(rest.current), []);
	const point = (part: Part | undefined) => {
		if (part === next.current) return;
		next.current = part;
		clearTimeout(rest.current);
		rest.current = setTimeout(() => setPointed(part), 60);
	};
	return [pointed, point];
}

/** What a part does right now, in a few words. */
function State({
	light: lightAt,
	part,
	printer: { status },
	readings,
}: {
	readonly light: Drawing["light"];
	readonly part: Part;
	readonly printer: ProjectPrinter;
	readonly readings: Readings;
}): ReactNode {
	const { t } = useMessages(messages);
	const { state, percent, layers, chamber, light, camera, ams, external, filament } = readings;
	if (state === null) {
		if (part !== "screen" || status.link === "online") return t("unknown");
		return t(status.link);
	}
	switch (part) {
		case "screen":
			return (
				<>
					<span>{[t("state", state), ...(percent === null ? [] : [`${percent}%`])].join(" · ")}</span>
					{layers === null ? null : <span>{t("layer", ...layers)}</span>}
				</>
			);
		case "toolhead":
		case "plate": {
			const heat = part === "plate" ? readings.bed : readings.nozzle;
			return heat === null ? t("unknown") : t("degrees", heat.now, heat.target);
		}
		case "chamber":
			return (
				<>
					<span>{chamber === null ? t("unknown") : t("degrees", chamber, 0)}</span>
					<span>{t(light === true ? "lightOn" : "lightOff")}</span>
				</>
			);
		case "camera":
			if (lightAt === "chamber") return t(camera === true ? "liveViewOn" : "liveViewOff");
			return (
				<>
					{camera === true ? <span>{t("liveViewOn")}</span> : null}
					<span>{t(light === true ? "lightOn" : "lightOff")}</span>
				</>
			);
		case "ams": {
			const places = ams.flat();
			return (
				<>
					{ams.length > 1 ? <span>{t("amsUnits", ams.length)}</span> : null}
					<span>{t("loaded", places.filter(({ kind }) => kind === "loaded").length, places.length)}</span>
				</>
			);
		}
		case "external":
			return (
				<span className={styles.filament}>
					{external.kind === "empty" ? t("empty") : filament || t("unnamedSpool")}
				</span>
			);
	}
}

/** `value` as long as it says the same: a status comes about every second, mostly with nothing new to draw. */
function useSame<T>(value: T): T {
	const last = useRef(value);
	if (JSON.stringify(last.current) !== JSON.stringify(value)) last.current = value;
	return last.current;
}

/** How wide `element` is, in units of 1/16 rem; known before the first paint. */
function useWidth(element: RefObject<HTMLElement | null>): number {
	const [width, setWidth] = useState(640);
	useLayoutEffect(() => {
		const box = element.current;
		if (box === null) return;
		const measure = () => {
			const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
			setWidth(Math.max(1, Math.round((box.clientWidth / rem) * 16)));
		};
		measure();
		const watch = new ResizeObserver(measure);
		watch.observe(box);
		return () => watch.disconnect();
	}, [element]);
	return width;
}

/** A press on the picture: where it began, and the turn it began with once it turns. */
type Drag = { readonly x: number; readonly y: number; readonly yaw: number; turns: boolean };

type SceneProps = {
	/** The labels stand under it: the printer alone, as large as fits. */
	readonly compact: boolean;
	readonly composed: Layout;
	readonly drawing: Drawing;
	readonly look: Look;
	readonly yaw: number;
	/** Nothing is known of the printer right now: a grey shadow of it. */
	readonly unknown: boolean;
	readonly onYaw: (yaw: number) => void;
};

/** The picture: drag it sideways to turn it; up and down scrolls the page. */
const Scene = memo(function Scene({ compact, composed, drawing, look, yaw, unknown, onYaw }: SceneProps) {
	const seen = useMemo(() => composed.seen(yaw), [composed, yaw]);
	const solids = useMemo(() => drawing.scene(look), [drawing, look]);
	const painted = useMemo(() => paint(solids, seen), [solids, seen]);
	const [from, to] = drawing.turn;
	const frame = useMemo(() => {
		if (!compact) return [0, 0, composed.width, composed.height];
		// Close around it however it is turned, so that turning it doesn't change its size.
		const views = [0, 0.25, 0.5, 0.75, 1].map((at) => composed.seen(from + (to - from) * at));
		const { x, y, width, height } = closeUp(solids, views);
		return [x - 4, y - 4, width + 8, height + 8];
	}, [compact, composed, solids, from, to]);
	const drag = useRef<Drag>(undefined);
	const move = (event: PointerEvent<SVGSVGElement>) => {
		const pressed = drag.current;
		if (pressed === undefined) return;
		const across = event.clientX - pressed.x;
		if (!pressed.turns) {
			if (Math.abs(across) < 5 || Math.abs(across) < Math.abs(event.clientY - pressed.y)) return;
			event.currentTarget.setPointerCapture(event.pointerId);
			pressed.turns = true;
		}
		onYaw(Math.min(to, Math.max(from, pressed.yaw + across / 260)));
	};
	const end = () => {
		drag.current = undefined;
	};
	const points = drawing.anchors(look);
	return (
		<svg
			aria-hidden="true"
			className={styles.scene}
			data-unknown={unknown ? "" : undefined}
			onPointerCancel={end}
			onPointerDown={(event) => {
				if (event.button === 0) drag.current = { x: event.clientX, y: event.clientY, yaw, turns: false };
			}}
			onPointerLeave={end}
			onPointerMove={move}
			onPointerUp={end}
			viewBox={frame.map((each) => each.toFixed(1)).join(" ")}
		>
			<Floor center={drawing.center(look)} project={seen.project} />
			<g className={styles.printer}>
				{painted.map(({ id, part, shapes }) => (
					<g data-part={part} key={id}>
						{shapes.map((shape, at) =>
							shape.kind === "path" ? (
								<path
									// Its fill is its color, for the page to mix (diorama.module.css).
									color={shape.fill}
									d={shape.d}
									// biome-ignore lint/suspicious/noArrayIndexKey: a solid's faces hold no state
									key={at}
									opacity={shape.opacity === 1 ? undefined : shape.opacity}
									stroke={shape.stroke === shape.fill ? "currentColor" : shape.stroke}
									strokeWidth={shape.width}
								/>
							) : (
								// biome-ignore lint/suspicious/noArrayIndexKey: a solid's words hold no state
								<text color={shape.fill} fontSize={shape.size} key={at} transform={shape.matrix}>
									{shape.text}
								</text>
							),
						)}
					</g>
				))}
			</g>
			{compact
				? null
				: drawing.parts(look).map((part) => {
						const d = lead(seen.project(points[part]!), ...composed.places[part]!);
						return (
							<Fragment key={part}>
								<path className={`${styles.lead} ${styles.under}`} d={d} data-part={part} />
								<path className={styles.lead} d={d} data-part={part} />
							</Fragment>
						);
					})}
		</svg>
	);
});

/** The floor it stands on, fading out: a grid every 100 mm. */
function Floor({ project, center }: { readonly project: (point: Vec) => Flat; readonly center: Vec }) {
	const id = useId();
	const line = (from: Vec, to: Vec): string => `M${project(from).join(" ")}L${project(to).join(" ")}`;
	const [low, high] = [-500, 900];
	const steps = Array.from({ length: 15 }, (_, at) => low + at * 100);
	const [cx, cy] = project([center[0], center[1], 0]);
	return (
		<g className={styles.floor}>
			<radialGradient id={`${id}fade`}>
				<stop offset="0.4" stopColor="#fff" />
				<stop offset="1" stopColor="#fff" stopOpacity="0" />
			</radialGradient>
			<mask height="1200" id={`${id}mask`} maskUnits="userSpaceOnUse" width="1600" x="-400" y="-400">
				<ellipse cx={cx} cy={cy} fill={`url(#${id}fade)`} rx="310" ry="170" />
			</mask>
			<path
				d={steps.map((at) => line([at, low, 0], [at, high, 0]) + line([low, at, 0], [high, at, 0])).join("")}
				mask={`url(#${id}mask)`}
			/>
		</g>
	);
}
