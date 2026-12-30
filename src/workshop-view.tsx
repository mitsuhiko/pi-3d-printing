// The workshop's view: a project's printers. Each printer this Pi owns with its live status (state, job and progress,
// temperatures, the camera, the loaded filaments); a profile alone with its build volume. Whoever may set them up adds
// printers (one this Pi owns, one found on the network, or a profile for a printer elsewhere), renames them, changes
// their profiles and removes them.

import { Button, Text } from "@earendil-works/elanor-react";
import { ErrorLine, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useState } from "react";
import {
	CameraShown,
	type FoundPrinter,
	type PrinterProfile,
	type ProjectPrinter,
	type WorkshopKind,
} from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./printing.module.css";

export const WORKSHOP_READ = ["printers"] as const;

type Props = ThingViewProps<typeof WorkshopKind, typeof WORKSHOP_READ>;
type Held = Props["held"];

export function WorkshopScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const { printers } = held.data;
	const [adding, setAdding] = useState(false);
	const edit = held.can.edit;
	return (
		<div className={styles.workshop}>
			<div className={styles.printerHead}>
				<h2>{t("printers")}</h2>
				{edit !== undefined ? (
					<Button density="compact" hierarchy="secondary" onClick={() => setAdding(!adding)}>
						{t("addPrinter")}
					</Button>
				) : null}
			</div>
			{printers.length === 0 ? <Text className={styles.muted}>{t("noPrinter")}</Text> : null}
			{adding || (printers.length === 0 && edit !== undefined) ? (
				<AddPrinter held={held} onDone={() => setAdding(false)} />
			) : null}
			{printers.map((printer) => (
				<PrinterCard key={printer.id} held={held} printer={printer} />
			))}
		</div>
	);
}

/** One printer of the project. */
function PrinterCard({ held, printer }: { readonly held: Held; readonly printer: ProjectPrinter }) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	const refresh = useAction(held);
	const lightAction = useAction(held);
	const [cameraShown, setCameraShown] = usePreference(CameraShown);
	const cameraAction = useAction(held);
	const read = held.can.read;
	const { status } = printer;
	const link = status.link === "online" ? t("online") : status.link === "connecting" ? t("connecting") : t("offline");
	const busy = status.state === "RUNNING" || status.state === "PREPARE" || status.state === "PAUSE";
	const volume =
		printer.volume.length === 3 ? t("volume", printer.volume[0], printer.volume[1], printer.volume[2]) : "";
	return (
		<section className={styles.printerCard}>
			<div className={styles.printerHead}>
				<div>
					<h3>{printer.name}</h3>
					<Text className={styles.muted}>
						{[printer.machine || t("noProfile"), volume].filter((one) => one !== "").join(" · ")}
					</Text>
					<Text className={styles.muted}>
						{printer.owned ? (
							<>
								{printer.host !== "" ? `${printer.host} · ` : ""}
								<span className={styles.link} data-link={status.link}>
									{link}
								</span>
								{status.problem !== "" ? ` · ${status.problem}` : ""}
							</>
						) : (
							t("profileOnly")
						)}
					</Text>
				</div>
				<div className={styles.row}>
					{printer.owned && read !== undefined ? (
						<Button
							density="compact"
							hierarchy="secondary"
							pending={refresh.pending}
							onClick={() => void refresh.run((ctx) => read.refresh({ printer: printer.id }, ctx))}
						>
							{t("refresh")}
						</Button>
					) : null}
					{printer.owned && held.can.light !== undefined && status.link === "online" ? (
						<Button
							density="compact"
							hierarchy={status.light ? "primary" : "secondary"}
							pending={lightAction.pending}
							onClick={() => {
								const light = held.can.light;
								if (light !== undefined)
									void lightAction.run((ctx) =>
										light.setLight({ printer: printer.id, on: !status.light }, ctx),
									);
							}}
						>
							{`${t("light")}: ${status.light ? t("on") : t("off")}`}
						</Button>
					) : null}
					{printer.owned && status.camera && read !== undefined && status.link === "online" ? (
						<Button
							density="compact"
							hierarchy={cameraShown ? "primary" : "secondary"}
							pending={cameraAction.pending}
							onClick={() => void cameraAction.run((ctx) => setCameraShown(!cameraShown, ctx))}
						>
							{`${t("camera")}: ${cameraShown ? t("on") : t("off")}`}
						</Button>
					) : null}
					{held.can.edit !== undefined ? (
						<Button density="compact" hierarchy="tertiary" onClick={() => setEditing(!editing)}>
							{t("change")}
						</Button>
					) : null}
				</div>
			</div>
			{editing ? <EditPrinter held={held} printer={printer} onDone={() => setEditing(false)} /> : null}
			{printer.owned && status.link === "online" && status.state !== "" ? (
				<div className={styles.job}>
					<div className={styles.jobHead}>
						<strong>{t("state", status.state)}</strong>
						{status.job !== "" ? <span>{status.job}</span> : null}
					</div>
					{busy || status.state === "FINISH" ? (
						<>
							<div className={styles.progress}>
								<div style={{ width: `${Math.max(0, Math.min(100, status.percent))}%` }} />
							</div>
							<Text className={styles.muted}>
								{t("progress", status.percent, status.layer, status.layers)}
								{busy && status.remaining > 0 ? ` · ${t("remaining", status.remaining)}` : ""}
							</Text>
						</>
					) : null}
					<div className={styles.temps}>
						<Temp label={t("nozzle")} now={status.nozzle} target={status.nozzleTarget} />
						<Temp label={t("bed")} now={status.bed} target={status.bedTarget} />
						{status.chamber > 0 ? <Temp label={t("chamber")} now={status.chamber} target={0} /> : null}
					</div>
				</div>
			) : null}
			{printer.owned && status.camera && cameraShown && read !== undefined ? (
				<CameraView held={held} printer={printer.id} />
			) : null}
			{status.trays.length > 0 ? (
				<div>
					<h4>{t("filaments")}</h4>
					<ul className={styles.trays}>
						{status.trays.map((tray) => (
							<li key={tray.slot}>
								<span
									className={styles.traySwatch}
									style={{ background: tray.color || "transparent" }}
									data-empty={tray.color === "" ? "true" : "false"}
								/>
								<span className={styles.traySlot}>{tray.slot}</span>
								<span>{tray.material !== "" ? `${tray.name || tray.material}` : t("empty")}</span>
								{tray.remain >= 0 && tray.material !== "" ? (
									<span className={styles.muted}>{`${tray.remain}%`}</span>
								) : null}
							</li>
						))}
					</ul>
				</div>
			) : null}
			{status.alerts.length > 0 ? (
				<ul className={styles.notes}>
					{status.alerts.map((a) => (
						<li key={a}>{a}</li>
					))}
				</ul>
			) : null}
			<ErrorLine text={refresh.error ?? lightAction.error ?? cameraAction.error} />
		</section>
	);
}

