# Changelog

## [Unreleased]

- Windows: Bambu Studio, its profiles and settings where its Windows installer puts them, and OpenSCAD's WebAssembly
  build with Windows paths. `src/platform.ts` recognizes the operating system once and holds every path and command
  that differs by it; `PRINTING_STUDIO`, `PRINTING_PROFILES` and `PRINTING_STUDIO_CONF` override them.
- The camera of an A1, A1 mini, P1P or P1S: JPEG pictures on port 6000, read without ffmpeg (they have no RTSPS
  stream).
- A Camera on/off switch beside the light's, each person's own: off, the view fetches no pictures.
- A printer added by serial and address that doesn't announce itself in time gets its model from the serial's prefix
  and its model's profile, instead of failing with "no printer profile known".
- Slicing a color no loaded filament has: when every loaded spool holds the same filament (an A1 with one spool, an
  AMS of one material), the color gets that filament's profile instead of the printer's default PLA, and the slice
  warns that the color differs (and warns too when it falls back to the default).
- Several printers, any Bambu Lab model: a project's 3D Printers hold printers this Pi owns (picked from the Pi's,
  or found on the network) and profiles alone for printers elsewhere, each bound to a Bambu Studio printer profile.
  A model picks the printer when slicing: its plate in the 3D view, whether it fits, its profiles and loaded
  filaments, the project to download or open. The agents slice for a `printer` and can add and remove printers.
- Needs nothing but Node and Bambu Studio: the toolkit (rendering, previews, projects, slicing) is TypeScript now
  instead of Python, and OpenSCAD comes along as its WebAssembly build instead of the installed `openscad`. Pictures
  for `look` are drawn from the render's mesh (and reuse it when the source and values are the same, so a look after
  a change no longer renders again). Liberation fonts come along; `font = ...` also finds the computer's fonts.
- Slicing picks the H3C profile of a loaded filament's material (PLA Matte, PETG, ...): it used to fall back to
  PLA Basic for every slot.
- The repository: the plugin in `src/`, OpenSCAD and its fonts in `vendor/openscad/`, tests of the toolkit, and the
  published `@earendil-works/pi-roam` as the dev dependency.

## [0.1.0]

- First version: the printer (3D Printing) with its live status, and parametric 3D models with a shared live 3D view,
  sliders, pins, presets, slicing with Bambu Studio and opening in Bambu Studio.
