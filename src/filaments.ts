// A printer's loaded filaments as its view lists them: the AMS's places, and the external spool apart from them.

import type { Tray } from "./contract.ts";

/** The slot of the external spool. */
const EXTERNAL = "Ext";

export function bySource(trays: readonly Tray[]): { readonly ams: readonly Tray[]; readonly external?: Tray } {
	const external = trays.find((tray) => tray.slot === EXTERNAL);
	return { ams: trays.filter((tray) => tray.slot !== EXTERNAL), ...(external ? { external } : {}) };
}

/** Percent left of a loaded filament, `null` unknown: for an external spool it can't measure a P2S reports 0. */
export function percentLeft({ slot, material, remain }: Tray): number | null {
	if (material === "" || remain < 0) return null;
	return slot === EXTERNAL && remain === 0 ? null : remain;
}
