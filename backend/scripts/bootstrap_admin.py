"""One-time, operator-only administrator provisioning for a fresh PostgreSQL DB."""

import argparse
import sys
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import text
from sqlmodel import Session, select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import engine
from app.models import User
from app.services.registration_service import validate_password


def bootstrap_first_admin(email: str, full_name: str, password: str) -> None:
    """Create one administrator only while the users table is empty."""
    try:
        email = str(TypeAdapter(EmailStr).validate_python(email.strip())).lower()
    except ValidationError:
        raise ValueError("Invalid administrator email.") from None
    full_name = full_name.strip()
    if not 1 <= len(full_name) <= 255 or len(email) > 255:
        raise ValueError("Invalid administrator name or email length.")
    if len(password) < 12:
        raise ValueError("Administrator password must be at least 12 characters.")
    validate_password(password)
    if not settings.mfa_encryption_key or len(settings.mfa_encryption_key) < 32:
        raise ValueError(
            "A stable MFA encryption secret of at least 32 characters is required."
        )
    with Session(engine) as session, session.begin():
        # Serialize against another bootstrap and ordinary user inserts.
        session.exec(text("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE"))
        if session.exec(select(User.id).limit(1)).first() is not None:
            raise RuntimeError("Bootstrap refused: users table is not empty.")
        session.add(
            User(
                email=email,
                full_name=full_name,
                hashed_password=hash_password(password),
                role="administrator",
                is_verified=True,
            )
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-first-admin", action="store_true")
    args = parser.parse_args()
    if not args.confirm_first_admin or not sys.stdin.isatty():
        parser.error(
            "Requires --confirm-first-admin and an interactive trusted terminal."
        )
    print(f"Target: {settings.postgres_host}/{settings.postgres_db}")
    print("Use only before opening a fresh deployment to learners.")
    print(
        "Confirm the recipient controls the email address; this offline step marks it verified."
    )
    if input("Type CREATE FIRST ADMIN to continue: ") != "CREATE FIRST ADMIN":
        parser.exit(1, "Cancelled.\n")
    email = input("Administrator email: ")
    name = input("Administrator full name: ")
    password = getpass("Administrator password: ")
    if password != getpass("Confirm password: "):
        parser.exit(1, "Passwords do not match.\n")
    try:
        bootstrap_first_admin(email, name, password)
    except (ValueError, RuntimeError) as exc:
        parser.exit(1, f"{exc}\n")
    except Exception:  # noqa: BLE001 - do not disclose SQL or account credentials
        parser.exit(
            1, "Bootstrap failed; inspect database connectivity and migrations.\n"
        )
    print("First administrator created. Sign in and complete mandatory MFA enrollment.")


if __name__ == "__main__":
    main()
