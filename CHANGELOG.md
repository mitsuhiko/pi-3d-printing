# Changelog

## [Unreleased]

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
- The P2S: found on the network it gets its printer profile by itself, and its external spool and chamber temperature
  show. Any printer, found or saved, gets its model from its serial's prefix, and only when that is unknown from the
  code or name it announces or was saved with: codes unknown here, like `O1C2` of an H2C, no longer leave it without
  a profile.
- The connection to a printer uses TLS 1.2 at most: the ha-bambulab project reports that a P2S with firmware
  01.02.00.00 hangs on TLS 1.3 (we have not seen it ourselves).
- The repository: the plugin in `src/`, OpenSCAD and its fonts in `vendor/openscad/`, tests of the toolkit, and the
  published `@earendil-works/pi-roam` as the dev dependency.

## [0.1.0]

- First version: the printer (3D Printing) with its live status, and parametric 3D models with a shared live 3D view,
  sliders, pins, presets, slicing with Bambu Studio and opening in Bambu Studio.
