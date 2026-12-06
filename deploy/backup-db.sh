#!/usr/bin/env bash
# Usage: backup-db.sh ENV_FILE PROJECT OUTPUT.dump
set -euo pipefail
[[ $# == 3 ]] || { echo 'Usage: backup-db.sh ENV_FILE PROJECT OUTPUT.dump' >&2; exit 2; }
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
env_file=$(realpath "$1")
project=$2
output=$(realpath -m "$3")
[[ -f "$env_file" && -n "$project" && ! -e "$output" && ! -L "$output" ]] || { echo 'Invalid input or output already exists.' >&2; exit 1; }
# Require a destination outside the source/release tree.
[[ "$output" != "$root" && "$output" != "$root/"* ]] || { echo 'Keep backups outside the application directory.' >&2; exit 1; }
[[ -d $(dirname "$output") ]] || { echo 'Create a private backup directory first.' >&2; exit 1; }
cd "$root"
# Shell variables otherwise override the explicit environment file.
while IFS= read -r key; do unset "$key"; done < <(sed -nE 's/^([A-Z][A-Z0-9_]*)=.*/\1/p' deploy/production.env.example)
unset COMPOSE_PROFILES
compose_file=compose.production.yaml
[[ -f $compose_file ]] || compose_file=compose.yaml
compose=(docker compose --env-file "$env_file" -f "$compose_file" -p "$project")
umask 077
tmp=$(mktemp "$(dirname "$output")/.jhep-backup.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
"${compose[@]}" exec -T postgres sh -ec 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges' > "$tmp"
[[ -s "$tmp" ]]
# Validate archive header/table of contents before publishing the file.
"${compose[@]}" exec -T postgres pg_restore --list < "$tmp" >/dev/null
ln "$tmp" "$output" # atomic no-clobber publication on the same filesystem
printf 'Database backup created: %s\n' "$output"
