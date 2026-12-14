#!/usr/bin/env node
// Dependency-free DVC asset guard/preflight (plain Node ESM, no DVC/network).
// guard: fail if any git-tracked (index) path is tracked media — use dvc add.
// preflight: fail if any .dvc pointer under assets/ or static/ lacks a
// same-name, nonempty, regular materialized file, or a media file there
// lacks its .dvc pointer. Intentional local edits (nonempty) are allowed;
// there is deliberately no hash check here (CI verifies hashes).
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MEDIA_EXTENSIONS = new Set([
	'png',
	'jpg',
	'jpeg',
	'webp',
	'gif',
	'bmp',
	'tif',
	'tiff',
	'avif',
	'ico',
	'psd',
	'exr',
	'hdr',
	'tga',
	'heic',
	'ktx2',
	'dds',
	'glb',
	'gltf',
	'blend',
	'fbx',
	'obj',
	'bin',
	'mp3',
	'wav',
	'ogg',
	'flac',
	'm4a',
	'aac',
	'opus',
	'aiff',
	'mp4',
	'mov',
	'webm',
	'mkv',
	'avi',
	'm4v',
	'ogv',
	'mpg',
	'mpeg',
	'wmv',
	'ttf',
	'otf',
	'woff'
]);

// Blender writes numbered backups (mountain-sect.blend1) and atomic-save
// temporaries (mountain-sect.blend@). They are local-only, so the guard
// handles them separately from DVC-managed media.
const BLEND_BACKUP = /\.blend(?:\d+|@)$/i;

export function isTrackedMedia(filePath) {
	const ext = path.extname(filePath).slice(1).toLowerCase();
	return MEDIA_EXTENSIONS.has(ext);
}

export function findMediaViolations(paths) {
	return paths.filter(isTrackedMedia);
}

function listTrackedPaths(cwd) {
	const result = spawnSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' });
	if (result.error) {
		throw new Error(`guard: failed to run git ls-files: ${result.error.message}`);
	}
	if (result.status !== 0) {
		throw new Error(`guard: git ls-files exited ${result.status}: ${(result.stderr || '').trim()}`);
	}
	return result.stdout.split('\0').filter(Boolean);
}

export function runGuard(cwd = process.cwd()) {
	const trackedPaths = listTrackedPaths(cwd);
	const violations = findMediaViolations(trackedPaths);
	const backups = trackedPaths.filter((filePath) => BLEND_BACKUP.test(filePath));
	if (violations.length === 0 && backups.length === 0) {
		return { ok: true, output: 'guard: no tracked media files' };
	}
	const output = [];
	if (violations.length > 0) {
		output.push(
			'Tracked media files must live in DVC, not Git:',
			...violations.map((p) => `  ${p}`),
			'Run: dvc add <path> && dvc push -j 4 (then commit the .dvc pointer, not the media).'
		);
	}
	if (backups.length > 0) {
		output.push(
			'Blender backup and temporary files are local-only and must not be tracked in Git:',
			...backups.map((p) => `  ${p}`),
			'Run: git rm --cached <path> (then delete the local backup or leave it ignored).'
		);
	}
	return { ok: false, output: output.join('\n') };
}

function walk(dir, out = []) {
	if (!existsSync(dir)) return out;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, out);
		else out.push(full);
	}
	return out;
}

