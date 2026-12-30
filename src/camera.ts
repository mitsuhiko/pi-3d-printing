// The printer's camera, kept in memory as its newest JPEG frame. Bambu printers have two kinds:
// - An RTSPS stream (X1, H2, H3: LAN Only Liveview on the printer, port 322, user `bblp` and the access code), read by
//   ffmpeg into JPEG frames, two a second at 1024 px wide.
// - JPEG frames over TLS on port 6000 (A1, A1 mini, P1P, P1S): an 80-byte login (user `bblp` and the access code),
//   then each frame as a 16-byte header (its length, little-endian, first) and the JPEG. No ffmpeg needed.
// The camera runs only while someone asks for frames: it stops after `IDLE_MS` without a request.

import { type ChildProcess, spawn } from "node:child_process";
import tls from "node:tls";
import { programEnv } from "./platform.ts";

/** Where a printer's camera is: its RTSPS stream's address with its credentials, or the host of its JPEG stream. */
export type CameraSource =
	| { readonly kind: "rtsp"; readonly url: string }
	| { readonly kind: "jpeg"; readonly host: string; readonly code: string };

const JPEG_PORT = 6000;
/** The largest frame the JPEG stream may announce; anything bigger means the stream is out of step. */
const MAX_FRAME = 4 * 1024 * 1024;
/** How long the JPEG stream may stay quiet before it counts as dropped (the printer left the network). */
const QUIET_MS = 20_000;
/** How long to wait before connecting again after a stream ended without a picture. */
const RETRY_MS = 5_000;

/** A running camera stream: stopped with `stop`. */
type Running = { stop(): void };

const IDLE_MS = 20_000;
/** How long a stream may run without a frame before the camera says the printer sends no video. */
const SILENT_MS = 15_000;
const SILENT: Record<CameraSource["kind"], string> = {
	rtsp:
		"The printer accepts the camera stream but sends no video. Turn LAN Only Liveview off and on on its screen, " +
		"or restart it after the print",
	jpeg: "The printer accepts the camera connection but sends no pictures. Restart it after the print",
};
const REFUSED = "The printer closed the camera connection without a picture: check its access code";

export type Frame = { readonly jpeg: Buffer; readonly at: number };

const isJpeg = (b: Buffer) =>
	b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;

export class Camera {
	#source: CameraSource | undefined;
	#key = "";
	#process: Running | undefined;
	#started = 0;
	#silent: ReturnType<typeof setTimeout> | undefined;
	/** No new stream before this time (after one ended without a picture). */
	#retryAt = 0;
	#frame: Frame | undefined;
	#asked = 0;
	#idle: ReturnType<typeof setInterval> | undefined;
	#problem = "";
	/** The requests waiting for a frame: each answered with the newest frame if it is newer than theirs. */
	#waiting: { readonly newerThan: number; readonly done: (frame: Frame | undefined) => void }[] = [];

	/** Where the camera is; `undefined` while the printer streams none. */
	set(source: CameraSource | undefined): void {
		const key = source === undefined ? "" : JSON.stringify(source);
		if (key === this.#key) return;
		this.#key = key;
		this.#source = source;
		this.#retryAt = 0;
		this.#problem = "";
		this.stop();
	}

	get problem(): string {
		return this.#problem;
	}

	/** The newest frame if it is newer than `newerThan` (starting the stream when it isn't running), waiting up to
	 * `waitMs` for one; `undefined`: none (`problem` says why, if it knows). */
	async frame(newerThan: number, waitMs = 8_000): Promise<Frame | undefined> {
		this.#asked = Date.now();
		if (this.#source === undefined) return undefined;
		this.#start();
		const newer = () => (this.#frame !== undefined && this.#frame.at > newerThan ? this.#frame : undefined);
		if (newer() !== undefined || this.#process === undefined) return newer();
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.#waiting = this.#waiting.filter((one) => one !== waiting);
				resolve(newer());
			}, waitMs);
			const waiting = {
				newerThan,
				done: (frame: Frame | undefined) => {
					clearTimeout(timer);
					resolve(frame);
				},
			};
			this.#waiting.push(waiting);
		});
	}

