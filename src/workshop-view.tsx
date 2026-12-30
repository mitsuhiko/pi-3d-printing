// The workshop's view: a project's printers, each from its name to its filaments: whether it is there, what one can do
// with it, its job, how it looks (some models drawn, their values on the drawing's labels; the camera), what is loaded,
// and last its profile and address. A profile alone has its build volume. Whoever may set them up adds printers (one
// this Pi owns, one found on the network, or a profile for a printer elsewhere), renames them, changes their profiles
// and removes them.

import {
	Button,
	Field,
	IconButton,
	Input,
	type InputProps,
	SegmentedControl,
	Tooltip,
} from "@earendil-works/elanor-react";
import {
	AddIcon,
	EditIcon,
	ErrorLine,
	RefreshIcon,
	type ThingViewProps,
	useAction,
	useMessages,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import type { FoundPrinter, PrinterProfile, PrinterStatus, ProjectPrinter, Tray, WorkshopKind } from "./contract.ts";
import { Diorama } from "./diorama/diorama.tsx";
import { drawingOf } from "./diorama/drawings.ts";
import { besideLabels, type Heat, readingsOf } from "./diorama/readings.ts";
import { bySource, percentLeft } from "./filaments.ts";
import { messages } from "./messages.ts";
import styles from "./workshop.module.css";

export const WORKSHOP_READ = ["printers"] as const;

type Props = ThingViewProps<typeof WorkshopKind, typeof WORKSHOP_READ>;
type Held = Props["held"];

export function WorkshopScreen({ held }: Props) {
	const { t } = useMessages(messages);
	const { printers } = held.data;
	const [adding, setAdding] = useState(false);
	const edit = held.can.edit;
	const none = printers.length === 0;
	return (
		<div className={styles.workshop} data-workshop="">
			<div className={`${styles.head} ${styles.top}`}>
				<h2>{t("printers")}</h2>
				{edit !== undefined && !none ? (
					<div className={styles.actions}>
						<Button
							aria-expanded={adding}
							hierarchy="tertiary"
							iconStart={<AddIcon />}
							onClick={() => setAdding(!adding)}
						>
							{t("addPrinter")}
						</Button>
					</div>
				) : null}
			</div>
			{none ? <p>{t("noPrinter")}</p> : null}
			{edit !== undefined && (adding || none) ? <AddPrinter held={held} onDone={() => setAdding(false)} /> : null}
			{printers.map((printer) => (
				<Printer held={held} key={printer.id} printer={printer} />
			))}
		</div>
	);
}

/** One printer of the project. */
function Printer({ held, printer }: { readonly held: Held; readonly printer: ProjectPrinter }) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	const refresh = useAction(held);
	const switchLight = useAction(held);
	const { read, light, edit } = held.can;
	const { status, owned } = printer;
	const drawing = drawingOf(printer);
	const camera = owned && status.camera && read !== undefined;
	const details = [printer.machine || t("noProfile")];
	if (printer.volume.length === 3)
		details.push(t("volume", printer.volume[0]!, printer.volume[1]!, printer.volume[2]!));
	if (printer.host !== "") details.push(printer.host);
	return (
		<section aria-label={printer.name} className={styles.printer}>
			<header className={styles.head}>
				<div>
					<h3>{printer.name}</h3>
					<p className={`${styles.muted} ${styles.link}`} data-link={owned ? status.link : "none"}>
						{owned ? [t(status.link), status.problem].filter((one) => one !== "").join(" · ") : t("profileOnly")}
					</p>
				</div>
				<div className={styles.actions}>
					{owned && read !== undefined ? (
						<Action
							label={t("refresh")}
							onClick={() => void refresh.run((ctx) => read.refresh({ printer: printer.id }, ctx))}
							pending={refresh.pending}
						>
							<RefreshIcon />
						</Action>
					) : null}
					{owned && light !== undefined && status.link === "online" ? (
						<Action
							className={styles.lamp}
							label={t("light")}
							onClick={() =>
								void switchLight.run((ctx) => light.setLight({ printer: printer.id, on: !status.light }, ctx))
							}
							pending={switchLight.pending}
							pressed={status.light}
						>
							<LampIcon on={status.light} />
						</Action>
					) : null}
					{edit !== undefined ? (
						<Action expanded={editing} label={t("change")} onClick={() => setEditing(!editing)}>
							<EditIcon />
						</Action>
					) : null}
				</div>
			</header>
			<ErrorLine text={refresh.error ?? switchLight.error} />
			{editing ? <EditPrinter held={held} onDone={() => setEditing(false)} printer={printer} /> : null}
			{status.alerts.length > 0 ? (
				<div className={`${styles.piece} ${styles.alerts}`}>
					<WarningIcon />
					<div>
						<h4 className={styles.title}>{t("alerts")}</h4>
						<ul className={styles.value}>
							{status.alerts.map((code) => (
								<li key={code}>{code}</li>
							))}
						</ul>
					</div>
				</div>
			) : null}
			{owned ? <Job drawn={drawing !== undefined} status={status} /> : null}
			<div className={styles.body}>
				{drawing !== undefined ? (
					<div className={styles.look}>
						<Diorama drawing={drawing} key={drawing.model} printer={printer} />
					</div>
				) : owned ? (
					<StatusReadings status={status} />
				) : null}
				{camera ? <CameraView held={held} printer={printer.id} /> : null}
				<Filaments trays={status.trays} />
			</div>
			<p className={`${styles.value} ${styles.details}`}>
				{details.map((one) => (
					<span key={one}>{one}</span>
				))}
			</p>
		</section>
	);
}

