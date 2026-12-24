#!/usr/bin/env python3
"""Verify a built toolkit ZIP against the immutable upstream agarmor v3.5.4 manifest."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import sys
import zipfile

# Toolbox-maintained deltas on top of the immutable upstream v3.5.4 archive.
# Every other vendored file must match the upstream manifest byte-for-byte.
MAINTAINED_ARMOR_FILES = {
    'agarmor.config.json': '9e8db64af489267139e1bb588a3d986b0bdf0dc5b266eb9583bd942c3144f558',
    'src/layers/outbound.mjs': '0db3a3d09c8279df8bb95cb66fc4b3dc1aca89b5a8c300850a830c758580a543',
    'tests/banner.test.mjs': '96e83cf1fdb45711d6914f5a933aa29422a1f32402dc85637fbf475a16204493',
    'src/layers/divert.mjs': '83cd4b82be564ccc6d04d4f3fd4de1c014ed508b83dc3cb9c55a57ab7e414f9b',
    'src/layers/scoped-armor.mjs': '01d793df5abda34b16582360a52439d004bf25e801c5fe81b7d571f9c82f1476',
    'src/layers/scoped-rebuild.mjs': 'a413290a968d47d17d4b52f33eef81c6b5d829fd5fa8b42699dfb3ce8d0a9c32',
    'tests/passthrough-stream.test.mjs': '27848a172edc76b9db9f86e62a3bd4d39cdea44dadddad54e9c0ce88a47003dc',
    'tests/divert.test.mjs': 'ff344f82c2d146a1853db9d4cae2e749b0696b325f692e7d4656257b5c6d351a',
    'tests/scoped-armor.test.mjs': '44c8807f818c828008a5c55bb923dd8ebbac0d629154c62f8ddb013cbacf9aeb',
}

def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit('usage: verify-release-archive.py ZIP VERSION')
    archive, version = Path(sys.argv[1]), sys.argv[2]
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root / 'tests' / 'agarmor-v3.5.4-upstream.json').read_text(encoding='utf-8'))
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
        # Maintained modules/tests that are intentionally outside the upstream manifest.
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
