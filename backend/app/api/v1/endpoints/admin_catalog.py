"""Administrative certification and category endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.api.deps import require_administrator
from app.db.session import get_session
from app.models.user import User
from app.schemas.admin_category import (
    AdminCategoryList,
    AdminCategoryOut,
    CategoryCreate,
    CategoryPublicationUpdate,
)
from app.schemas.admin_certification import (
    CertificationCreate,
    CertificationList,
    CertificationOut,
    CertificationPublicationUpdate,
)
from app.services.admin_category_service import (
    AdminCategoryNotFoundError,
    CategoryCertificationNotFoundError,
    CategoryNameConflictError,
    create_category,
    list_categories,
    set_category_publication,
)
from app.services.admin_certification_service import (
    CertificationCodeConflictError,
    CertificationNotFoundError,
    create_certification,
    list_certifications,
    set_certification_publication,
)


def _category_response(
    category,
) -> AdminCategoryOut:
    return AdminCategoryOut(
        id=category.id,
        certification_id=category.certification_id,
        certification_name=category.certification_name,
        name=category.name,
        is_published=category.is_published,
    )


def _certification_response(
    certification,
) -> CertificationOut:
    return CertificationOut(
        id=certification.id,
        name=certification.name,
        code=certification.code,
        passing_threshold_pct=(certification.passing_threshold_pct),
        feedback_mode=certification.feedback_mode,
        is_published=certification.is_published,
    )


def list_managed_certifications(
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> CertificationList:
    records = list_certifications(session)

    return CertificationList(
        items=[_certification_response(item) for item in records],
        count=len(records),
    )


def create_managed_certification(
    payload: CertificationCreate,
    _administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> CertificationOut:
    try:
        certification = create_certification(
            session,
            payload,
        )

    except CertificationCodeConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return _certification_response(certification)


def update_certification_publication(
    certification_id: UUID,
    payload: CertificationPublicationUpdate,
    _administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> CertificationOut:
    try:
        certification = set_certification_publication(
            session,
            certification_id,
            is_published=payload.is_published,
        )

    except CertificationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Certification not found",
        ) from exc

    return _certification_response(certification)


def list_managed_categories(
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    certification_id: UUID | None = None,
) -> AdminCategoryList:
    records = list_categories(
        session,
        certification_id=certification_id,
    )

    return AdminCategoryList(
        items=[_category_response(item) for item in records],
        count=len(records),
    )


def create_managed_category(
    payload: CategoryCreate,
    _administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> AdminCategoryOut:
    try:
        category = create_category(
            session,
            payload,
        )

    except CategoryCertificationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Certification not found",
        ) from exc

    except CategoryNameConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return _category_response(category)


def update_category_publication(
    category_id: UUID,
    payload: CategoryPublicationUpdate,
    _administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> AdminCategoryOut:
    try:
        category = set_category_publication(
            session,
            category_id,
            is_published=payload.is_published,
        )

    except AdminCategoryNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found",
        ) from exc

    except CategoryCertificationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Certification not found",
        ) from exc

    return _category_response(category)


def register_catalog_routes(router: APIRouter) -> None:
    """Register endpoints on the protected admin router."""
    router.get(
        "/certifications",
        response_model=CertificationList,
    )(list_managed_certifications)

    router.post(
        "/certifications",
        response_model=CertificationOut,
        status_code=status.HTTP_201_CREATED,
    )(create_managed_certification)

    router.patch(
        "/certifications/{certification_id}/publication",
        response_model=CertificationOut,
    )(update_certification_publication)

    router.get(
        "/categories",
        response_model=AdminCategoryList,
    )(list_managed_categories)

    router.post(
        "/categories",
        response_model=AdminCategoryOut,
        status_code=status.HTTP_201_CREATED,
    )(create_managed_category)

    router.patch(
        "/categories/{category_id}/publication",
        response_model=AdminCategoryOut,
    )(update_category_publication)