/** One of the things one can do with a printer: an icon, named by its tooltip; `pressed` for a switch. */
function Action({
	label,
	children,
	onClick,
	pending = false,
	pressed,
	expanded,
	className,
}: {
	readonly label: string;
	readonly children: ReactNode;
	readonly onClick: () => void;
	readonly pending?: boolean;
	readonly pressed?: boolean;
	readonly expanded?: boolean;
	readonly className?: string | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					<IconButton
						aria-busy={pending}
						aria-expanded={expanded}
						aria-label={label}
						aria-pressed={pressed}
						className={className}
						density="default"
						onClick={onClick}
					/>
				}
			>
				{children}
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side="bottom">
					<Tooltip.Popup>{pressed === undefined ? label : `${label}: ${t(pressed ? "on" : "off")}`}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

/** A bulb: filled and with rays while it is on. */
function LampIcon({ on }: { readonly on: boolean }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			height="20"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.5"
			viewBox="0 0 20 20"
			width="20"
		>
			<path
				d="M7.75 13.25c0-1.4-2-2.2-2-4.75a4.25 4.25 0 0 1 8.5 0c0 2.55-2 3.35-2 4.75z"
				fill={on ? "currentColor" : "none"}
			/>
			<path d="M8.25 16.25h3.5" />
			{on ? <path d="M10 1v.75M3.6 3.1l.5.5M16.4 3.1l-.5.5M2 8.75h.75M17.25 8.75H18" /> : null}
		</svg>
	);
}

/** How far the job is, also while it prepares; `null` without one. */
function progressOf(status: PrinterStatus): number | null {
	return readingsOf(status).percent ?? besideLabels(status).percent;
}

/**
 * The job's name and the time left; while it prepares, how far it is, which no label of a drawing says. Without a job
 * under way a printer that isn't `drawn` says here what it does.
 */
function Job({ status, drawn }: { readonly status: PrinterStatus; readonly drawn: boolean }) {
	const { t } = useMessages(messages);
	const { state } = readingsOf(status);
	const { job, percent, layers, remaining } = besideLabels(status);
	const parts = [
		drawn || state === null || progressOf(status) !== null ? "" : t("state", state),
		percent === null ? "" : `${percent}%`,
		layers === null ? "" : t("layer", ...layers),
		remaining > 0 ? t("remaining", remaining) : "",
	].filter((one) => one !== "");
	if (job === "" && parts.length === 0) return null;
	return (
		<div className={styles.job}>
			{job !== "" ? <h4 className={styles.title}>{job}</h4> : null}
			{parts.length > 0 ? <p className={styles.value}>{parts.join(" · ")}</p> : null}
		</div>
	);
}

