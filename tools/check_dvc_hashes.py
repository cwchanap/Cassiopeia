#!/usr/bin/env python3
"""Verify materialized DVC assets against each pointer's outs[].md5.

Vendored from Phoenix tools/check_dvc_hashes.py at
https://github.com/cwchanap/phoenix/blob/d4d045a60a7250cad44ce99cbf7cff142cd6119c/tools/check_dvc_hashes.py
(pinned action revision d4d045a60a7250cad44ce99cbf7cff142cd6119c).

Cassiopeia divergence (minimal, traversal only): os.walk prunes .git, .dvc,
node_modules everywhere and generated-output dirs (build, .svelte-kit,
.output, dist, coverage, test-results, playwright-report, .vercel, .netlify,
.wrangler) only at the repo root, so stale copied static pointers in
generated output and dependency directories are never verified while source
subtrees like static/build/ still are. Per-file hashing and fail-closed behavior are unchanged from upstream.

DVC trusts a cache object found at its expected MD5 path, so a corrupt
cache entry can checkout wrong bytes while `dvc status --json` stays {}
(reproduced on DVC 3.67.1). This stdlib-only check streams each
workspace file and compares its MD5 to the pointer, failing closed on
missing files, mismatches, directory outs (Phoenix uses per-file
pointers only), and unparseable pointers.

Usage: python3 tools/check_dvc_hashes.py [--root DIR] [--self-test]
"""
import hashlib
import os
import sys
import tempfile


def parse_pointer(text):
    """Return [(md5, path), ...] from a per-file .dvc pointer's outs list."""
    outs, in_outs, cur = [], False, None

    def add(text):
        if cur is not None and ":" in text:
            key, value = text.split(":", 1)
            cur[key.strip()] = value.strip().strip("'\"")

    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped == "-" or stripped.startswith("- "):
            if in_outs:
                if cur is not None:
                    outs.append(cur)
                cur = {}
                add(stripped[1:].strip())
            continue
        if not line[0].isspace():
            if cur is not None:
                outs.append(cur)
                cur = None
            in_outs = line.split(":", 1)[0].strip() == "outs"
            continue
        if in_outs:
            add(stripped)
    if cur is not None:
        outs.append(cur)
    return [(o.get("md5"), o.get("path")) for o in outs]


def stream_md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


PRUNED_DIRS = (
    ".git",
    ".dvc",
    "node_modules",
    ".svelte-kit",
    "build",
    ".output",
    "dist",
    "coverage",
    "test-results",
    "playwright-report",
    ".vercel",
    ".netlify",
    ".wrangler",
)

# Dependency/VC directories are never source asset trees; generated-output
# names (build, dist, ...) may collide with source subdirs like
# static/build/, so they are pruned only at the repo root.
ALWAYS_PRUNED_DIRS = (".git", ".dvc", "node_modules")


def check(root):
    root = os.path.abspath(root)
    failures, checked = [], 0
    for dirpath, dirnames, filenames in os.walk(root):
        if os.path.abspath(dirpath) == root:
            dirnames[:] = [d for d in dirnames if d not in PRUNED_DIRS]
        else:
            dirnames[:] = [d for d in dirnames if d not in ALWAYS_PRUNED_DIRS]
        for name in filenames:
            if not name.endswith(".dvc"):
                continue
            pointer = os.path.join(dirpath, name)
            rel_pointer = os.path.relpath(pointer, root)
            try:
                with open(pointer, encoding="utf-8") as f:
                    entries = parse_pointer(f.read())
            except OSError as exc:
                failures.append(f"{rel_pointer}: unreadable pointer: {exc}")
                continue
            if not entries:
                failures.append(f"{rel_pointer}: no outs entries (fail closed)")
                continue
            for md5, out_path in entries:
                if not md5 or not out_path:
                    failures.append(f"{rel_pointer}: out missing md5/path")
                    continue
                if md5.endswith(".dir") or not all(
                    c in "0123456789abcdefABCDEF" for c in md5
                ):
                    failures.append(
                        f"{rel_pointer}: unsupported out hash '{md5}' for '{out_path}'"
                        " (per-file md5 pointers only)"
                    )
                    continue
                target = os.path.join(dirpath, out_path)
                rel = os.path.relpath(target, root)
                if os.path.isdir(target):
                    failures.append(f"{rel}: directory out, expected a file")
                    continue
                if not os.path.isfile(target):
                    failures.append(f"{rel}: missing (pointer {rel_pointer})")
                    continue
                try:
                    actual = stream_md5(target)
                except OSError as exc:
                    failures.append(f"{rel}: unreadable: {exc}")
                    continue
                checked += 1
                if actual.lower() != md5.lower():
                    failures.append(
                        f"{rel}: md5 mismatch (pointer {md5.lower()}, actual {actual})"
                    )
    return checked, failures


