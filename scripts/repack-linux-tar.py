#!/usr/bin/env python3
"""Repack electron-builder's linux-unpacked directory into a .tar.gz with correct Unix permissions.
Useful when building on Windows, where NTFS does not store Unix executable bits.
"""
import os
import sys
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "release" / "linux-unpacked"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "release" / "Flumi-Plus-1.0.0-linux-x64.tar.gz"
top_name = "Flumi-Plus-1.0.0-linux-x64"

EXEC_FILES = {"flumi-plus", "chrome_crashpad_handler", "chrome-sandbox"}
EXEC_SUFFIXES = (".so", ".so.1")

if not src.is_dir():
    raise SystemExit(f"Source directory not found: {src}")

tmp = out.with_suffix(out.suffix + ".tmp")
with tarfile.open(tmp, "w:gz", compresslevel=6) as tf:
    # root folder
    dinfo = tarfile.TarInfo(top_name)
    dinfo.type = tarfile.DIRTYPE
    dinfo.mode = 0o755
    dinfo.mtime = 1700000000
    tf.addfile(dinfo)

    for dirpath, dirnames, filenames in os.walk(src):
        dirnames.sort()
        filenames.sort()
        rel_dir = Path(dirpath).relative_to(src)
        for d in dirnames:
            rel = (rel_dir / d).as_posix()
            full = Path(dirpath) / d
            info = tarfile.TarInfo(f"{top_name}/{rel}")
            if full.is_symlink():
                info.type = tarfile.SYMTYPE
                info.linkname = os.readlink(full)
            else:
                info.type = tarfile.DIRTYPE
                info.mode = 0o755
            info.mtime = 1700000000
            tf.addfile(info)
        for f in filenames:
            rel = (rel_dir / f).as_posix()
            full = Path(dirpath) / f
            if full.is_symlink():
                info = tarfile.TarInfo(f"{top_name}/{rel}")
                info.type = tarfile.SYMTYPE
                info.linkname = os.readlink(full)
                info.mode = 0o777
                info.mtime = 1700000000
                tf.addfile(info)
                continue
            if f == "chrome-sandbox":
                mode = 0o4755
            elif f in EXEC_FILES or any(f.endswith(s) for s in EXEC_SUFFIXES):
                mode = 0o755
            else:
                mode = 0o644
            info = tarfile.TarInfo(f"{top_name}/{rel}")
            info.size = full.stat().st_size
            info.mode = mode
            info.mtime = 1700000000
            with open(full, "rb") as fh:
                tf.addfile(info, fh)

tmp.replace(out)
print(f"Wrote {out} ({out.stat().st_size / 1024 / 1024:.1f} MB)")
with tarfile.open(out, "r:gz") as tf:
    for m in tf.getmembers():
        if m.name.split("/")[-1] in ("flumi-plus", "chrome-sandbox", "chrome_crashpad_handler", "app.asar"):
            print(oct(m.mode), m.name)
