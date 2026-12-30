# 3D Printing

3D modelling and printing for Bambu Lab printers, done together in a Pi Roam session. People and the agent share
parametric OpenSCAD models with a live 3D view and sliders, slice them with Bambu Studio for any of the project's
printers, and see the live status of the printers this Pi owns.

> [!WARNING]
> This plugin is macOS only for now and mostly untested. It expects Bambu Studio in `/Applications` and reads its
> settings from `~/Library/Application Support/BambuStudio`. It has been used with one H3C; slicing for other
> Bambu Lab printers was tried from the command line only.

![A board game kit in the 3D Printing plugin: the chat beside the model's six petals and 24 marbles on one plate, with its parameters](docs/screenshots/plates.png)

![The same model with its Output parameter set to Exploded: the storage case with every part stacked inside](docs/screenshots/exploded.png)

## What it adds

- **3D Model** (`mitsuhiko.printing.model`): one per thing being made, usually in that project's session. It has:
  - **OpenSCAD source** that people and the agent edit at the same time (the Source tab).
  - **Parameters**, declared with OpenSCAD's customizer comments. Everyone sees the same sliders: when one person
    moves a value, it changes for everyone, the agent included.
  - **A live 3D view** on the build plate of the printer it slices for. The server renders the model after every
    change; colors come from `color()`.
  - **Pins**: click a point on the model and write a note. It goes to the session's agent as your message.
  - **Presets**: saved sets of values ("Leo's version").
  - **Slice**: pick one of the project's printers, then Bambu Studio's command line slices with its profiles. Each
    color goes on the loaded filament closest in color (an owned printer's), with that filament's profile for the
    printer (PLA Matte, PETG, …). It reports time, layers and grams per filament, and whether the model fits.
  - **Download 3MF** and **Open in Bambu Studio**: the project with the picked printer's settings in it, where a
    person presses Print.
- **3D Printers** (`mitsuhiko.printing.workshop`): put one in a project. It holds the project's printers, each bound
  to a Bambu Studio printer profile (any Bambu Lab model and nozzle: A1 mini, P1S, X1C, H2D, H3C, …):
  - **Printers this Pi owns**, with their live status: the job, progress, temperatures, the camera, and the loaded
    filaments. They belong to the Pi: each project picks from them (or from the printers answering on the network),
    so one printer can serve several projects. The plugin reads a printer's LAN access code from Bambu Studio's
    settings on this computer, or takes a typed one. On first use it finds the first printer Bambu Studio knows.
  - **Profiles alone**, for a printer elsewhere (a friend's, the library's): slice for it, print it there.

  An Editor adds, renames, changes and removes printers. A project never changed shows every printer the Pi owns.

  ![3D Printers with two made-up printers and a profile: a P2S drawn with its labels, its camera and filaments beside it, below it a P1S with its state and temperatures, and an A1 drawn from its profile alone](docs/screenshots/printer.png)

  Every printer reads the same way: its name and whether it is online, with the buttons to refresh it, switch its
  light and change it; its job and the time left; how it looks and what it does; its camera; what is loaded, the
  external spool apart from the AMS; and last its profile, build volume and address. In a wide pane the drawing (or
  the camera) stands beside the rest.

  A **P2S**, **H3C**, **A1** or **A1 mini** is drawn: drag it sideways to turn it. Its labels say what the printer does
  right now: the job, the temperatures with their targets, the light, the camera's live view, the AMS and the external
  spool. The drawing shows it too: the spools in their filaments' colors, the light, and a plain block on the plate that
  grows with the job (not the model that prints). A printer that is offline is a grey shadow with **Unknown** on its
  labels; a profile alone has no values. With several AMS only one is drawn; the label counts them all. The state,
  progress and temperatures the labels say stand nowhere else.

  A printer has labels only for what it has and what its status says:

  - **H3C**: the temperature is that of the nozzle in its toolhead; its other eight aren't read. An external spool is
    drawn only when the status names one.
  - **A1** and **A1 mini**: open, so without a chamber; the light is the one beside their camera. Their live view isn't
    read here, so nothing is said about it. With an AMS the AMS lite stands beside them, without one the external spool
    hangs on its holder.

  Other models have no drawing: their state, progress and temperatures stand in its place.

## For agents

The `mitsuhiko__printing__model` and `mitsuhiko__printing__workshop` namespaces. Run
`api("mitsuhiko__printing__model")` for the rules on writing models:

- `make`, `read`, `edit`, `write`
- `set`: parameter values, as people's sliders set them
- `look`: pictures of the model from chosen sides
- `slice` (for a `printer` of the project), `studio`
- `pins`, `pin-done`
- `import`: an STL or 3MF on this computer

and on the 3D Printers: `status`, `camera`, `light`, `profiles`, `add-printer`, `remove-printer`.

Show a model with `pi__things__workspace__open`.

## What it needs

- **Node**, which Pi Roam runs on. OpenSCAD comes with the plugin (its WebAssembly build); nothing else to install
  for modelling.
- **Bambu Studio** (`/Applications/BambuStudio.app`) for slicing and opening projects, its printer profiles, and the
  printers' access codes.
- **ffmpeg** for the live camera view only (the printer streams H.264 over RTSPS).

## Model markers

A model's source can ask for more than one painted mesh with `echo()` lines the toolkit reads:

- **Solid pieces**: `echo("pi:solid", [xmin, ymin, xmax, ymax]);` gives the detached pieces inside that box (plate XY
  coordinates, before centering) 100% infill as parts of their own. Enclose whole pieces with a small margin; do not
  cross triangles or overlap boxes. The rest of the plate keeps its normal infill. Open it as a project in Bambu
  Studio: exporting plain geometry loses these settings.
- **Several plates**: expose a numeric `Plate` parameter and emit `echo("pi:plates", "Plate", count, min(Plate,
  count));`, using the same clamped index for the geometry. The preview shows one plate; the toolkit renders the
  others with `-D Plate=n` (1–16) into one project, keeps each plate's solid and grain settings, and totals the slice.
  The combined project must use at most nine filament colors.
- **Wood grain**: declare `pi_grain_mask = false;` under Hidden and echo `echo("pi:grain");` once in the normal
  branch. When `pi_grain_mask` is true, make only the modifier volume in the same coordinate frame, intersecting the
  top layer. The project prints aligned top paths at 45°, and 135° inside the mask.

## How it works

- `src/server.ts` serves the things; renders, pictures, projects and slices run in `src/toolkit/` (TypeScript, no
  dependencies). OpenSCAD is the official WebAssembly build for Node in `vendor/openscad/`, run as `node
  vendor/openscad/run.cjs <arguments>` in a child process (the same arguments as the `openscad` command), with the
  Manifold backend.
- Pictures for `look` are drawn by the toolkit from the render's mesh (the WebAssembly build has no OpenGL); a look
  after a render reuses that render.
- Fonts: Liberation Sans, Serif and Mono (OpenSCAD's defaults) come along in `vendor/openscad/fonts`; a source that
  names a `font` also gets the computer's fonts. Libraries in `~/Documents/OpenSCAD/libraries` and `OPENSCADPATH` can
  be included.
- Printer profiles, build volumes and filament profiles come from Bambu Studio's own profiles
  (`src/toolkit/profiles.ts`). Settling a project for a printer puts its plates on that printer's bed and its prime
  tower where every nozzle reaches.
- Model files live in `~/.local/share/pi-3d-printing/models/<id>/`; the printers this Pi owns are in
  `~/.local/share/pi-3d-printing/printers.json` (the first version's `printer.json` is read once).
- Printer status comes from the printer's local MQTT (port 8883), read only. In cloud mode the printer accepts no
  control commands from here, so printing happens in Bambu Studio.

- The drawings are SVG painted by a small isometric renderer (`src/diorama/solids.ts`), adapted from
  [raspberry-pi5-pi-roam](https://github.com/selop/raspberry-pi5-pi-roam) (MIT, © 2026 Sergej Lopatkin).

## Repository

```text
plugin.json            the manifest
src/                   the plugin: server.ts, worker.ts (the agents' tools), web.tsx (the views), contract.ts
src/diorama/           the drawn printers (drawings.ts): each one's parts in mm and where its labels float
                       (p2s.ts, h3c.ts, a1.ts, a1-mini.ts), what they share, what is known of them, the renderer
src/toolkit/           OpenSCAD runs, meshes, previews, Bambu Studio projects, pictures, slicing
vendor/openscad/       OpenSCAD 2026.12.29 for Node and the Liberation fonts (see its README for licenses)
test/                  tests of the toolkit, the printers, their filaments and the drawings
docs/screenshots/      the pictures above
```

```sh
npm install --ignore-scripts
npm run check    # TypeScript, Biome, pi-roam plugin check
npm test
```

To update OpenSCAD, follow `vendor/openscad/README.md`.
