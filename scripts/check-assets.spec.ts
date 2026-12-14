import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';

const scriptPath = fileURLToPath(new URL('./check-assets.mjs', import.meta.url));
const dirs: string[] = [];

function tempDir(): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'cassiopeia-check-assets-'));
	dirs.push(dir);
	return dir;
}

function runScript(cwd: string, mode: string) {
	return spawnSync(process.execPath, [scriptPath, mode], { cwd, encoding: 'utf8' });
}

function git(cwd: string, ...args: string[]) {
	const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
	expect(result.status, result.stderr).toBe(0);
}

function writePointer(dir: string, rel: string, data: Buffer | string) {
	const target = path.join(dir, rel);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, data);
	const name = path.basename(rel);
	writeFileSync(`${target}.dvc`, `outs:\n- md5: deadbeef\n  path: ${name}\n`, 'utf8');
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('check-assets guard', () => {
	test('passes a repo with only text, WOFF2 and .dvc pointers tracked', () => {
		const dir = tempDir();
		git(dir, 'init', '-q');
		mkdirSync(path.join(dir, 'static/fonts/wuxia'), { recursive: true });
		writeFileSync(path.join(dir, 'README.md'), '# hi\n');
		writeFileSync(path.join(dir, 'static/fonts/wuxia/font.woff2'), Buffer.from([0, 1]));
		writeFileSync(path.join(dir, 'pic.png.dvc'), 'outs:\n- md5: abc\n  path: pic.png\n');
		writeFileSync(path.join(dir, 'notes.txt'), 'text\n');
		git(dir, 'add', '-A');
		const result = runScript(dir, 'guard');
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('no tracked media');
	});

	test('rejects representative media extensions in new directories, including uppercase', () => {
		const dir = tempDir();
		git(dir, 'init', '-q');
		mkdirSync(path.join(dir, 'assets/new-art'), { recursive: true });
		const mediaNames = [
			'PHOTO.PNG',
			'model.Glb',
			'icon.ico',
			'mesh.fbx',
			'sound.aac',
			'video.wmv',
			'font.woff'
		];
		for (const name of mediaNames) {
			writeFileSync(path.join(dir, 'assets/new-art', name), Buffer.from([1, 2]));
		}
		writeFileSync(path.join(dir, 'assets/new-art/font.woff2'), Buffer.from([0, 1]));
		git(dir, 'add', 'assets/new-art');
		const result = runScript(dir, 'guard');
		expect(result.status).toBe(1);
		for (const name of mediaNames) expect(result.stderr).toContain(name);
		expect(result.stderr).not.toContain('font.woff2');
		expect(result.stderr).toContain('dvc add');
	});

	test('rejects Blender backup and temporary files', () => {
		const dir = tempDir();
		git(dir, 'init', '-q');
		mkdirSync(path.join(dir, 'assets/wuxia'), { recursive: true });
		for (const name of ['mountain-sect.blend1', 'mountain-sect.blend@']) {
			writeFileSync(path.join(dir, 'assets/wuxia', name), Buffer.from([1, 2]));
			git(dir, 'add', `assets/wuxia/${name}`);
		}
		const result = runScript(dir, 'guard');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('mountain-sect.blend1');
		expect(result.stderr).toContain('mountain-sect.blend@');
		expect(result.stderr).toContain('git rm --cached');
		expect(result.stderr).not.toContain('dvc add');
	});

	test('fails closed when git invocation fails', () => {
		const dir = tempDir(); // not a git repository
		const result = runScript(dir, 'guard');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('git ls-files');
	});

	test('runs via a symlink to the script (entry guard realpaths argv[1])', () => {
		const dir = tempDir(); // not a git repository, so guard must fail closed
		const link = path.join(dir, 'check-assets-link.mjs');
		symlinkSync(scriptPath, link);
		const result = spawnSync(process.execPath, [link, 'guard'], { cwd: dir, encoding: 'utf8' });
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('git ls-files');
	});
});