def self_test():
    failures = []

    def write_pointer(directory, filename, data):
        md5 = hashlib.md5(data).hexdigest()
        with open(os.path.join(directory, filename), "wb") as f:
            f.write(data)
        with open(os.path.join(directory, filename + ".dvc"), "w") as f:
            f.write(f"outs:\n- md5: {md5}\n  size: {len(data)}\n  hash: md5\n  path: {filename}\n")
        return md5

    with tempfile.TemporaryDirectory() as tmp:
        write_pointer(tmp, "good.bin", b"good bytes")
        checked, errs = check(tmp)
        if checked != 1 or errs:
            failures.append(f"good fixture: checked={checked} errors={errs}")
        # Stale/bad copied pointers in generated output and a dependency
        # directory must be ignored (pruned), never verified or counted.
        for pruned in ("build", "node_modules", ".svelte-kit"):
            sub = os.path.join(tmp, pruned, "nested")
            os.makedirs(sub)
            write_pointer(sub, "stale.bin", b"stale bytes")
            with open(os.path.join(sub, "stale.bin"), "wb") as f:
                f.write(b"bad!! bytes")
        checked, errs = check(tmp)
        if checked != 1 or errs:
            failures.append(
                f"generated/dependency stale pointer not ignored: checked={checked} errors={errs}"
            )
        # Generated-output names prune only at the root: a pointer under
        # static/build/ is a source asset and must be counted/verified, while
        # node_modules prunes at any depth.
        scene_dir = os.path.join(tmp, "static", "build")
        os.makedirs(scene_dir)
        write_pointer(scene_dir, "scene.bin", b"scene bytes")
        nested_nm = os.path.join(tmp, "static", "node_modules", "nested")
        os.makedirs(nested_nm)
        write_pointer(nested_nm, "stale.bin", b"stale bytes")
        with open(os.path.join(nested_nm, "stale.bin"), "wb") as f:
            f.write(b"bad!! bytes")
        checked, errs = check(tmp)
        if checked != 2 or errs:
            failures.append(
                f"nested static/build not verified or nested node_modules not ignored: "
                f"checked={checked} errors={errs}"
            )
        with open(os.path.join(scene_dir, "scene.bin"), "wb") as f:
            f.write(b"bad!! bytes")
        checked, errs = check(tmp)
        if not any("scene.bin" in e and "mismatch" in e for e in errs):
            failures.append(f"tampered static/build fixture not rejected: {errs}")
        with open(os.path.join(scene_dir, "scene.bin"), "wb") as f:
            f.write(b"scene bytes")
        # Tamper workspace bytes in place (same-length valid bytes).
        with open(os.path.join(tmp, "good.bin"), "wb") as f:
            f.write(b"bad! bytes")
        checked, errs = check(tmp)
        if not any("mismatch" in e for e in errs):
            failures.append(f"tampered fixture not rejected: {errs}")
        # Missing file also fails closed.
        os.remove(os.path.join(tmp, "good.bin"))
        checked, errs = check(tmp)
        if not any("missing" in e for e in errs):
            failures.append(f"missing fixture not rejected: {errs}")
    return failures


def main(argv):
    if "--self-test" in argv:
        failures = self_test()
        if failures:
            for failure in failures:
                print(f"self-test: {failure}", file=sys.stderr)
            return 1
        print("check_dvc_hashes self-test: ok")
        return 0
    root = "."
    if "--root" in argv:
        root = argv[argv.index("--root") + 1]
    elif len(argv) > 1 and not argv[1].startswith("-"):
        root = argv[1]
    checked, failures = check(root)
    if failures:
        print("DVC hash check FAILED:", file=sys.stderr)
        for failure in failures[:50]:
            print(f"  {failure}", file=sys.stderr)
        if len(failures) > 50:
            print(f"  ... and {len(failures) - 50} more", file=sys.stderr)
        return 1
    print(f"DVC hash check: {checked} files match their pointers")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
