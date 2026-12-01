"""Resolve current account labels for administrator audit reads only."""

from sqlmodel import Session, col, select

from app.models.user import User
from app.schemas.audit_log import AuditLogPage, AuditTargetType


def resolve_account_names(session: Session, page: AuditLogPage) -> AuditLogPage:
    """Resolve only names for accounts referenced by this bounded result page.

    The durable audit event still contains IDs, not personal-data snapshots.
    Deleted accounts and empty names deliberately resolve to None. The target
    lookup is restricted to account events, never question or import UUIDs.
    """
    account_ids = {item.actor_id for item in page.items if item.actor_id is not None}
    account_ids.update(
        item.target_id
        for item in page.items
        if item.target_type == AuditTargetType.ACCOUNT and item.target_id is not None
    )
    if not account_ids:
        return page

    rows = session.exec(
        select(User.id, User.full_name, User.role).where(col(User.id).in_(account_ids))
    ).all()
    names = {account_id: name.strip() or None for account_id, name, _ in rows}
    roles = {account_id: role for account_id, _, role in rows}
    items = [
        item.model_copy(
            update={
                "actor_name": names.get(item.actor_id) if item.actor_id else None,
                "actor_current_role": roles.get(item.actor_id)
                if item.actor_id
                else None,
                "target_account_name": (
                    names.get(item.target_id)
                    if item.target_type == AuditTargetType.ACCOUNT and item.target_id
                    else None
                ),
            }
        )
        for item in page.items
    ]
    return page.model_copy(update={"items": items})
