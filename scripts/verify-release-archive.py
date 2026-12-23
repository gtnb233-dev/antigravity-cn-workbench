#!/usr/bin/env python3
"""Verify a built toolkit ZIP against the immutable upstream agarmor v3.5.1 manifest."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import sys
import zipfile

# Toolbox-maintained deltas on top of the immutable upstream v3.5.1 archive.
# Every other vendored file must match the upstream manifest byte-for-byte.
MAINTAINED_ARMOR_FILES = {
    'agarmor.config.json': '8e497b07729718cc68b7fda39b89b2b16e36b3ffc9fe37a5d5468c95b03358ca',
    'src/layers/outbound.mjs': 'd26e4b0cd92cff293207ca1350f087a9477b5817ba9523235fc60108a6e25e69',
    'tests/banner.test.mjs': 'aaace2bef0cfc23e7a1dec3b9ba14645a4d8adb7981037a9388c99a79c202608',
    'src/layers/divert.mjs': 'ebe253d45657899b3fdd94c04397197987d65ab769410ec79784377a1ec5c0ab',
    'tests/passthrough-stream.test.mjs': '27848a172edc76b9db9f86e62a3bd4d39cdea44dadddad54e9c0ce88a47003dc',
    'tests/divert.test.mjs': 'ff344f82c2d146a1853db9d4cae2e749b0696b325f692e7d4656257b5c6d351a',
}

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
            wanted = MAINTAINED_ARMOR_FILES.get(rel, expected)
            if actual != wanted:
                errors.append(f'content mismatch: {rel}: {actual} != {wanted}')
        # v1.1.0 also adds a maintained regression test that is not in the upstream manifest.
        for rel, wanted in MAINTAINED_ARMOR_FILES.items():
            if rel in manifest['files']:
                continue
            member = f'{prefix}vendor/agarmor/{rel}'
            if member not in names:
                errors.append(f'missing maintained file: {rel}')
            elif hashlib.sha256(z.read(member)).hexdigest() != wanted:
                errors.append(f'maintained addition mismatch: {rel}')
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
    print(f'archive verified: {archive} ({archive.stat().st_size} B); agarmor {manifest["version"]}: {len(manifest["files"])}/{len(manifest["files"])} files, content hashes match ({len(MAINTAINED_ARMOR_FILES)} maintained entries incl. {len(MAINTAINED_ARMOR_FILES) - len(set(MAINTAINED_ARMOR_FILES) & set(manifest['files']))} additions)')

if __name__ == '__main__':
    main()
