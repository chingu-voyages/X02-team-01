# Portable deployment: initial administrator and recovery

These commands assume the repository layout and `compose.production.yaml`. In the distributed archive, use `compose.yaml` instead. Always use an explicit environment file and project name. Do not expose the server to learners until the first administrator and production integrations are verified.

## First administrator

After the database migrations and API are healthy, use a trusted SSH terminal. Confirm the intended account owner controls the email address. Never use local/demo seed scripts in production.

```sh
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod exec backend python -m scripts.bootstrap_admin --confirm-first-admin
```

Confirm the database target, type the confirmation phrase, and enter the administrator's email, name and a unique strong password interactively. The password is never a shell argument or printed. The command only works if the users table is empty, uses the normal password hashing/policy, and leaves MFA unenrolled; sign in and finish mandatory MFA enrollment before using admin routes. Have the account owner retain their password, authenticator and recovery codes. Use the normal authorized promotion process for additional administrators. This bootstrap is not a recovery or password-reset utility. If the database already has users, stop and arrange authorized operator recovery instead.

## Persistence and backup

PostgreSQL uses the Compose-managed `postgres_data` volume. Caddy's certificate state uses `caddy_data` and `caddy_config`. Ordinary container restarts/recreation preserve these volumes. Do not run `docker compose down -v`, volume pruning or delete Docker storage on a live installation.

Create a private backup directory **outside** the release/source tree. Example:

```sh
install -d -m 700 "$HOME/jhep-backups"
bash deploy/backup-db.sh .env.production jhep-prod "$HOME/jhep-backups/jhep-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

The helper uses `pg_dump` custom format and verifies the archive catalog. This is a logical database backup, not point-in-time recovery, and it does not include roles, R2 image objects, secrets or TLS state. Protect the archive as sensitive learner data: encrypt before off-host transfer, restrict access, and maintain an independent retention policy. Keep the stable MFA encryption key in the approved secret vault separately; losing it prevents restored MFA enrollment secrets from being decrypted. Record the matching release SHA and preserve R2 object keys and backups independently. Schedule recurring backups according to the owner's approved RPO; alert on failures and periodically test restoration. Backup frequency, off-host location, retention and RTO/RPO are not yet stakeholder-confirmed.

## Restore drill / recovery

Prefer an isolated replacement server or disposable Compose project with the same PostgreSQL major version and matching application release. Start only its PostgreSQL service, using separate credentials and no public ports. Restore to a **new** database name:

```sh
bash deploy/restore-db.sh .env.recovery jhep-recovery /secure/path/backup.dump jhep_restore --confirm-new-database
```

The helper refuses the currently configured database and fails if the requested new name exists; it never drops or overwrites a database. It restores the archive atomically into that newly created database. On failure inspect it before a separately authorized cleanup; never assume the production database should be replaced.

Verify migration revision, expected record counts, exam/answer integrity, MFA, media references and synthetic login/critical workflows on the isolated recovery environment. To test with the restored database, point the isolated API/worker configuration to the new database name and supply the corresponding original MFA key securely. Keep AI disabled and use a safe non-sending email configuration during recovery QA. Only switch real traffic after authorization, validation and a documented rollback plan. Do not use development seeds or load tests against restored real learner data. Record actual elapsed time and recoverable backup timestamp; a successful local drill is not proof of production RTO/RPO.