function Temp({ label, now, target }: { readonly label: string; readonly now: number; readonly target: number }) {
	return (
		<div className={styles.temp}>
			<span className={styles.muted}>{label}</span>
			<strong>{`${Math.round(now)}°`}</strong>
			{target > 0 ? <span className={styles.muted}>{`/ ${Math.round(target)}°`}</span> : null}
		</div>
	);
}

/** Bambu Studio's printer profiles, asked once while shown. */
function useProfiles(held: Held): { profiles: readonly PrinterProfile[]; error: string | undefined } {
	const read = held.can.read;
	const load = useAction(held);
	const [profiles, setProfiles] = useState<readonly PrinterProfile[]>([]);
	useEffect(() => {
		if (read === undefined) return;
		void load.run(async (ctx) => setProfiles(await read.profiles({}, ctx)));
	}, [read, load.run]);
	return { profiles, error: load.error };
}

/** A machine profile picker, grouped by model. */
function MachineSelect({
	profiles,
	value,
	onChange,
}: {
	readonly profiles: readonly PrinterProfile[];
	readonly value: string;
	readonly onChange: (machine: string) => void;
}) {
	const { t } = useMessages(messages);
	const models = [...new Set(profiles.map((p) => p.model))];
	return (
		<select
			className={styles.text}
			aria-label={t("profile")}
			value={value}
			onChange={(event) => onChange(event.target.value)}
		>
			<option value="">{t("pickProfile")}</option>
			{models.map((model) => (
				<optgroup key={model} label={model}>
					{profiles
						.filter((p) => p.model === model)
						.map((p) => (
							<option key={p.machine} value={p.machine}>
								{`${p.machine} · ${p.volume.join(" × ")} mm`}
							</option>
						))}
				</optgroup>
			))}
		</select>
	);
}