	#start(): void {
		const source = this.#source;
		if (this.#process !== undefined || source === undefined || Date.now() < this.#retryAt) return;
		const started = Date.now();
		this.#started = started;
		const running = source.kind === "rtsp" ? this.#rtsp(source.url) : this.#jpeg(source);
		this.#process = running;
		clearTimeout(this.#silent);
		this.#silent = setTimeout(() => {
			if (this.#process === running && (this.#frame === undefined || this.#frame.at < started))
				this.#problem = SILENT[source.kind];
		}, SILENT_MS);
		this.#silent.unref?.();
		this.#idle ??= setInterval(() => {
			if (Date.now() - this.#asked > IDLE_MS) this.stop();
		}, 5_000);
	}

	/** A new frame: kept, and handed to those waiting for one. */
	#got(running: Running, jpeg: Buffer): void {
		if (this.#process !== running) return;
		const frame = { jpeg, at: Date.now() };
		this.#frame = frame;
		this.#problem = "";
		this.#answer();
	}

	/** Answers those waiting: with the newest frame if it is newer than theirs, else with none. */
	#answer(): void {
		const waiting = this.#waiting;
		this.#waiting = [];
		const frame = this.#frame;
		for (const one of waiting) one.done(frame !== undefined && frame.at > one.newerThan ? frame : undefined);
	}

	/** Stream `running` ended (`problem`: why, `""` unknown); one that gave no picture is not tried again at once. */
	#ended(running: Running, problem: string): void {
		if (this.#process !== running) return;
		this.#process = undefined;
		clearTimeout(this.#silent);
		const pictured = this.#frame !== undefined && this.#frame.at >= this.#started;
		if (problem !== "") this.#problem = problem;
		if (!pictured) this.#retryAt = Date.now() + RETRY_MS;
		this.#answer();
	}

	/** The RTSPS stream, read by ffmpeg. */
	#rtsp(url: string): Running {
		const child: ChildProcess = spawn(
			"ffmpeg",
			[
				"-hide_banner",
				"-loglevel",
				"error",
				"-tls_verify",
				"0",
				"-rtsp_transport",
				"tcp",
				"-i",
				url,
				"-vf",
				"fps=2,scale=1024:-2",
				"-q:v",
				"6",
				"-f",
				"image2pipe",
				"-vcodec",
				"mjpeg",
				"-",
			],
			{ env: programEnv(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
		);
		const running: Running = { stop: () => child.kill("SIGKILL") };
		let buffer = Buffer.alloc(0);
		child.stdout?.on("data", (data: Buffer) => {
			buffer = Buffer.concat([buffer, data]);
			for (;;) {
				const start = buffer.indexOf(Buffer.from([0xff, 0xd8]));
				if (start < 0) {
					buffer = Buffer.alloc(0);
					return;
				}
				const end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
				if (end < 0) {
					if (start > 0) buffer = buffer.subarray(start);
					return;
				}
				const jpeg = Buffer.from(buffer.subarray(start, end + 2));
				buffer = buffer.subarray(end + 2);
				this.#got(running, jpeg);
			}
		});
		let errors = "";
		child.stderr?.on("data", (data: Buffer) => {
			errors = (errors + data.toString("utf8")).slice(-2000);
		});
		child.on("error", (error) => this.#ended(running, error.message));
		child.on("exit", () => this.#ended(running, errors.replaceAll(url, "<camera>").trim().split("\n").pop() ?? ""));
		return running;
	}

	/** The JPEG stream on port 6000. */
	#jpeg(source: { readonly host: string; readonly code: string }): Running {
		const login = Buffer.alloc(80);
		login.writeUInt32LE(0x40, 0);
		login.writeUInt32LE(0x3000, 4);
		login.write("bblp", 16, 32, "ascii");
		login.write(source.code, 48, 32, "ascii");
		// The printer's certificate is its own, signed by no authority a computer knows.
		const socket = tls.connect({ host: source.host, port: JPEG_PORT, rejectUnauthorized: false }, () =>
			socket.write(login),
		);
		let problem = "";
		const fail = (why: string) => {
			problem = why;
			socket.destroy();
		};
		const running: Running = { stop: () => socket.destroy() };
		socket.setTimeout(QUIET_MS, () => fail("The camera stopped sending pictures"));
		// The data so far, kept as chunks and joined only when a header or a whole frame is there.
		let chunks: Buffer[] = [];
		let length = 0;
		let size: number | undefined;
		const joined = () => {
			if (chunks.length > 1) chunks = [Buffer.concat(chunks, length)];
			return chunks[0] ?? Buffer.alloc(0);
		};
		socket.on("data", (data: Buffer) => {
			chunks.push(data);
			length += data.length;
			for (;;) {
				if (size === undefined) {
					if (length < 16) return;
					size = joined().readUInt32LE(0);
					if (size === 0 || size > MAX_FRAME) return fail("The camera sent a frame that is no picture");
				}
				if (length < 16 + size) return;
				const all = joined();
				const jpeg = Buffer.from(all.subarray(16, 16 + size));
				const rest = all.subarray(16 + size);
				chunks = rest.length > 0 ? [rest] : [];
				length = rest.length;
				size = undefined;
				// A frame that is no JPEG means the stream is out of step: connect again.
				if (!isJpeg(jpeg)) return fail("The camera sent a frame that is no picture");
				this.#got(running, jpeg);
			}
		});
		socket.on("error", (error: Error) => {
			problem ||= `camera: ${error.message}`;
		});
		socket.on("close", () => {
			const pictured = this.#frame !== undefined && this.#frame.at >= this.#started;
			this.#ended(running, problem || (pictured ? "" : REFUSED));
		});
		return running;
	}

	stop(): void {
		if (this.#idle !== undefined) clearInterval(this.#idle);
		this.#idle = undefined;
		clearTimeout(this.#silent);
		this.#process?.stop();
		this.#process = undefined;
		this.#answer();
	}
}