/** What the labels of a drawing would say, for a printer without one: its job's progress and its temperatures. */
function StatusReadings({ status }: { readonly status: PrinterStatus }) {
	const { t } = useMessages(messages);
	const { state, percent, layers, nozzle, bed, chamber } = readingsOf(status);
	if (state === null) return null;
	const heat = (label: string, value: Heat | null) => (
		<div className={`${styles.piece} ${styles.reading}`}>
			<h4 className={styles.title}>{label}</h4>
			<p className={styles.value}>{value === null ? t("unknown") : t("degrees", value.now, value.target)}</p>
		</div>
	);
	const progress = progressOf(status);
	return (
		<div className={styles.readings}>
			{progress === null ? null : (
				<div className={`${styles.piece} ${styles.state}`}>
					<h4 className={styles.title}>{t("state", state)}</h4>
					{percent === null ? null : (
						<p className={styles.value}>
							{[`${percent}%`, ...(layers === null ? [] : [t("layer", ...layers)])].join(" · ")}
						</p>
					)}
					<div className={styles.progress}>
						<div style={{ inlineSize: `${Math.max(0, Math.min(100, progress))}%` }} />
					</div>
				</div>
			)}
			{heat(t("nozzle"), nozzle)}
			{heat(t("bed"), bed)}
			{chamber === null ? null : heat(t("chamber"), { now: chamber, target: 0 })}
		</div>
	);
}

/** What is loaded: the AMS's places, and the external spool apart. */
function Filaments({ trays }: { readonly trays: readonly Tray[] }) {
	const { t } = useMessages(messages);
	const { ams, external } = bySource(trays);
	if (trays.length === 0) return null;
	return (
		<div className={`${styles.piece} ${styles.filaments}`}>
			<h4 className={styles.title}>{t("filaments")}</h4>
			{ams.length > 0 ? (
				<ul className={styles.slots}>
					{ams.map((tray) => (
						<li key={tray.slot}>
							<Slot place={tray.slot} tray={tray} />
						</li>
					))}
				</ul>
			) : null}
			{external !== undefined ? <Slot place={t("externalSpool")} tray={external} /> : null}
		</div>
	);
}

