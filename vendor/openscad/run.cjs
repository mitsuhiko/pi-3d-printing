#!/usr/bin/env node
// Runs OpenSCAD's WebAssembly build (`openscad.js`, the official Node build) like the `openscad` command: the same
// arguments, files read and written in the real file system relative to the working directory.
//
// The build reads its settings from a `Module` object it finds in scope; loaded as a CommonJS module its own `var
// Module` would hide a global one, so it runs here as a function that takes `Module`. Its environment is not the
// process's: the variables fontconfig and OpenSCAD read are copied in before it starts.

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = path.join(__dirname, "openscad.js");
const code = fs.readFileSync(file, "utf8").replace(/^#!.*/, "");
const run = vm.runInThisContext(`(function (Module, require, module, exports, __filename, __dirname) {${code}\n})`, {
	filename: file,
});
const PASSED = ["FONTCONFIG_FILE", "OPENSCAD_FONT_PATH", "OPENSCADPATH"];

// On Windows the build, made for POSIX, takes `C:\Users\…` for a relative path and fails before it starts. It gets
// the paths without their drive and with forward slashes instead (`/Users/…`), which Node's file system reads on the
// working directory's drive: the working directory, the arguments that are paths and the variables above (lists of
// folders separated by `:` as on POSIX). A path on another drive than the working directory's, or a network path
// (`\\server\share`), is not reachable: given as an argument (or the font settings), OpenSCAD is not started and the
// error says which; in a list of folders it is left out with a warning.
const windows = process.platform === "win32";
/** The variables that are lists of folders. */
const LISTS = ["OPENSCADPATH", "OPENSCAD_FONT_PATH"];
const fail = (message) => {
	process.stderr.write(`ERROR: ${message}\n`);
	process.exit(1);
};
let posixPath = (p) => p;
let unreachable = (_p) => "";
if (windows) {
	const cwd = process.cwd();
	const drive = /^[A-Za-z]:/.test(cwd) ? cwd.slice(0, 2).toUpperCase() : "";
	if (drive === "") fail(`OpenSCAD on Windows runs only in a folder on a drive (C:\\…), not in ${cwd}`);
	/** Why OpenSCAD can't reach path `p`, `""`: it can. */
	unreachable = (p) => {
		if (/^[A-Za-z]:[\\/]/.test(p) && p.slice(0, 2).toUpperCase() !== drive)
			return `OpenSCAD on Windows reaches only drive ${drive}, not ${p}`;
		if (/^(\\\\|\/\/)/.test(p)) return `OpenSCAD on Windows reaches no network path: ${p}`;
		return "";
	};
	posixPath = (p) => {
		const why = unreachable(p);
		if (why !== "") fail(why);
		return /^[A-Za-z]:[\\/]/.test(p) ? p.slice(2).replace(/\\/g, "/") : p;
	};
	process.cwd = () => posixPath(cwd);
	process.argv = process.argv.map((arg, i) => (i < 2 ? arg : posixPath(arg)));
}
const passed = (name, value) =>
	windows
		? value
				.split(";")
				.filter(Boolean)
				.filter((p) => {
					const why = LISTS.includes(name) ? unreachable(p) : "";
					if (why !== "") process.stderr.write(`WARNING: ${name}: ${why}\n`);
					return why === "";
				})
				.map(posixPath)
				.join(LISTS.includes(name) ? ":" : ";")
		: value;
const Module = {
	preRun: [
		(m) => {
			for (const name of PASSED) if (process.env[name]) m.ENV[name] = passed(name, process.env[name]);
		},
	],
};
const module_ = { exports: {} };
run(Module, require, module_, module_.exports, file, __dirname);
