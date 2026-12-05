"""Authenticate synthetic performance administrators using real MFA."""

import json
import sys
from pathlib import Path

import httpx
import pyotp

BASE_URL = "http://127.0.0.1:8049/api/v1"


def main() -> None:
    fixture_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])
    count = int(sys.argv[3])

    fixture = json.loads(fixture_path.read_text())

    if fixture.get("database") != "jhep249_perf":
        raise RuntimeError("Invalid performance fixture database.")

    administrators = fixture["administrators"]

    if not 1 <= count <= min(5, len(administrators)):
        raise RuntimeError("Insufficient administrator fixtures.")

    tokens = []

    with httpx.Client(
        base_url=BASE_URL,
        timeout=15,
        trust_env=False,
        follow_redirects=False,
    ) as client:
        for index, admin in enumerate(administrators[:count], 1):
            login = client.post(
                "/auth/login",
                json={
                    "email": admin["email"],
                    "password": admin["password"],
                },
            )

            if login.status_code != 200:
                raise RuntimeError(
                    f"Administrator {index}: login failed "
                    f"with HTTP {login.status_code}."
                )

            challenge = login.json()

            if challenge.get("mfa_required") is not True:
                raise RuntimeError("Expected an MFA challenge.")

            verification = client.post(
                "/auth/mfa/verify",
                headers={"Authorization": (f"Bearer {challenge['access_token']}")},
                json={"code": pyotp.TOTP(admin["totp_secret"]).now()},
            )

            if verification.status_code != 200:
                raise RuntimeError(
                    f"Administrator {index}: MFA failed "
                    f"with HTTP {verification.status_code}."
                )

            authenticated = verification.json()

            if (
                authenticated["learner"]["role"] != "administrator"
                or authenticated["learner"]["id"] != admin["id"]
                or authenticated.get("mfa_required")
                or authenticated.get("mfa_enrollment_required")
                or not authenticated.get("access_token")
            ):
                raise RuntimeError("Invalid administrator session.")

            tokens.append(authenticated["access_token"])

            print(f"Administrator {index}: authenticated with MFA")

    if len(set(tokens)) != count:
        raise RuntimeError("Administrator sessions are not unique.")

    output_path.write_text(
        json.dumps(
            {
                "database": "jhep249_perf",
                "tokens": tokens,
            }
        ),
        encoding="utf-8",
    )

    output_path.chmod(0o600)

    print(f"Prepared {count} administrator sessions.")


if __name__ == "__main__":
    main()
