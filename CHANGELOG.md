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
- 3D Printers shows every printer in one order and one look, light and dark: its name and connection with its actions
  (refresh, the light as a lamp that is lit while it is on, change), its job, how it looks and what it does, the
  camera, the loaded filaments, and last its profile, build volume and address. In a wide pane it stands in two
  columns. The camera keeps its place while it starts and when it fails. The forms look the same.
- A P2S, H3C, A1 or A1 mini is drawn there: turn it, and read on its labels what it does right now (job, temperatures,
  light, camera, AMS and external spool in their filaments' colors). The H3C has its AMS 3H with all nine places on top
  (it is drawn a little smaller for that), an A1 its AMS lite beside it, or its own spool holder. A label stands only
  for what that model has and its status says: an A1 has no chamber (though it reports one of 5 °C), its light is its
  camera's; an H3C's temperature is that of its toolhead, not of all its nozzles. The labels float around the printer,
  also in a narrow side pane and on a phone; pointing at a label or a part, or tapping it, makes the two and the line
  between them stand out. The state, progress and temperatures they say aren't repeated beside them; other models have no
  drawing and show these in its place.
- The external spool stands apart from the AMS's places, and without a percentage when the printer reports 0, as a P2S
  does for a spool it can't measure.
- The connection to a printer uses TLS 1.2 at most: the ha-bambulab project reports that a P2S with firmware
  01.02.00.00 hangs on TLS 1.3 (we have not seen it ourselves).
- The repository: the plugin in `src/`, OpenSCAD and its fonts in `vendor/openscad/`, tests of the toolkit, and the
  published `@earendil-works/pi-roam` as the dev dependency.

## [0.1.0]

- First version: the printer (3D Printing) with its live status, and parametric 3D models with a shared live 3D view,
  sliders, pins, presets, slicing with Bambu Studio and opening in Bambu Studio.
