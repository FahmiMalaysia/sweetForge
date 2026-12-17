#!/usr/bin/env python3
"""Add `version` field to each game in steamData.ts.
Inserts `version: 'X.Y.Z',` immediately after the `releaseDate: '...',` line for each game.
"""
import re
from pathlib import Path

path = Path('/home/z/my-project/steam-reimagined/data/steamData.ts')
src = path.read_text()

# 1. Add `version?: string;` to the Game interface (right after releaseDate field declaration).
# Find the line `  releaseDate: string;\n` inside interface Game, insert version field after.
new_src = re.sub(
    r'(  releaseDate: string;\n)',
    r'\1  version: string;\n',
    src,
    count=1,
)
assert new_src != src, "interface Game releaseDate field not found"

# 2. For each game object, add `version: 'X.Y.Z',` after the `releaseDate: '...',` line.
# Use a counter to give each game a different version.
versions = ['1.0.3', '1.2.1', '2.21', '1.0.4', '0.9.5', '1.0.2', '0.0.12', '1.0.0', '1.1.0']
counter = [0]

def add_version(match):
    line = match.group(0)
    idx = counter[0]
    v = versions[idx] if idx < len(versions) else '1.0.0'
    counter[0] += 1
    return line + f"\n    version: '{v}',"

# Match `    releaseDate: '...any text...',\n` (the data, not the interface decl).
# The interface decl is `  releaseDate: string;\n` (2 spaces, then `:`).
# The data is `    releaseDate: '...',\n` (4 spaces, then `:`).
new_src = re.sub(
    r"(    releaseDate: '[^']*?',\n)",
    add_version,
    new_src,
)

assert counter[0] >= 9, f"Only {counter[0]} games updated, expected 9+"

path.write_text(new_src)
print(f"Updated {counter[0]} games with version field")
