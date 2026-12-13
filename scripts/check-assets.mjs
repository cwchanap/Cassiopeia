#!/usr/bin/env node
// Dependency-free DVC asset guard/preflight (plain Node ESM, no DVC/network).
// guard: fail if any git-tracked (index) path is tracked media — use dvc add.
// preflight: fail if any .dvc pointer under assets/ or static/ lacks a
// same-name, nonempty, regular materialized file, or a media file there
// lacks its .dvc pointer. Intentional local edits (nonempty) are allowed;
// there is deliberately no hash check here (CI verifies hashes).
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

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
	'glb',
	'gltf',
	'blend',
	'mp3',
	'wav',
	'ogg',
	'flac',
	'm4a',
	'mp4',
	'mov',
	'webm',
	'mkv',
	'avi',
	'm4v',
	'ttf',
	'otf'
]);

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
	const violations = findMediaViolations(listTrackedPaths(cwd));
	if (violations.length > 0) {
		const lines = violations.map((p) => `  ${p}`);
		return {
			ok: false,
			output: [
				'Tracked media files must live in DVC, not Git:',
				...lines,
				'Run: dvc add <path> && dvc push -j 4 (then commit the .dvc pointer, not the media).'
			].join('\n')
		};
	}
	return { ok: true, output: 'guard: no tracked media files' };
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
					const declared = [...text.matchAll(/^\s*path:\s*(\S+)\s*$/gm)].map((m) => m[1]);
					for (const declaredPath of declared) {
						if (declaredPath !== path.basename(target)) {
							problems.push(
								`${rel}: unsupported pointer path '${declaredPath}' (expected same-name '${path.basename(target)}')`
							);
						}
					}
					if (/\.dir\b/.test(text)) {
						problems.push(`${rel}: unsupported directory-target pointer`);
					}
				} catch {
					// Unreadable pointer: reported via target checks below if absent;
					// an unreadable pointer alone is still a problem.
					problems.push(`${rel}: unreadable pointer`);
				}
				if (!existsSync(target)) {
					problems.push(`${relTarget}: missing materialized asset (pointer ${rel})`);
					continue;
				}
				const lst = lstatSync(target);
				if (lst.isSymbolicLink()) {
					problems.push(`${relTarget}: asset is a symlink, expected a regular file`);
					continue;
				}
				const st = statSync(target);
				if (st.isDirectory()) {
					problems.push(`${relTarget}: directory asset, expected a regular file`);
				} else if (!st.isFile()) {
					problems.push(`${relTarget}: asset is not a regular file`);
				} else if (st.size === 0) {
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

const invokedDirectly =
	process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
	process.exitCode = main(process.argv);
}