describe('check-assets preflight', () => {
	test('passes valid assets in both trees', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/audio/b.mp3', Buffer.from('mp3-bytes'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('2 DVC asset(s)');
	});

	test('fails when a materialized asset is missing', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/a.mp3', Buffer.from('mp3'));
		rmSync(path.join(dir, 'assets/a.png'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('DVC assets missing: see CLAUDE.md (DVC assets)');
		expect(result.stderr).toContain('assets/a.png');
	});

	test('fails when a materialized asset is empty', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.alloc(0));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('empty asset');
	});

	test('fails when a media asset has no .dvc pointer', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png'));
		mkdirSync(path.join(dir, 'static/images'), { recursive: true });
		writeFileSync(path.join(dir, 'static/images/orphan.png'), Buffer.from('orphan'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('orphan.png');
		expect(result.stderr).toContain('without a .dvc pointer');
	});

	test('ignores Blender backup and temporary files without .dvc pointers', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		writeFileSync(path.join(dir, 'assets/mountain-sect.blend1'), Buffer.from('backup'));
		writeFileSync(path.join(dir, 'assets/mountain-sect.blend@'), Buffer.from('temporary'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(0);
	});

	test('allows an intentional local edit (nonempty, no hash check)', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('locally edited bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(0);
	});

	test('fails when both asset trees are missing', () => {
		const dir = tempDir();
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('DVC assets missing: see CLAUDE.md (DVC assets)');
		expect(result.stderr).toContain('assets/: missing asset tree');
		expect(result.stderr).toContain('static/: missing asset tree');
	});

	test('fails when one asset tree is missing', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('static/: missing asset tree');
		expect(result.stderr).not.toContain('assets/:');
	});

	test('fails when a tree exists but has no .dvc pointers', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		mkdirSync(path.join(dir, 'static/fonts/wuxia'), { recursive: true });
		writeFileSync(path.join(dir, 'static/fonts/wuxia/font.woff2'), Buffer.from([0, 1]));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('static/: no .dvc pointers found');
	});

	test('rejects symlinked materialized assets (valid target and dangling)', () => {
		for (const dangling of [false, true]) {
			const dir = tempDir();
			writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
			writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
			rmSync(path.join(dir, 'assets/a.png'));
			symlinkSync(
				dangling ? path.join(dir, 'assets/nope.png') : path.join(dir, 'static/b.mp3'),
				path.join(dir, 'assets/a.png')
			);
			const result = runScript(dir, 'preflight');
			expect(result.status).toBe(1);
			expect(result.stderr).toContain('asset is a symlink, expected a regular file');
		}
	});

	test('rejects a directory where the materialized file belongs', () => {
		const dir = tempDir();
		mkdirSync(path.join(dir, 'assets/a.png'), { recursive: true });
		writeFileSync(path.join(dir, 'assets/a.png.dvc'), 'outs:\n- md5: abc\n  path: a.png\n');
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('directory asset');
	});

	test('rejects a mismatched spaced declared path via the same-name check', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		writeFileSync(
			path.join(dir, 'assets/a.png.dvc'),
			'outs:\n- md5: abc\n  path: other file.png\n'
		);
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('unsupported pointer path');
		expect(result.stderr).toContain('other file.png');
	});

	test('accepts a same-name spaced declared path unquoted', () => {
		const dir = tempDir();
		const target = path.join(dir, 'assets/hero portrait.png');
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, Buffer.from('png-bytes'));
		writeFileSync(`${target}.dvc`, 'outs:\n- md5: deadbeef\n  path: hero portrait.png\n', 'utf8');
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(0);
	});

	test('accepts quoted declared paths (double and single quotes stripped)', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		writeFileSync(path.join(dir, 'assets/a.png.dvc'), 'outs:\n- md5: abc\n  path: "a.png"\n');
		writeFileSync(path.join(dir, 'static/b.mp3.dvc'), "outs:\n- md5: abc\n  path: 'b.mp3'\n");
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(0);
	});

	test('rejects a pointer with no declared path', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		writeFileSync(path.join(dir, 'assets/a.png.dvc'), 'outs:\n- md5: abc\n');
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('expected exactly one declared path, found 0');
	});

	test('rejects a real .dir directory out but allows a foo.dir.png filename', () => {
		const dir = tempDir();
		writePointer(dir, 'assets/a.png', Buffer.from('png-bytes'));
		writePointer(dir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		writeFileSync(path.join(dir, 'assets/a.png.dvc'), 'outs:\n- md5: abc.dir\n  path: a.png\n');
		const result = runScript(dir, 'preflight');
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('unsupported directory-target pointer');

		const okDir = tempDir();
		writePointer(okDir, 'assets/foo.dir.png', Buffer.from('png-bytes'));
		writePointer(okDir, 'static/b.mp3', Buffer.from('mp3-bytes'));
		const okResult = runScript(okDir, 'preflight');
		expect(okResult.status).toBe(0);
	});
});
