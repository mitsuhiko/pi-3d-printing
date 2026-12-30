// A small MQTT 3.1.1 client over TLS, enough for a Bambu printer's local broker: connect with a user and password,
// subscribe, publish at QoS 0, keep alive with pings, reconnect after a drop. No dependency: the `mqtt` package pulls
// optional native modules the plugin build can't resolve.

import { EventEmitter } from "node:events";
import tls from "node:tls";

export type MqttOptions = {
	readonly host: string;
	readonly port: number;
	readonly username: string;
	readonly password: string;
	readonly clientId: string;
	readonly keepAlive?: number;
	readonly reconnectMs?: number;
};

function encodeLength(length: number): Buffer {
	const bytes: number[] = [];
	do {
		let byte = length % 128;
		length = Math.floor(length / 128);
		if (length > 0) byte |= 0x80;
		bytes.push(byte);
	} while (length > 0);
	return Buffer.from(bytes);
}

function str(text: string): Buffer {
	const body = Buffer.from(text, "utf8");
	const head = Buffer.alloc(2);
	head.writeUInt16BE(body.length);
	return Buffer.concat([head, body]);
}

function packet(type: number, flags: number, body: Buffer): Buffer {
	return Buffer.concat([Buffer.from([(type << 4) | flags]), encodeLength(body.length), body]);
}

/** Emits `connect`, `message` (topic, payload), `error` (Error), `close`. */
export class MqttClient extends EventEmitter {
	readonly #options: MqttOptions;
	#socket: tls.TLSSocket | undefined;
	#buffer = Buffer.alloc(0);
	#ping: ReturnType<typeof setInterval> | undefined;
	#retry: ReturnType<typeof setTimeout> | undefined;
	#ended = false;
	#packetId = 1;
	#subscriptions: string[] = [];
	connected = false;

	constructor(options: MqttOptions) {
		super();
		this.#options = options;
		this.#open();
	}

	#open(): void {
		const { host, port } = this.#options;
		// No TLS 1.3: ha-bambulab reports that a P2S with firmware 01.02.00.00 never answers its ClientHello and hangs
		// (not reproduced here). It caps all of Bambu's printers at 1.2, so none should need more.
		const socket = tls.connect({
			host,
			port,
			rejectUnauthorized: false,
			maxVersion: "TLSv1.2",
			timeout: 15_000,
		});
		this.#socket = socket;
		socket.on("secureConnect", () => socket.write(this.#connectPacket()));
		socket.on("data", (data) => this.#read(data));
		socket.on("timeout", () => socket.destroy(new Error("connection timed out")));
		socket.on("error", (error) => this.emit("error", error));
		socket.on("close", () => {
			this.connected = false;
			if (this.#ping !== undefined) clearInterval(this.#ping);
			this.#ping = undefined;
			this.emit("close");
			if (!this.#ended) this.#retry = setTimeout(() => this.#open(), this.#options.reconnectMs ?? 10_000);
		});
	}

	#connectPacket(): Buffer {
		const { username, password, clientId } = this.#options;
		const keepAlive = Buffer.alloc(2);
		keepAlive.writeUInt16BE(this.#options.keepAlive ?? 30);
		const variable = Buffer.concat([str("MQTT"), Buffer.from([4, 0b11000010]), keepAlive]);
		return packet(1, 0, Buffer.concat([variable, str(clientId), str(username), str(password)]));
	}

	#read(data: Buffer): void {
		this.#buffer = Buffer.concat([this.#buffer, data]);
		for (;;) {
			if (this.#buffer.length < 2) return;
			let length = 0;
			let multiplier = 1;
			let offset = 1;
			let byte: number;
			do {
				if (offset >= this.#buffer.length) return;
				byte = this.#buffer[offset++]!;
				length += (byte & 0x7f) * multiplier;
				multiplier *= 128;
			} while ((byte & 0x80) !== 0);
			if (this.#buffer.length < offset + length) return;
			const header = this.#buffer[0]!;
			const body = this.#buffer.subarray(offset, offset + length);
			this.#buffer = this.#buffer.subarray(offset + length);
			this.#handle(header >> 4, header & 0x0f, Buffer.from(body));
		}
	}

	#handle(type: number, flags: number, body: Buffer): void {
		if (type === 2) {
			// CONNACK
			const code = body[1] ?? 255;
			if (code !== 0) {
				this.emit(
					"error",
					new Error(code === 4 || code === 5 ? "the printer refused the access code" : `refused (${code})`),
				);
				this.#socket?.destroy();
				return;
			}
			this.connected = true;
			this.#ping = setInterval(
				() => this.#socket?.write(Buffer.from([0xc0, 0])),
				((this.#options.keepAlive ?? 30) * 1000) / 2,
			);
			for (const topic of this.#subscriptions) this.#subscribe(topic);
			this.emit("connect");
		} else if (type === 3) {
			// PUBLISH
			const topicLength = body.readUInt16BE(0);
			const topic = body.subarray(2, 2 + topicLength).toString("utf8");
			const qos = (flags >> 1) & 3;
			const start = 2 + topicLength + (qos > 0 ? 2 : 0);
			this.emit("message", topic, body.subarray(start));
		}
	}

	#subscribe(topic: string): void {
		const id = Buffer.alloc(2);
		id.writeUInt16BE(this.#packetId++ & 0xffff || 1);
		this.#socket?.write(packet(8, 2, Buffer.concat([id, str(topic), Buffer.from([0])])));
	}

	subscribe(topic: string): void {
		this.#subscriptions.push(topic);
		if (this.connected) this.#subscribe(topic);
	}

	publish(topic: string, message: string): void {
		if (!this.connected) return;
		this.#socket?.write(packet(3, 0, Buffer.concat([str(topic), Buffer.from(message, "utf8")])));
	}

	end(): void {
		this.#ended = true;
		if (this.#retry !== undefined) clearTimeout(this.#retry);
		if (this.#ping !== undefined) clearInterval(this.#ping);
		if (this.connected) this.#socket?.write(Buffer.from([0xe0, 0]));
		this.#socket?.destroy();
	}
}