/** A printer's name and profiles, and removing it. */
function EditPrinter({
	held,
	printer,
	onDone,
}: {
	readonly held: Held;
	readonly printer: ProjectPrinter;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const edit = held.can.edit;
	const { profiles, error } = useProfiles(held);
	const save = useAction(held);
	const remove = useAction(held);
	const [name, setName] = useState(printer.name);
	const [machine, setMachine] = useState(printer.machine);
	const [process, setProcess] = useState(printer.process);
	if (edit === undefined) return null;
	const processes = profiles.find((p) => p.machine === machine)?.processes ?? [];
	return (
		<div className={styles.setup}>
			<label className={styles.field}>
				<span>{t("printerName")}</span>
				<input className={styles.text} value={name} onChange={(event) => setName(event.target.value)} />
			</label>
			<div className={styles.field}>
				<span>{t("profile")}</span>
				<MachineSelect
					profiles={profiles}
					value={machine}
					onChange={(next) => {
						setMachine(next);
						setProcess("");
					}}
				/>
			</div>
			<label className={styles.field}>
				<span>{t("process")}</span>
				<select className={styles.text} value={process} onChange={(event) => setProcess(event.target.value)}>
					<option value="">{processes[0] ? t("defaultProcess", processes[0]) : t("defaultProcess", "")}</option>
					{processes.slice(1).map((p) => (
						<option key={p} value={p}>
							{p}
						</option>
					))}
				</select>
			</label>
			<div className={styles.row}>
				<Button
					density="compact"
					pending={save.pending}
					disabled={name.trim() === "" || machine === ""}
					onClick={() =>
						void save.run(async (ctx) => {
							await edit.updatePrinter({ id: printer.id, name: name.trim(), machine, process }, ctx);
							onDone();
						})
					}
				>
					{t("save")}
				</Button>
				<Button density="compact" hierarchy="tertiary" onClick={onDone}>
					{t("cancel")}
				</Button>
				<Button
					density="compact"
					hierarchy="tertiary"
					pending={remove.pending}
					onClick={() => void remove.run((ctx) => edit.removePrinter({ id: printer.id }, ctx))}
				>
					{t("removePrinter")}
				</Button>
			</div>
			<ErrorLine text={error ?? save.error ?? remove.error} />
		</div>
	);
}

/** Adding a printer: one this Pi owns or one on the network, or a profile for a printer elsewhere. */
function AddPrinter({ held, onDone }: { readonly held: Held; readonly onDone: () => void }) {
	const { t } = useMessages(messages);
	const edit = held.can.edit;
	const [kind, setKind] = useState<"owned" | "profile">("owned");
	const find = useAction(held);
	const add = useAction(held);
	const { profiles, error } = useProfiles(held);
	const [found, setFound] = useState<readonly FoundPrinter[] | undefined>(undefined);
	const [host, setHost] = useState("");
	const [serial, setSerial] = useState("");
	const [code, setCode] = useState("");
	const [machine, setMachine] = useState("");
	const [name, setName] = useState("");
	const inLineup = new Set(held.data.printers.map((p) => p.serial).filter((one) => one !== ""));
	useEffect(() => {
		if (edit === undefined || kind !== "owned") return;
		void find.run(async (ctx) => setFound(await edit.discover({}, ctx)));
	}, [edit, kind, find.run]);
	if (edit === undefined) return null;
	const addOwned = (one: { serial: string; host?: string; accessCode?: string }) =>
		void add.run(async (ctx) => {
			await edit.addPrinter(
				{
					serial: one.serial,
					...(one.host ? { host: one.host } : {}),
					...(one.accessCode ? { accessCode: one.accessCode } : {}),
					...(name.trim() ? { name: name.trim() } : {}),
				},
				ctx,
			);
			onDone();
		});
	return (
		<section className={styles.setup}>
			<div className={styles.tabs} role="tablist">
				<button type="button" role="tab" aria-selected={kind === "owned"} onClick={() => setKind("owned")}>
					{t("ownedPrinter")}
				</button>
				<button type="button" role="tab" aria-selected={kind === "profile"} onClick={() => setKind("profile")}>
					{t("profilePrinter")}
				</button>
			</div>
			{kind === "owned" ? (
				<>
					<div className={styles.row}>
						<Button
							density="compact"
							hierarchy="secondary"
							pending={find.pending}
							onClick={() => void find.run(async (ctx) => setFound(await edit.discover({}, ctx)))}
						>
							{find.pending ? t("finding") : t("find")}
						</Button>
					</div>
					{found !== undefined && found.length === 0 ? (
						<Text className={styles.muted}>{t("noneFound")}</Text>
					) : null}
					{found !== undefined && found.length > 0 ? (
						<ul className={styles.found}>
							{found.map((one) => (
								<li key={one.serial}>
									<span>
										<strong>{one.name}</strong> {`${one.model} · ${one.host}`}
										{one.owned ? ` · ${t("ownedHere")}` : one.studioCode ? ` · ${t("codeFromStudio")}` : ""}
									</span>
									{inLineup.has(one.serial) ? (
										<Text className={styles.muted}>{t("inProject")}</Text>
									) : (
										<Button
											density="compact"
											hierarchy="secondary"
											disabled={!one.owned && !one.studioCode}
											pending={add.pending}
											onClick={() =>
												one.owned || one.studioCode
													? addOwned(
															one.owned
																? { serial: one.serial }
																: { serial: one.serial, host: one.host },
														)
													: undefined
											}
										>
											{t("add")}
										</Button>
									)}
									{!one.owned && !one.studioCode ? (
										<Button
											density="compact"
											hierarchy="tertiary"
											onClick={() => {
												setHost(one.host);
												setSerial(one.serial);
											}}
										>
											{t("use")}
										</Button>
									) : null}
								</li>
							))}
						</ul>
					) : null}
					<Text className={styles.muted}>{t("byHand")}</Text>
					<label className={styles.field}>
						<span>{t("host")}</span>
						<input className={styles.text} value={host} onChange={(event) => setHost(event.target.value)} />
					</label>
					<label className={styles.field}>
						<span>{t("serial")}</span>
						<input className={styles.text} value={serial} onChange={(event) => setSerial(event.target.value)} />
					</label>
					<label className={styles.field}>
						<span>{t("accessCode")}</span>
						<input
							className={styles.text}
							type="password"
							value={code}
							placeholder={t("accessCodeHint")}
							onChange={(event) => setCode(event.target.value)}
						/>
					</label>
					<div className={styles.row}>
						<Button
							density="compact"
							pending={add.pending}
							disabled={host.trim() === "" || serial.trim() === ""}
							onClick={() => addOwned({ serial: serial.trim(), host: host.trim(), accessCode: code.trim() })}
						>
							{t("add")}
						</Button>
						<Button density="compact" hierarchy="tertiary" onClick={onDone}>
							{t("cancel")}
						</Button>
					</div>
				</>
			) : (
				<>
					<Text className={styles.muted}>{t("profileHint")}</Text>
					<div className={styles.field}>
						<span>{t("profile")}</span>
						<MachineSelect profiles={profiles} value={machine} onChange={setMachine} />
					</div>
					<label className={styles.field}>
						<span>{t("printerName")}</span>
						<input
							className={styles.text}
							value={name}
							placeholder={machine.replace(/^Bambu Lab /, "").replace(/ 0\.4 nozzle$/, "")}
							onChange={(event) => setName(event.target.value)}
						/>
					</label>
					<div className={styles.row}>
						<Button
							density="compact"
							pending={add.pending}
							disabled={machine === ""}
							onClick={() =>
								void add.run(async (ctx) => {
									await edit.addPrinter({ machine, ...(name.trim() ? { name: name.trim() } : {}) }, ctx);
									onDone();
								})
							}
						>
							{t("add")}
						</Button>
						<Button density="compact" hierarchy="tertiary" onClick={onDone}>
							{t("cancel")}
						</Button>
					</div>
				</>
			)}
			<ErrorLine text={find.error ?? add.error ?? error} />
		</section>
	);
}

/** An owned printer's camera: a new picture as soon as the server has one (about two a second) while shown. */
function CameraView({ held, printer }: { readonly held: Held; readonly printer: string }) {
	const { t } = useMessages(messages);
	const read = held.can.read;
	const pull = useAction(held);
	const [picture, setPicture] = useState<{ readonly src: string; readonly at: number } | undefined>(undefined);
	const [problem, setProblem] = useState("");
	useEffect(() => {
		if (read === undefined) return;
		let stopped = false;
		let after = 0;
		const loop = async () => {
			while (!stopped) {
				if (document.hidden) {
					await new Promise((resolve) => setTimeout(resolve, 1000));
					continue;
				}
				const result = await pull.overlap((ctx) => read.snapshot({ printer, after }, ctx));
				if (stopped) return;
				if (result.kind === "done" && result.value.data !== "") {
					after = result.value.at;
					setPicture({ src: `data:${result.value.mimeType};base64,${result.value.data}`, at: result.value.at });
					setProblem("");
				} else {
					setProblem(result.kind === "done" ? result.value.problem : result.error);
					await new Promise((resolve) => setTimeout(resolve, 3000));
				}
			}
		};
		void loop();
		return () => {
			stopped = true;
		};
	}, [read, pull, printer]);
	return (
		<div className={styles.camera}>
			<h4>{t("camera")}</h4>
			{picture !== undefined ? (
				<img src={picture.src} alt={t("camera")} />
			) : (
				<div className={styles.cameraEmpty}>{problem !== "" ? problem : t("cameraStarting")}</div>
			)}
		</div>
	);
}
