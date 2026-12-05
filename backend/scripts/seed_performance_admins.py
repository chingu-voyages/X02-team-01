"""Provision synthetic MFA-enrolled performance administrators."""

from __future__ import annotations

import argparse
import json
import os
import secrets
from pathlib import Path
from uuid import uuid4

import pyotp
from sqlmodel import Session

from app.core.security import hash_password
from app.db.session import engine
from app.models import User
from app.services.mfa_service import (
    begin_enrollment,
    confirm_enrollment,
    has_usable_enrollment,
    mfa_configured,
)
from scripts.seed_performance import require_performance_database

MAX_ADMINS = 20


def seed_administrators(count: int) -> dict:
    require_performance_database()

    if not 1 <= count <= MAX_ADMINS:
        raise ValueError("Administrator count must be between 1 and 20.")

    if not mfa_configured():
        raise RuntimeError("MFA encryption key is not configured.")

    run_id = uuid4().hex[:12]
    administrators = []

    for number in range(1, count + 1):
        user_id = uuid4()
        email = f"jhep249-admin-{run_id}-{number:02d}@example.test"
        password = f"JhepAdmin1!{secrets.token_urlsafe(18)}"

        with Session(engine) as session:
            administrator = User(
                id=user_id,
                email=email,
                full_name=f"Performance Administrator {number:02d}",
                role="administrator",
                is_verified=True,
                hashed_password=hash_password(password),
            )

            session.add(administrator)
            session.commit()
            session.refresh(administrator)

            enrollment = begin_enrollment(
                session,
                actor=administrator,
            )

            secret = enrollment["secret"]

            confirm_enrollment(
                session,
                actor=administrator,
                code=pyotp.TOTP(secret).now(),
            )

            if not has_usable_enrollment(administrator):
                raise RuntimeError("Administrator MFA enrollment failed.")

            administrators.append(
                {
                    "id": str(user_id),
                    "email": email,
                    "password": password,
                    "totp_secret": secret,
                }
            )

    return {
        "run_id": run_id,
        "database": "jhep249_perf",
        "administrator_count": count,
        "administrators": administrators,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local", action="store_true")
    parser.add_argument("--admins", type=int, default=5)
    parser.add_argument("--output", type=Path, required=True)

    args = parser.parse_args()

    if not args.confirm_local:
        parser.error("--confirm-local is required.")

    if not 1 <= args.admins <= MAX_ADMINS:
        parser.error("--admins must be between 1 and 20.")

    require_performance_database()

    os.umask(0o077)
    args.output.parent.mkdir(parents=True, exist_ok=True)

    if args.output.exists():
        parser.error("Output already exists.")

    with args.output.open("x", encoding="utf-8") as output:
        try:
            fixture = seed_administrators(args.admins)
            json.dump(fixture, output, indent=2)
            output.write("\n")
        except BaseException:
            args.output.unlink(missing_ok=True)
            raise

    print(f"Created {args.admins} MFA-enrolled administrators.")
    print(f"Credentials saved to: {args.output}")


if __name__ == "__main__":
    main()
