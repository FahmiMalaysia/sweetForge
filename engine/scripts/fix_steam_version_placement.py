#!/usr/bin/env python3
"""Fix the version field placement in steamData.ts.
Removes the empty line and puts version on its own line.
"""
import re
from pathlib import Path

path = Path('/home/z/my-project/steam-reimagined/data/steamData.ts')
src = path.read_text()

# Fix the broken pattern: `releaseDate: '...',\n\n    version: 'X.Y.Z',    reviewStatus:`
# Replace with: `releaseDate: '...',\n    version: 'X.Y.Z',\n    reviewStatus:`
new_src = re.sub(
    r"(    releaseDate: '[^']*?',)\n\n    version: '([^']*)',\s+",
    r"\1\n    version: '\2',\n    ",
    src,
)

assert new_src != src, "Pattern not found to fix"

path.write_text(new_src)
print("Fixed version field placement")
