// The printers that are drawn. Another one is a file with its `Drawing`, and a line here.

import type { ProjectPrinter } from "../contract.ts";
import { A1 } from "./a1.ts";
import { A1_MINI } from "./a1-mini.ts";
import { H3C } from "./h3c.ts";
import type { Drawing } from "./kit.ts";
import { P2S } from "./p2s.ts";

export const DRAWINGS: readonly Drawing[] = [P2S, H3C, A1, A1_MINI];

/** The drawing of `printer`, if there is one: by its model, or where none is known (added by hand, a profile alone) by
 * its profile, `Bambu Lab A1 mini 0.4 nozzle`. */
export function drawingOf({ model, machine }: Pick<ProjectPrinter, "model" | "machine">): Drawing | undefined {
	const name = model || /^Bambu Lab (.+?)(?: \d\S* nozzle)?$/.exec(machine)?.[1];
	return DRAWINGS.find((drawing) => drawing.model === name);
}
