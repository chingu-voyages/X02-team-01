"""Administrator-only, read-only audit log API (JHEP-111)."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlmodel import Session

from app.api.deps import require_administrator
from app.db.session import get_session
from app.schemas.audit_log import (
    AuditAction,
    AuditLogPage,
    AuditLogQuery,
    AuditOutcome,
)
from app.services.audit_identity_service import resolve_account_names
from app.services.audit_log_service import list_audit_events
from app.services.audit_question_context import resolve_question_context

router = APIRouter(dependencies=[Depends(require_administrator)])


@router.get("", response_model=AuditLogPage)
def get_audit_log(
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    date_from: Annotated[
        date | None, Query(description="Inclusive UTC start date")
    ] = None,
    date_to: Annotated[date | None, Query(description="Inclusive UTC end date")] = None,
    action: AuditAction | None = None,
    actor_id: UUID | None = None,
    actor_search: Annotated[
        str | None, Query(max_length=255, description="Current actor name or email")
    ] = None,
    outcome: AuditOutcome | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuditLogPage:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(422, detail="Start date cannot be after end date")
    response.headers["Cache-Control"] = "private, no-store"
    page = list_audit_events(
        session,
        AuditLogQuery(
            date_from=date_from,
            date_to=date_to,
            action=action,
            actor_id=actor_id,
            actor_search=actor_search,
            outcome=outcome,
            limit=limit,
            offset=offset,
        ),
    )
    return resolve_question_context(session, resolve_account_names(session, page))
