#!/usr/bin/env python3
"""
patch-game-hub-bundle.py — apply the fixes that live inside the GameHub
explorer bundle (public/game-hub/_next/static/chunks/app/page-*.js).

Why this exists: the explorer's SOURCE (cloud/game-hub-ui) is not in this repo,
only its compiled output. Three fixes must therefore be applied to the compiled
JavaScript:

  1. INSTALL downloads the game package. Previously installGame() saved the
     existing IndexedDB record's zipBlob (always empty), so an install never
     actually stored the game and Play could not work offline.
  2. Social requests (comments / votes) send X-Voter-Id, so the server can scope
     each vote and comment to its author instead of one shared "default-user"
     file that everyone overwrote.

Each replacement is asserted to match EXACTLY the expected number of times, so
the script refuses to touch a bundle it does not recognise. It is idempotent:
running it on an already-patched bundle does nothing.

Usage:  python3 scripts/patch-game-hub-bundle.py [path/to/page-*.js]
"""
import glob
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DEFAULT_GLOB = os.path.join(
    ROOT, "public", "game-hub", "_next", "static", "chunks", "app", "page-*.js"
)

# (description, old, new, expected_count_in_unpatched_bundle)
PATCHES = [
    (
        "install: download the package instead of reusing an empty record",
        'zipBlob:(null==o?void 0:o.zipBlob)||null',
        'zipBlob:(null==o?void 0:o.zipBlob)||await(async()=>{let z=await fetch("".concat(s,"/v1/users/").concat(n,"/objects/games/").concat(t,".aegame.zip"),{headers:{"X-User-Id":n}});if(!z.ok)throw Error("Muat turun pakej gagal ("+z.status+"). Perlukan internet untuk install.");return z.blob()})()',
        1,
    ),
    (
        "comments GET: send voter id",
        '".comments.json"),a=await fetch(t,{headers:{"X-User-Id":n}})',
        '".comments.json"),a=await fetch(t,{headers:{"X-User-Id":n,"X-Voter-Id":o()}})',
        1,
    ),
    (
        "reviews GET: send voter id (server returns the caller's own vote)",
        '".reviews.json"),a=await fetch(t,{headers:{"X-User-Id":n}})',
        '".reviews.json"),a=await fetch(t,{headers:{"X-User-Id":n,"X-Voter-Id":o()}})',
        1,
    ),
    (
        "comments PUT + reviews PUT: send voter id",
        '"Content-Type":"application/json","X-User-Id":n},body:l',
        '"Content-Type":"application/json","X-User-Id":n,"X-Voter-Id":o()},body:l',
        2,
    ),
]


def patch_file(path: str) -> str:
    with open(path, encoding="utf-8") as f:
        src = f.read()

    applied = []
    for desc, old, new, expected in PATCHES:
        n_old = src.count(old)
        n_new = src.count(new)
        if n_old == 0 and n_new >= 1:
            continue  # already patched
        if n_old != expected:
            sys.exit(
                f"[abort] {os.path.basename(path)}: '{desc}' expected {expected} "
                f"match(es), found {n_old}. Bundle differs from the one this script "
                f"was written for — no changes were written."
            )
        src = src.replace(old, new)
        applied.append(desc)

    if applied:
        with open(path, "w", encoding="utf-8") as f:
            f.write(src)
    return "\n".join(f"  + {d}" for d in applied) if applied else "  (already patched)"


def main() -> None:
    targets = sys.argv[1:] or glob.glob(DEFAULT_GLOB)
    if not targets:
        sys.exit("No game-hub page bundle found under public/game-hub.")
    for t in targets:
        print(f"{os.path.relpath(t, ROOT)}:")
        print(patch_file(t))


if __name__ == "__main__":
    main()
