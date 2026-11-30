"""Package the Windows browser version without bundling executable files."""

import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
dist = root / 'dist'
dist.mkdir(exist_ok=True)
versioned = dist / f'Bel_Buah_Windows-v{version}.zip'
files = [root / name for name in ('README.md', 'package.json', 'server.mjs',
                                 'Mulai_Bel_Buah.cmd', 'windows/start-local.mjs')]
files.extend(sorted(path for path in (root / 'public').rglob('*') if path.is_file()))
with ZipFile(versioned, 'w', compression=ZIP_DEFLATED) as archive:
    for path in files:
        archive.write(path, path.relative_to(root).as_posix())
with ZipFile(versioned) as archive:
    if archive.testzip() is not None:
        raise SystemExit('Windows ZIP did not pass integrity checks')
(dist / 'Bel_Buah_Windows.zip').write_bytes(versioned.read_bytes())
print(versioned)
