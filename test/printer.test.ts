// What a printer says of itself, without a printer or Bambu Studio: its model, its report as a status, its connection.

import assert from "node:assert/strict";
import dgram from "node:dgram";
import { EventEmitter, once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import net, { type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { BACKGROUND_CONTEXT, until } from "@earendil-works/pi-roam/v1";
import { kindServer } from "@earendil-works/pi-roam/v1/testing";
import { WorkshopKind } from "../src/contract.ts";
import { MqttClient } from "../src/mqtt.ts";

// A home of the test's own before the plugin's paths are read: never the printers and access codes of this computer.
const home = await mkdtemp(path.join(tmpdir(), "printing-test-"));
process.env.HOME = home;
after(() => rm(home, { recursive: true, force: true }));
const { listen, modelOf, OFFLINE, Printers, statusOf } = await import("../src/printer.ts");
const { DATA_DIR } = await import("../src/paths.ts");

const P2S = "22E00A000000000";

test("a P2S is recognised by the code it announces", () => {
	assert.equal(modelOf("", "N7"), "P2S");
});

test("saved printers come up with the model of their serial, else with the saved one", async () => {
	assert.ok(DATA_DIR.startsWith(home));
	const saved = [
		["22E00A000000000", ""],
		["22E00A000000001", "N7"],
		["31B00A000000000", "O1C2"],
		["99900A000000000", "H3C"],
	].map(([serial, model]) => ({ host: "127.0.0.1", serial, name: "", model }));
	await mkdir(DATA_DIR, { recursive: true });
	await writeFile(path.join(DATA_DIR, "printers.json"), JSON.stringify({ printers: saved }));
	const { default: server } = await import("../src/server.ts");
	const root = path.join(import.meta.dirname, "..");
	const pi = await kindServer({ name: "mitsuhiko.printing", root, server }, WorkshopKind, BACKGROUND_CONTEXT);
	try {
		const { owned } = await pi.host.get(Printers, {}, BACKGROUND_CONTEXT);
		const { printers } = await until(owned, (o) => o.loaded, BACKGROUND_CONTEXT);
		assert.deepEqual(
			printers.map((p) => p.config.model),
			["P2S", "P2S", "H2C", "H3C"],
		);
	} finally {
		await pi.close();
	}
});

test("a printer's model is what its serial names, else what it announces, else what was known", () => {
	assert.equal(modelOf("31B00A000000000", "O1C2"), "H2C");
	assert.equal(modelOf("03W00A000000000", "C13"), "X1E");
	assert.equal(modelOf("00M00A000000000", "BL-P001"), "X1C");
	assert.equal(modelOf("00M00A000000000", "3DPrinter-X1-Carbon"), "X1C");
	assert.equal(modelOf("00W00A000000000", "BL-P002"), "X1");
	assert.equal(modelOf(P2S, ""), "P2S");
	assert.equal(modelOf(P2S, undefined, ""), "P2S");
	assert.equal(modelOf("99900A000000000", "N7", "A1 mini"), "P2S");
	assert.equal(modelOf("99900A000000000", undefined, "A1 mini"), "A1 mini");
	assert.equal(modelOf("99900A000000000", ""), "");
});

test("found printers are listed with the model of their serial, else with the announced one", async (t) => {
	// A socket of the test's own: nothing is bound or heard on the network.
	const socket = Object.assign(new EventEmitter(), {
		bind: (_port: number, bound: () => void) => bound(),
		close() {},
	});
	t.mock.method(dgram, "createSocket", () => socket);
	const found = listen(0);
	for (const [serial, code] of [
		["31B00A000000000", "O1C2"],
		["99900A000000000", "N7"],
		["99900A000000001", "new"],
	]) {
		const text = `NOTIFY * HTTP/1.1\r\nLocation: 127.0.0.1\r\nUSN: ${serial}\r\nDevModel.bambu.com: ${code}\r\n\r\n`;
		socket.emit("message", Buffer.from(text), { address: "127.0.0.1" });
	}
	assert.deepEqual(
		(await found).map((one) => one.model),
		["H2C", "P2S", "new"],
	);
});

test("the external spool comes from vt_tray or a single vir_slot, once, and only when loaded", () => {
	const spool = { id: "255", tray_type: "PLA", tray_color: "F72323FF", tray_info_idx: "GFA07", remain: 0 };
	const ext = { slot: "Ext", color: "#F72323", material: "PLA", name: "", profile: "GFA07", remain: 0 };
	const trays = (raw: Record<string, unknown>) => statusOf(raw, OFFLINE).trays;
	assert.deepEqual(trays({ vir_slot: [spool] }), [ext]);
	assert.deepEqual(trays({ vt_tray: spool }), [ext]);
	assert.deepEqual(trays({ vt_tray: spool, vir_slot: [spool] }), [ext]);
	assert.deepEqual(trays({ vt_tray: { id: "255", tray_type: "" }, vir_slot: [spool] }), [ext]);
	assert.deepEqual(trays({ vir_slot: [{ id: "255", tray_type: "" }] }), []);
	assert.deepEqual(trays({ vir_slot: [] }), []);
	assert.deepEqual(trays({ vir_slot: [{ ...spool, id: "254" }, spool] }), []);
});

test("the chamber temperature comes from the old field or the new one, without its target", () => {
	const chamber = (raw: Record<string, unknown>) => statusOf(raw, OFFLINE).chamber;
	const ctc = (temp: number) => ({ device: { ctc: { info: { temp } } } });
	assert.equal(chamber({ chamber_temper: 28.46 }), 28.5);
	assert.equal(chamber(ctc(31)), 31);
	assert.equal(chamber(ctc((60 << 16) | 31)), 31);
	assert.equal(chamber({ chamber_temper: 28, ...ctc(31) }), 28);
	assert.equal(chamber({}), 0);
});

test("the connection to a printer doesn't offer TLS 1.3", async () => {
	const server = net.createServer().listen(0, "127.0.0.1");
	await once(server, "listening");
	const { port } = server.address() as AddressInfo;
	const client = new MqttClient({ host: "127.0.0.1", port, username: "", password: "", clientId: "" });
	client.on("error", () => {});
	try {
		const [socket] = (await once(server, "connection")) as [net.Socket];
		const [hello] = (await once(socket, "data")) as [Buffer];
		assert.equal(hello[0], 22, "a TLS handshake");
		// The extension supported_versions (43) with 1.3 (0x0304) first in its list: only a client offering 1.3 sends it.
		assert.equal(hello.toString("hex").search(/002b00..(..)0304/), -1);
	} finally {
		client.end();
		server.close();
	}
});
