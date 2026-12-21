#!/usr/bin/env python3
"""Verify a built toolkit ZIP against the immutable upstream agarmor v3.5.1 manifest."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import sys
import zipfile

LOCAL_ARMOR_CONFIG_SHA256 = '49a6ea8475e81bbcdb235d9d4deb4934f77106ecbeaed51753686b0a2788b9a3'

def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit('usage: verify-release-archive.py ZIP VERSION')
    archive, version = Path(sys.argv[1]), sys.argv[2]
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root / 'tests' / 'agarmor-v3.5.1-upstream.json').read_text(encoding='utf-8'))
    prefix = f'antigravity-cn-toolbox-v{version}/'
    errors: list[str] = []
    with zipfile.ZipFile(archive) as z:
        bad = z.testzip()
        if bad:
            errors.append(f'corrupt CRC: {bad}')
        names = set(z.namelist())
        for rel, expected in manifest['files'].items():
            member = f'{prefix}vendor/agarmor/{rel}'
            if member not in names:
                errors.append(f'missing vendored file: {rel}')
                continue
            actual = hashlib.sha256(z.read(member)).hexdigest()
            wanted = LOCAL_ARMOR_CONFIG_SHA256 if rel == 'agarmor.config.json' else expected
            if actual != wanted:
                errors.append(f'content mismatch: {rel}: {actual} != {wanted}')
        try:
            pkg = json.loads(z.read(prefix + 'package.json').decode('utf-8-sig'))
            if pkg.get('version') != version:
                errors.append(f"package version {pkg.get('version')} != {version}")
            armor_pkg = json.loads(z.read(prefix + 'vendor/agarmor/package.json').decode('utf-8-sig'))
            if armor_pkg.get('version') != manifest['version']:
                errors.append(f"armor version {armor_pkg.get('version')} != {manifest['version']}")
        except (KeyError, ValueError) as exc:
            errors.append(f'invalid archive metadata: {exc}')
    if errors:
        raise SystemExit('release archive verification failed:\n' + '\n'.join(errors))
    print(f'archive verified: {archive} ({archive.stat().st_size} B); agarmor {manifest["version"]}: {len(manifest["files"])}/{len(manifest["files"])} files, content hashes match')

if __name__ == '__main__':
    main()
