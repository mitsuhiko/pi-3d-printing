# 3D Printing

3D modelling and printing for Bambu Lab printers, done together in a Pi Roam session. People and the agent share
parametric OpenSCAD models with a live 3D view and sliders, slice them with Bambu Studio for any of the project's
printers, and see the live status of the printers this Pi owns.

> [!WARNING]
> This plugin is mostly untested. It runs on macOS and Windows (Linux is a guess, see [What it needs](#what-it-needs)).
> It has been used with an H3C on macOS and an A1 on Windows; slicing for other Bambu Lab printers was tried from the
> command line only.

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
  - **Printers this Pi owns**, with their live status: the job, progress, temperatures, the camera (each person
    switches all the printers' cameras on or off for themselves), and the loaded filaments. They belong to the Pi: each project picks from them (or from the printers answering on the network),
    so one printer can serve several projects. The plugin reads a printer's LAN access code from Bambu Studio's
    settings on this computer, or takes a typed one. On first use it finds the first printer Bambu Studio knows.
  - **Profiles alone**, for a printer elsewhere (a friend's, the library's): slice for it, print it there.

  An Editor adds, renames, changes and removes printers. A project never changed shows every printer the Pi owns.

  ![3D Printers: an H3C printing, with its progress, temperatures, the live camera and the loaded filaments](docs/screenshots/printer.png)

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
- **Bambu Studio** for slicing and opening projects, its printer profiles, and the printers' access codes. The plugin
  looks for it where its installer puts it (`src/platform.ts`):

  | | Bambu Studio | Its settings |
  |---|---|---|
  | macOS | `/Applications/BambuStudio.app` | `~/Library/Application Support/BambuStudio` |
  | Windows | `C:\Program Files\Bambu Studio` | `%APPDATA%\BambuStudio` |
  | Linux (untried) | `bambu-studio` on `PATH`, profiles in `/usr/share/bambu-studio` | `~/.config/BambuStudio` |

  Elsewhere, set `PRINTING_STUDIO` (the executable), `PRINTING_PROFILES` (its `profiles/BBL` folder) and
  `PRINTING_STUDIO_CONF` (its `BambuStudio.conf`).
- **ffmpeg** for the live camera of an X1, H2 or H3 only (they stream H.264 over RTSPS; turn on LAN Only Liveview). An
  A1, A1 mini, P1P or P1S sends JPEG pictures on port 6000, which the plugin reads itself.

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
- What differs by operating system (where Bambu Studio and its settings are, fonts, how to open a project) is in
  `src/platform.ts`, which recognizes the system once. On Windows OpenSCAD's WebAssembly build, made for POSIX, gets
  its paths without the drive and with forward slashes (`vendor/openscad/run.cjs`): it reaches only the drive of the
  folder it runs in (a model's folder in `~/.local/share/pi-3d-printing`, or an imported file's), so the temporary
  folder (`TEMP`), the plugin and an included file must be on that drive too; otherwise rendering fails and says
  which path it can't reach. Library folders on another drive are left out with a warning.
- Printer status comes from the printer's local MQTT (port 8883), read only. In cloud mode the printer accepts no
  control commands from here, so printing happens in Bambu Studio.

## Repository

```text
plugin.json            the manifest
src/                   the plugin: server.ts, worker.ts (the agents' tools), web.tsx (the views), contract.ts
src/toolkit/           OpenSCAD runs, meshes, previews, Bambu Studio projects, pictures, slicing
vendor/openscad/       OpenSCAD 2026.12.29 for Node and the Liberation fonts (see its README for licenses)
test/                  tests of the toolkit
docs/screenshots/      the pictures above
```

```sh
npm install --ignore-scripts
npm run check    # TypeScript, Biome, pi-roam plugin check
npm test
```

To update OpenSCAD, follow `vendor/openscad/README.md`.