/** A place for a spool: the filament's color, which place it is, its material and what is left of it. */
function Slot({ place, tray }: { readonly place: string; readonly tray: Tray }) {
	const { t } = useMessages(messages);
	const empty = tray.material === "";
	const left = percentLeft(tray);
	return (
		<div className={styles.slot} data-empty={empty ? "" : undefined}>
			<span className={styles.swatch} style={{ background: tray.color || undefined }} />
			<span className={styles.value}>{place}</span>
			<span className={styles.material}>{empty ? t("empty") : tray.name || tray.material}</span>
			{left === null ? null : <span className={styles.value}>{`${left}%`}</span>}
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

/** A text input under its name, and what to know about it. */
function TextField({ label, hint, ...input }: InputProps & { readonly label: string; readonly hint?: string }) {
	return (
		<Field.Root className={styles.field}>
			<Field.Label className={styles.title}>{label}</Field.Label>
			<Input {...input} />
			{hint === undefined ? null : <Field.Description className={styles.value}>{hint}</Field.Description>}
		</Field.Root>
	);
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
			className={styles.select}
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
		<div className={`${styles.piece} ${styles.form}`}>
			<TextField label={t("printerName")} value={name} onChange={(event) => setName(event.target.value)} />
			<div className={styles.fields}>
				<div className={styles.field}>
					<span className={styles.title}>{t("profile")}</span>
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
					<span className={styles.title}>{t("process")}</span>
					<select className={styles.select} value={process} onChange={(event) => setProcess(event.target.value)}>
						<option value="">{processes[0] ? t("defaultProcess", processes[0]) : t("defaultProcess", "")}</option>
						{processes.slice(1).map((p) => (
							<option key={p} value={p}>
								{p}
							</option>
						))}
					</select>
				</label>
			</div>
			<div className={styles.row}>
				<Button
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
				<Button hierarchy="tertiary" onClick={onDone}>
					{t("cancel")}
				</Button>
				<Button
					className={styles.apart}
					hierarchy="tertiary"
					pending={remove.pending}
					semantic="negative"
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
	const search = () => void find.run(async (ctx) => setFound(await edit.discover({}, ctx)));
	const cancel =
		held.data.printers.length > 0 ? (
			<Button hierarchy="tertiary" onClick={onDone}>
				{t("cancel")}
			</Button>
		) : null;
	return (
		<section aria-label={t("addPrinter")} className={`${styles.piece} ${styles.form}`}>
			<SegmentedControl.Root
				aria-label={t("addPrinter")}
				onValueChange={([next]) => {
					if (next !== undefined) setKind(next);
				}}
				value={[kind]}
			>
				<SegmentedControl.Item value="owned">{t("ownedPrinter")}</SegmentedControl.Item>
				<SegmentedControl.Item value="profile">{t("profilePrinter")}</SegmentedControl.Item>
			</SegmentedControl.Root>
			{kind === "owned" ? (
				<>
					<div className={styles.row}>
						<div className={styles.actions}>
							<Button hierarchy="tertiary" onClick={search} pending={find.pending}>
								{find.pending ? t("finding") : t("find")}
							</Button>
						</div>
					</div>
					{found?.length === 0 ? <p className={styles.muted}>{t("noneFound")}</p> : null}
					{found !== undefined && found.length > 0 ? (
						<ul className={styles.found}>
							{found.map((one) => (
								<li key={one.serial}>
									<div>
										<h4 className={styles.title}>{one.name}</h4>
										<p className={styles.value}>
											{[
												one.model,
												one.host,
												one.owned ? t("ownedHere") : one.studioCode ? t("codeFromStudio") : "",
											]
												.filter((part) => part !== "")
												.join(" · ")}
										</p>
									</div>
									{inLineup.has(one.serial) ? (
										<p className={styles.value}>{t("inProject")}</p>
									) : one.owned || one.studioCode ? (
										<div className={styles.actions}>
											<Button
												hierarchy="tertiary"
												onClick={() =>
													addOwned(
														one.owned ? { serial: one.serial } : { serial: one.serial, host: one.host },
													)
												}
												pending={add.pending}
											>
												{t("add")}
											</Button>
										</div>
									) : (
										<div className={styles.actions}>
											<Button
												hierarchy="tertiary"
												onClick={() => {
													setHost(one.host);
													setSerial(one.serial);
												}}
											>
												{t("use")}
											</Button>
										</div>
									)}
								</li>
							))}
						</ul>
					) : null}
					<p className={styles.muted}>{t("byHand")}</p>
					<div className={styles.fields}>
						<TextField label={t("host")} onChange={(event) => setHost(event.target.value)} value={host} />
						<TextField label={t("serial")} onChange={(event) => setSerial(event.target.value)} value={serial} />
					</div>
					<TextField
						label={t("accessCode")}
						onChange={(event) => setCode(event.target.value)}
						hint={t("accessCodeHint")}
						type="password"
						value={code}
					/>
					<div className={styles.row}>
						<Button
							disabled={host.trim() === "" || serial.trim() === ""}
							onClick={() => addOwned({ serial: serial.trim(), host: host.trim(), accessCode: code.trim() })}
							pending={add.pending}
						>
							{t("add")}
						</Button>
						{cancel}
					</div>
				</>
			) : (
				<>
					<p className={styles.muted}>{t("profileHint")}</p>
					<div className={styles.fields}>
						<div className={styles.field}>
							<span className={styles.title}>{t("profile")}</span>
							<MachineSelect onChange={setMachine} profiles={profiles} value={machine} />
						</div>
						<TextField
							label={t("printerName")}
							onChange={(event) => setName(event.target.value)}
							placeholder={machine.replace(/^Bambu Lab /, "").replace(/ 0\.4 nozzle$/, "")}
							value={name}
						/>
					</div>
					<div className={styles.row}>
						<Button
							disabled={machine === ""}
							onClick={() =>
								void add.run(async (ctx) => {
									await edit.addPrinter({ machine, ...(name.trim() ? { name: name.trim() } : {}) }, ctx);
									onDone();
								})
							}
							pending={add.pending}
						>
							{t("add")}
						</Button>
						{cancel}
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
		<div className={`${styles.piece} ${styles.camera}`}>
			{picture !== undefined ? (
				<img alt={t("camera")} src={picture.src} />
			) : (
				<div className={styles.noPicture}>
					{problem === "" ? (
						<p className={styles.muted}>{t("cameraStarting")}</p>
					) : (
						<>
							<WarningIcon />
							<h4 className={styles.title}>{t("cameraFailed")}</h4>
							<p className={styles.value}>{problem}</p>
						</>
					)}
				</div>
			)}
		</div>
	);
}