export function collectPreflightProblems(root = process.cwd()) {
	const problems = [];
	let pointerCount = 0;
	for (const tree of ['assets', 'static']) {
		const treeDir = path.join(root, tree);
		if (!existsSync(treeDir)) {
			problems.push(`${tree}/: missing asset tree (expected at least one .dvc pointer)`);
			continue;
		}
		let treePointers = 0;
		const files = walk(treeDir);
		for (const file of files) {
			const rel = path.relative(root, file);
			if (file.endsWith('.dvc')) {
				pointerCount += 1;
				treePointers += 1;
				const target = file.slice(0, -'.dvc'.length);
				const relTarget = path.relative(root, target);
				// Enforce the same-name (strip .dvc) per-file convention; reject
				// directory outs and pointers naming a different path.
				try {
					const text = readFileSync(file, 'utf8');
					const expected = path.basename(target);
					const declaredLines = [...text.matchAll(/^\s*(?:-\s*)?path:\s*(.*)$/gm)].map((m) =>
						m[1].trim()
					);
					if (declaredLines.length !== 1) {
						problems.push(
							`${rel}: expected exactly one declared path, found ${declaredLines.length} (expected same-name '${expected}')`
						);
					} else {
						const raw = declaredLines[0];
						const quoted =
							raw.length >= 2 &&
							(raw.startsWith('"') || raw.startsWith("'")) &&
							raw.endsWith(raw[0]);
						const declaredPath = quoted
							? raw.slice(1, -1) || null
							: raw &&
								  !/[\t\r\n]/.test(raw) &&
								  !raw.startsWith('"') &&
								  !raw.startsWith("'") &&
								  !raw.endsWith('"') &&
								  !raw.endsWith("'")
								? raw
								: null;
						if (!declaredPath) {
							problems.push(
								`${rel}: unparseable declared path '${raw}' (expected same-name '${expected}')`
							);
						} else if (declaredPath !== expected) {
							problems.push(
								`${rel}: unsupported pointer path '${declaredPath}' (expected same-name '${expected}')`
							);
						}
					}
					if (/\.dir(?:\/|["']|\s|$)/m.test(text)) {
						problems.push(`${rel}: unsupported directory-target pointer`);
					}
				} catch {
					// Unreadable pointer: reported via target checks below if absent;
					// an unreadable pointer alone is still a problem.
					problems.push(`${rel}: unreadable pointer`);
				}
				let lst;
				try {
					lst = lstatSync(target);
				} catch (error) {
					if (error?.code === 'ENOENT') {
						problems.push(`${relTarget}: missing materialized asset (pointer ${rel})`);
					} else {
						problems.push(`${relTarget}: unreadable materialized asset (pointer ${rel})`);
					}
					continue;
				}
				if (lst.isSymbolicLink()) {
					problems.push(`${relTarget}: asset is a symlink, expected a regular file`);
				} else if (lst.isDirectory()) {
					problems.push(`${relTarget}: directory asset, expected a regular file`);
				} else if (!lst.isFile()) {
					problems.push(`${relTarget}: asset is not a regular file`);
				} else if (lst.size === 0) {
					problems.push(`${relTarget}: empty asset (pointer ${rel})`);
				}
			} else if (isTrackedMedia(file) && !existsSync(`${file}.dvc`)) {
				problems.push(`${rel}: tracked-media asset without a .dvc pointer (run dvc add)`);
			}
		}
		if (treePointers === 0) {
			problems.push(`${tree}/: no .dvc pointers found (expected at least one)`);
		}
	}
	return { problems, pointerCount };
}

export function runPreflight(cwd = process.cwd()) {
	const { problems, pointerCount } = collectPreflightProblems(cwd);
	if (problems.length > 0) {
		return {
			ok: false,
			output: [
				'DVC assets missing: see CLAUDE.md (DVC assets)',
				...problems.map((p) => `  ${p}`)
			].join('\n')
		};
	}
	return { ok: true, output: `preflight: ${pointerCount} DVC asset(s) materialized` };
}

function main(argv) {
	const mode = argv[2];
	try {
		if (mode === 'guard') {
			const { ok, output } = runGuard(process.cwd());
			console[ok ? 'log' : 'error'](output);
			return ok ? 0 : 1;
		}
		if (mode === 'preflight') {
			const { ok, output } = runPreflight(process.cwd());
			console[ok ? 'log' : 'error'](output);
			return ok ? 0 : 1;
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		return 1;
	}
	console.error('Usage: node scripts/check-assets.mjs <guard|preflight>');
	return 2;
}

const invokedDirectly = (() => {
	try {
		return (
			!!process.argv[1] &&
			realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
		);
	} catch {
		return false;
	}
})();
if (invokedDirectly) {
	process.exitCode = main(process.argv);
}
