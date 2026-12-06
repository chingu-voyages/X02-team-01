#!/usr/bin/env bash
# Build a source-inclusive portable release from a committed Git revision.
set -euo pipefail
umask 077
[[ $# -ge 1 && $# -le 3 ]] || { echo 'Usage: bash deploy/package-release.sh VERSION [OUTPUT_DIR] [GIT_REF]' >&2; exit 2; }
version=$1
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9]+([.-][a-zA-Z0-9]+)*)?$ && ${#version} -le 100 ]] || { echo 'Use a version such as v1.0.0-rc.1' >&2; exit 2; }
root=$(git -C "$(dirname -- "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
cd "$root"
git diff --quiet && git diff --cached --quiet || { echo 'Commit tracked changes before packaging.' >&2; exit 1; }
sha=$(git rev-parse --verify --end-of-options "${3:-HEAD}^{commit}")
epoch=$(git show -s --format=%ct "$sha")
out=$(realpath -m -- "${2:-$HOME/jhep-releases}")
[[ $out != "$root" && $out != "$root/"* ]] || { echo 'Output must be outside the repository.' >&2; exit 1; }
mkdir -p -- "$out"
name="job-hackers-exam-$version.tar.gz"
[[ ! -e "$out/$name" && ! -L "$out/$name" && ! -e "$out/$name.sha256" && ! -L "$out/$name.sha256" ]] || { echo 'Release already exists; choose a new version or output directory.' >&2; exit 1; }
work=$(mktemp -d)
# Stage publication on the destination filesystem for atomic no-clobber links.
publish=$(mktemp -d "$out/.jhep-publish.XXXXXXXX")
trap 'rm -rf -- "$work" "$publish"' EXIT
paths=(frontend backend docs deploy proxy performance compose.production.yaml README.md)
for path in .gitignore AGENTS.md LICENSE LICENSE.md LICENSE.txt COPYING NOTICE NOTICE.md .github/workflows; do
  if git cat-file -e "$sha:$path" 2>/dev/null; then paths+=("$path"); fi
done
git archive --format=tar "$sha" -- "${paths[@]}" > "$work/source.tar"
mkdir "$work/stage"
python3 - "$work/source.tar" "$work/stage" "$version" "$sha" <<'PY'
import hashlib
import pathlib
import re
import shutil
import sys
import tarfile

archive, stage, version, sha = sys.argv[1:]
root = pathlib.Path(stage)
excluded = []
blocked_dirs = {'.git', '.venv', 'venv', 'node_modules', '.next', 'coverage', '.pytest_cache', '.ruff_cache', '__pycache__', 'test-results', 'playwright-report', '.idea'}
with tarfile.open(archive) as tf:
    for member in tf:
        p = pathlib.PurePosixPath(member.name)
        if p.is_absolute() or '..' in p.parts or not p.parts:
            raise SystemExit('Unsafe archive path')
        if not (member.isfile() or member.isdir()):
            raise SystemExit(f'Review non-regular tracked entry: {p}')
        name = p.name.lower()
        skip = (
            any(part.lower() in blocked_dirs for part in p.parts)
            or (name.startswith('.env') and name != '.env.example')
            or (len(p.parts) >= 2 and p.parts[0] == 'performance' and p.parts[1] in {'credentials', 'results'})
            or name.endswith(('.pem', '.key', '.p12', '.pfx', '.dump', '.backup', '.sqlite', '.sqlite3', '.db', '.log', '.sql.gz'))
            or name in {'credentials.json', 'secrets.json', 'id_rsa', 'id_ed25519'}
        )
        if skip:
            excluded.append(str(p))
            continue
        dest = root.joinpath(*p.parts)
        if member.isdir():
            dest.mkdir(parents=True, exist_ok=True)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            with tf.extractfile(member) as src, dest.open('xb') as dst:
                shutil.copyfileobj(src, dst)
            dest.chmod(0o755 if member.mode & 0o111 else 0o644)

required = ['compose.production.yaml', 'deploy/production.env.example', 'deploy/release-README.md', 'deploy/backup-db.sh', 'deploy/restore-db.sh', 'frontend/Dockerfile', 'frontend/package-lock.json', 'backend/Dockerfile', 'backend/requirements-runtime.txt', 'backend/scripts/bootstrap_admin.py', 'backend/scripts/run_short_answer_ai_worker.py', 'proxy/Caddyfile', 'docs/HANDOVER.md']
for rel in required:
    if not (root / rel).is_file():
        raise SystemExit(f'Missing required tracked file: {rel}')

# Use the existing production configuration, with distinct versioned app image tags.
compose = (root / 'compose.production.yaml').read_text()
for service in ('backend', 'frontend'):
    old = f'jhep-portable-{service}:local'
    if old not in compose:
        raise SystemExit(f'Expected image tag not found: {old}; review Compose changes')
    compose = compose.replace(old, f'jhep-portable-{service}:{version}')
(root / 'compose.yaml').write_text(compose)
(root / 'compose.production.yaml').unlink()
shutil.copyfile(root / 'deploy/production.env.example', root / '.env.example')
# Fail closed if the production template contains actual secrets.
secret_vars = {'POSTGRES_PASSWORD','JWT_SECRET_KEY','MFA_ENCRYPTION_KEY','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','EMAIL_API_KEY','EMAIL_SMTP_PASSWORD','WORKER_JWT_SECRET_KEY','OPENAI_API_KEY'}
for line in (root / '.env.example').read_text().splitlines():
    k, sep, v = line.partition('=')
    if sep and k.strip() in secret_vars and v.strip():
        raise SystemExit(f'Nonempty secret template field: {k}')
(root / 'README.md').rename(root / 'README.source.md')
shutil.copyfile(root / 'deploy/release-README.md', root / 'README.md')
for dirname, content in {
    'database': '# Database\n\nPostgreSQL 17 is defined in the root compose.yaml. Schema migrations live in backend/alembic. The API applies migrations at startup. See ../docs/docker-recovery.md for backup and restore. No database dump or user data is distributed.\n',
    'data': '# Persistent data\n\nApplication code is separate from writable data. PostgreSQL and Caddy state are held in Docker-managed named volumes, not this directory. Keep the same Compose project name on upgrades. Never remove live volumes. R2 media is external; database backups must be stored privately outside the release directory. See ../docs/docker-recovery.md.\n',
}.items():
    directory = root / dirname
    directory.mkdir()
    (directory / 'README.md').write_text(content)
(root / 'RELEASE_INFO.txt').write_text(f'Version: {version}\nSource commit: {sha}\nDistribution: source-inclusive Docker Compose (online build/pull)\nApproval and test evidence must be recorded separately for this exact commit.\n')

# The staging parent remains private (umask 077), but packaged source must
# be traversable/readable by non-root container runtime users.
for path in [root, *root.rglob('*')]:
    if path.is_dir():
        path.chmod(0o755)
    elif path.is_file():
        path.chmod(0o755 if path.stat().st_mode & 0o111 else 0o644)

# Conservative tripwires for common real credential formats. Not a complete secret audit.
patterns = [re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----'), re.compile(rb'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}|AKIA[A-Z0-9]{16}|re_[A-Za-z0-9_]{30,})\b')]
files = sorted(p for p in root.rglob('*') if p.is_file())
for path in files:
    if path.stat().st_size <= 20_000_000:
        data = path.read_bytes()
        if any(pattern.search(data) for pattern in patterns):
            raise SystemExit(f'Potential credential pattern in {path.relative_to(root)}; review locally before release (value not printed).')
with (root / 'MANIFEST.sha256').open('w') as f:
    for path in files:
        rel = path.relative_to(root).as_posix()
        if '\n' in rel or '\\' in rel:
            raise SystemExit('Unsupported manifest filename')
        with path.open('rb') as src:
            digest = hashlib.file_digest(src, 'sha256').hexdigest()
        f.write(f'{digest}  {rel}\n')
(root / 'MANIFEST.sha256').chmod(0o644)
print(f'Packaged {len(files)} files; excluded {len(excluded)} tracked entries by safety rules.')
for name in excluded:
    print(f'Excluded: {name}')
PY
# Normalize metadata for reproducibility from the same commit/version/toolchain.
# Archive contents are at the extraction root, not in an extra top-level directory.
tar --sort=name --mtime="@$epoch" --owner=0 --group=0 --numeric-owner --format=gnu -C "$work/stage" -cf - . | gzip -n > "$publish/$name"
(cd "$publish" && sha256sum "$name" > "$name.sha256")
# Verify a fresh extraction before publishing; no Docker services touched here.
mkdir "$work/verify"
tar --same-permissions -xzf "$publish/$name" -C "$work/verify"
# Check directory traversal as well as content checksums.
if [[ -n $(find "$work/verify" -type d ! -perm -005 -print -quit) ]]; then
  echo "Release contains inaccessible directories." >&2; exit 1
fi
(cd "$work/verify" && sha256sum --quiet -c MANIFEST.sha256)
ln -- "$publish/$name" "$out/$name"
if ! ln -- "$publish/$name.sha256" "$out/$name.sha256"; then
  echo 'Archive published but checksum sidecar could not be published; inspect output.' >&2; exit 1
fi
printf 'PASS: release archive and internal file checksums verified.\nSource commit: %s\nArchive: %s\nChecksum: %s\n' "$sha" "$out/$name" "$out/$name.sha256"
echo 'Next: test Docker startup from the extracted archive. Review tracked content for secrets and distribution rights before handoff.'
