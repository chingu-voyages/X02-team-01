"""Audit only the explicitly mapped, database-only administrative actions.

The outer APIRoute wrapper sees authentication/validation/authorization failures.
The synchronous endpoint wrapper owns the atomic business+audit transaction.
Using both boundaries avoids missing denials or logging the same attempt twice.
"""

from functools import wraps
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.deps import get_current_user
from app.db.session import get_session
from app.services.audit_action_service import (
    ACTION_SPECS,
    AuditAttempt,
    AuditCommitUncertainError,
    AuditUnavailableError,
    current_audit_attempt,
    execute_audited_action,
    record_failed_attempt,
    result_code_for_status,
    safe_uuid,
)


def _capture_session(session: Annotated[Session, Depends(get_session)]) -> None:
    attempt = current_audit_attempt.get()
    if attempt is not None:
        attempt.session = session


def _capture_actor(user=Depends(get_current_user)) -> None:  # noqa: B008
    attempt = current_audit_attempt.get()
    if attempt is not None:
        # Only a successfully authenticated database-backed user reaches here.
        # Never read identity from request JSON, query strings, or unverified JWTs.
        attempt.actor_id = safe_uuid(user.id)


def _new_failure_session():
    """Fallback for errors (e.g. malformed JSON) before dependency resolution."""
    from sqlmodel import Session as SQLModelSession

    from app.db.session import engine

    return SQLModelSession(engine)


def _record_failure(attempt: AuditAttempt, status_code: int) -> None:
    if attempt.committed or attempt.commit_attempted or attempt.failure_recorded:
        return
    code = result_code_for_status(status_code)
    if isinstance(attempt.session, Session):
        record_failed_attempt(attempt.session, attempt, code)
    else:
        with _new_failure_session() as session:
            record_failed_attempt(session, attempt, code)


def _unavailable_response(attempt: AuditAttempt) -> HTTPException:
    uncertain = attempt.commit_attempted
    return HTTPException(
        status_code=503,
        detail={
            "code": "AUDIT_OUTCOME_UNCERTAIN" if uncertain else "AUDIT_UNAVAILABLE",
            "message": (
                "Action completion could not be confirmed. Refresh the item and "
                "audit log before retrying."
                if uncertain
                else "The action was not completed because its required audit "
                "record could not be saved. Please try again later."
            ),
            "audit_event_id": str(attempt.id),
        },
        headers={"Cache-Control": "private, no-store"},
    )


def _wrap_endpoint(endpoint):
    if getattr(endpoint, "_jhep111_atomic_audit", False):
        return endpoint

    @wraps(endpoint)
    def audited_endpoint(*args, **kwargs):
        attempt = current_audit_attempt.get()
        if attempt is None:
            # Direct domain/unit-test invocation is not an HTTP attempt.
            return endpoint(*args, **kwargs)
        parent = kwargs.get("session")

        def operation(work):
            arguments = dict(kwargs)
            arguments["session"] = work
            return endpoint(*args, **arguments)

        return execute_audited_action(parent, attempt, operation)

    audited_endpoint._jhep111_atomic_audit = True
    return audited_endpoint


class AuditedAdminRoute(APIRoute):
    def __init__(self, path, endpoint, *, dependencies=None, **kwargs):
        self.audit_spec = (
            ACTION_SPECS.get(endpoint.__name__)
            if endpoint.__module__
            in {
                "app.api.v1.endpoints.admin",
                "app.api.v1.endpoints.question_imports",
                "app.api.v1.endpoints.question_import_actions",
            }
            else None
        )
        if self.audit_spec is not None:
            # Include-router may reconstruct a route. Keep our captures first and
            # wrap the endpoint only once; ordinary security guards stay in place.
            captures = {_capture_session, _capture_actor}
            dependencies = [
                Depends(_capture_session),
                Depends(_capture_actor),
                *[
                    dep
                    for dep in (dependencies or [])
                    if dep.dependency not in captures
                ],
            ]
            endpoint = _wrap_endpoint(endpoint)
        super().__init__(path, endpoint, dependencies=dependencies, **kwargs)

    def get_route_handler(self):
        original = super().get_route_handler()
        if self.audit_spec is None:
            return original
        spec = self.audit_spec

        async def audited_route(request: Request):
            attempt = AuditAttempt(
                spec=spec,
                target_id=safe_uuid(request.path_params.get(spec.path_parameter)),
            )
            token = current_audit_attempt.set(attempt)
            try:
                try:
                    response = await original(request)
                    if not attempt.committed:
                        # None of these routes returns an error Response directly.
                        # Fail closed if a later refactor accidentally bypasses the
                        # synchronous transaction wrapper.
                        raise AuditUnavailableError(
                            "The action did not record an outcome"
                        )
                    response.headers["Cache-Control"] = "private, no-store"
                    return response
                except AuditCommitUncertainError:
                    raise _unavailable_response(attempt) from None
                except AuditUnavailableError:
                    try:
                        await run_in_threadpool(_record_failure, attempt, 500)
                    except AuditUnavailableError:
                        pass  # The returned 503 explicitly discloses recording failure.
                    raise _unavailable_response(attempt) from None
                except Exception as exc:
                    status_code = (
                        exc.status_code
                        if isinstance(exc, StarletteHTTPException)
                        else 422
                        if isinstance(exc, RequestValidationError)
                        else 500
                    )
                    try:
                        await run_in_threadpool(_record_failure, attempt, status_code)
                    except AuditUnavailableError:
                        raise _unavailable_response(attempt) from None
                    if not isinstance(
                        exc, (StarletteHTTPException, RequestValidationError)
                    ):
                        raise HTTPException(
                            status_code=500,
                            detail="Unable to return the action result. Refresh the "
                            "item and audit log before retrying.",
                            headers={"Cache-Control": "private, no-store"},
                        ) from None
                    # Domain/status behavior is unchanged when recording works.
                    # A response-serialization error after a durable commit does
                    # not fabricate an additional failed business attempt.
                    raise
            finally:
                current_audit_attempt.reset(token)

        return audited_route
