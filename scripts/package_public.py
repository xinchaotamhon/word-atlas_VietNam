#!/usr/bin/env python3
"""Export the public repository from a strict allowlist and scan every file.

    python3 scripts/package_public.py
    python3 scripts/package_public.py --out dist/public-export

Never reads .local/, environment files or credential stores, except that it may
compare file contents against secrets passed via ATLAS_SECRET_FILES so that an
exact leaked key is caught. Matched content is never printed.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOP = {
    "README.md", "README.en.md", "AGENTS.md", "LICENSE", "CONTENT_LICENSE.md", "CONTRIBUTING.md", "SECURITY.md",
    ".gitignore", "package.json", "package-lock.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
    "run.cmd", "THIRD_PARTY_NOTICES.md", "tsconfig.json", "vite.config.ts", "index.html",
}
SCRIPTS = {"check-atlas.mjs", "render-cards.mjs", "record-demo.mjs", "package_public.py", "ui-check.mjs"}
ATLAS_SCRIPTS = {"common.py", "gen_text.py", "gen_images.py", "gen_brand.py", "gen_word_audio.py", "gen_sentence_audio.py", "gen_sfx.py", "gen_galaxy_audio.sh", "fix_blocked.py", "build_atlas.py", "build_sfx.py"}
TEXT = {".ts", ".tsx", ".css", ".svg", ".md", ".json", ".mjs", ".js", ".py", ".html", ".csv", ".yml", ".yaml", ".webmanifest", ".cmd", ".toml", ".txt", ""}
PATTERNS = {
    "API credential pattern": re.compile(rb"\b(?:sk[_-][A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|xi-[A-Za-z0-9]{20,})\b"),
    "private home path": re.compile(rb"(?:/Users/|/home/)[A-Za-z0-9_.-]+/|[A-Za-z]:\\Users\\"),
    "private key material": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "credential in URL": re.compile(rb"https?://[^/\s:@]+:[^/\s@]{4,}@"),
    # Assembled at runtime so this file does not match its own pattern.
    "private dataset marker": re.compile("|".join(["private-ielts" + "-atlas", "/local" + "/media/", r"\.local" + "/media-map"]).encode()),
    "workspace path": re.compile((r"[A-Za-z]:[/\\]nguyen_ai" + r"_dan\b").encode(), re.IGNORECASE),
}


def allowed(rel: Path) -> bool:
    p = rel.parts
    name = rel.as_posix()
    if any(x in {".local", ".git", "node_modules", "dist", "dist-pages", "output", "__pycache__", ".claude", ".playwright-cli", "dan_chu", "ngoai_giao_cay_tre"} or x.startswith(".env") for x in p):
        return False
    if rel.suffix == ".bak":
        return False
    if len(p) == 1:
        return name in TOP
    if p[0] == "src":
        return rel.suffix in {".ts", ".tsx", ".css", ".svg"}
    if p[0] == "khung":
        if len(p) == 2:
            return p[1] in {"khung-manifest.json", "khung-fonts.css", "khung-theme.css", "icons.json", "NOTICE-KHUNG-GIAO-DIEN.txt"}
        if len(p) == 3 and p[1] == "fonts":
            return rel.suffix == ".ttf"
        if len(p) == 3 and p[1] == "icons":
            return rel.suffix == ".svg"
        return False
    if p[0] == "tests":
        return rel.suffix in {".json", ".ts", ".mjs"}
    if p[0] == "arena-worker":
        return name in {"arena-worker/README.md", "arena-worker/wrangler.toml", "arena-worker/src/index.js"}
    if p[0] == "scripts":
        return (len(p) == 2 and p[1] in SCRIPTS) or (len(p) == 3 and p[1] == "atlas" and p[2] in ATLAS_SCRIPTS)
    if p[0] == "docs":
        return (len(p) == 2 and rel.suffix == ".md") or (len(p) == 3 and p[1] == "assets" and rel.suffix in {".jpg", ".png", ".gif", ".webp", ".mp4"})
    if p[0] == "data":
        return len(p) == 2 and p[1] in {"word-atlas.json", "word-atlas.csv", "README.md"}
    if p[0] == ".github":
        return name in {
            ".github/workflows/static.yml",
            ".github/ISSUE_TEMPLATE/bug-report.md",
            ".github/ISSUE_TEMPLATE/word-correction.md",
            ".github/PULL_REQUEST_TEMPLATE.md",
        }
    if p[0] == "public":
        inner = p[1:]
        if len(inner) == 1:
            return inner[0] in {"favicon.svg", "manifest.webmanifest", "icon-512.png", "robots.txt", "sw.js"}
        if inner[0] == "sfx":
            return len(inner) == 2 and rel.suffix == ".mp3"
        if inner[0] == "brand":
            return len(inner) == 2 and rel.suffix in {".webp", ".jpg"}
        if inner[0] == "asr":
            return rel.suffix in {".js", ".mjs", ".wasm", ".onnx", ".json"}
        if inner[0] == "atlas":
            sub = inner[1:]
            if sub in {("index.json",), ("sentences-daily.json",), ("sentences-ielts.json",)}:
                return True
            if len(sub) == 2 and sub[0] == "entries":
                return re.fullmatch(r"\d+\.json", sub[1]) is not None
            if len(sub) == 2 and sub[0] in {"img", "thumb"}:
                return rel.suffix == ".webp"
            if len(sub) == 3 and sub[0] == "audio" and sub[1] in {"uk", "us", "ex", "ex2"}:
                return rel.suffix == ".mp3"
    return False


def secrets() -> list[bytes]:
    out = []
    for f in filter(None, os.environ.get("ATLAS_SECRET_FILES", "").split(os.pathsep)):
        for line in Path(f).read_text(errors="ignore").splitlines():
            v = line.split("=", 1)[-1].strip()
            if len(v) >= 16 and not v.startswith("http"):
                out.append(v.encode())
    return out


SKIP_DIRS = {".local", ".git", "node_modules", "dist", "dist-pages", "output", "__pycache__", ".claude", ".playwright-cli", "dan_chu", "ngoai_giao_cay_tre"}


def iter_public_files() -> list[Path]:
    out: list[Path] = []
    stack = [ROOT]
    while stack:
        cur = stack.pop()
        subdirs: list[Path] = []
        files_here: list[Path] = []
        with os.scandir(cur) as it:
            for entry in it:
                if entry.is_symlink():
                    continue
                if entry.is_dir(follow_symlinks=False):
                    if entry.name not in SKIP_DIRS and not entry.name.startswith(".env"):
                        subdirs.append(Path(entry.path))
                elif entry.is_file(follow_symlinks=False):
                    path = Path(entry.path)
                    if allowed(path.relative_to(ROOT)):
                        files_here.append(path)
        out.extend(sorted(files_here))
        stack.extend(sorted(subdirs, reverse=True))
    out.sort()
    return out


def _inspect_file(path: Path, exact: list[bytes], out: Path | None) -> tuple[str, int, str, str | None]:
    rel = path.relative_to(ROOT)
    data = path.read_bytes()
    problem: str | None = None
    if path.suffix in TEXT:
        hits = [label for label, rx in PATTERNS.items() if rx.search(data)]
        if any(s in data for s in exact):
            hits.append("exact secret match")
        if hits:
            problem = f"{rel}: {', '.join(hits)}"
    if problem is None and out is not None:
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(data)
    return rel.as_posix(), len(data), hashlib.sha256(data).hexdigest(), problem


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", help="Destination directory for full public export (default: dist/public-export)")
    ap.add_argument("--manifest-only", action="store_true", help="Scan and regenerate PUBLIC_MANIFEST.json in-place without copying assets")
    a = ap.parse_args()
    out: Path | None = None
    keep_git = False
    if not a.manifest_only:
        dist_root = (ROOT / "dist").resolve()
        out = (Path(a.out) if a.out else (dist_root / "public-export")).resolve()
        in_project = out == ROOT or ROOT in out.parents
        in_dist = out == dist_root or dist_root in out.parents
        if in_project and not in_dist:
            print("refusing to export inside the project (only dist/ is allowed inside the project)")
            return 2
        keep_git = (out / ".git").exists()
        if out.exists():
            for child in out.iterdir():
                if child.name == ".git":
                    continue
                shutil.rmtree(child) if child.is_dir() else child.unlink()
        out.mkdir(parents=True, exist_ok=True)
    exact = secrets()
    paths = iter_public_files()
    files, problems, total = [], [], 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        for rel_posix, size, digest, problem in pool.map(lambda p: _inspect_file(p, exact, out), paths):
            if problem:
                problems.append(problem)
                continue
            files.append({"path": rel_posix, "bytes": size, "sha256": digest})
            total += size
    if problems:
        print("blocked files:\n  " + "\n  ".join(problems))
        return 1
    manifest_target = (ROOT / "PUBLIC_MANIFEST.json") if out is None else (out / "PUBLIC_MANIFEST.json")
    manifest_target.write_text(json.dumps({"files": len(files), "bytes": total, "items": files}, indent=0), encoding="utf-8")
    summary = {"files": len(files), "megabytes": round(total / 1e6, 1)}
    if out is not None:
        try:
            summary["out"] = out.relative_to(ROOT).as_posix()
        except ValueError:
            summary["out"] = out.name
        summary["kept_git"] = keep_git
    else:
        summary["manifest"] = manifest_target.name
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
