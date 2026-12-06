#!/usr/bin/env bash
# Restore into a NEW database only. Never drop or replace an existing database.
set -euo pipefail
[[ $# == 5 && $5 == --confirm-new-database ]] || { echo 'Usage: restore-db.sh ENV_FILE PROJECT INPUT.dump NEW_DB --confirm-new-database' >&2; exit 2; }
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
env_file=$(realpath "$1")
project=$2
archive=$(realpath "$3")
target=$4
[[ -f "$env_file" && -s "$archive" && -n "$project" && "$target" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo 'Invalid environment, archive, or database name.' >&2; exit 1; }
cd "$root"
while IFS= read -r key; do unset "$key"; done < <(sed -nE 's/^([A-Z][A-Z0-9_]*)=.*/\1/p' deploy/production.env.example)
unset COMPOSE_PROFILES
compose_file=compose.production.yaml
[[ -f $compose_file ]] || compose_file=compose.yaml
compose=(docker compose --env-file "$env_file" -f "$compose_file" -p "$project")
"${compose[@]}" exec -T postgres pg_restore --list < "$archive" >/dev/null
# createdb fails if the name already exists; no destructive fallback.
"${compose[@]}" exec -T postgres sh -ec 'test "$1" != "$POSTGRES_DB" || { echo "Refusing configured application database" >&2; exit 1; }; createdb -U "$POSTGRES_USER" -- "$1"' sh "$target"
if ! "${compose[@]}" exec -T postgres sh -ec 'pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U "$POSTGRES_USER" -d "$1"' sh "$target" < "$archive"; then
  echo 'Restore failed; the newly created database is left for operator inspection. No existing database was replaced.' >&2
  exit 1
fi
printf 'Restore completed into new database %s. Application target unchanged.\n' "$target"
