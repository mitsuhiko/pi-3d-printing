// A printer's loaded filaments as its view lists them, without a page or a printer.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Tray } from "../src/contract.ts";
import { bySource, percentLeft } from "../src/filaments.ts";

const tray = (slot: string, remain: number, material = "PLA"): Tray => ({
	slot,
	color: material === "" ? "" : "#FF0000",
	material,
	name: "",
	profile: "",
	remain,
});

test("the external spool stands apart from the AMS's places", () => {
	const [a1, a2, external] = [tray("A1", 80), tray("A2", 0, ""), tray("Ext", 0)];
	assert.deepEqual(bySource([a1, a2, external]), { ams: [a1, a2], external });
	assert.deepEqual(bySource([a1]), { ams: [a1] });
	assert.deepEqual(bySource([]), { ams: [] });
});

test("an external spool's 0 percent says nothing, an AMS place's does", () => {
	assert.equal(percentLeft(tray("Ext", 0)), null);
	assert.equal(percentLeft(tray("Ext", 40)), 40);
	assert.equal(percentLeft(tray("A1", 0)), 0);
	assert.equal(percentLeft(tray("A1", -1)), null);
	assert.equal(percentLeft(tray("A2", 0, "")), null);
});
