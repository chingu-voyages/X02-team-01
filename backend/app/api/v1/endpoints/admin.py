"""Role-protected administrative API routes."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlmodel import Session

from app.api.audit_route import AuditedAdminRoute
from app.api.deps import (
    get_current_user,
    require_administrator,
    require_contributor_or_administrator,
)
from app.api.v1.endpoints.admin_catalog import (
    _category_response as _category_response,
)
from app.api.v1.endpoints.admin_catalog import (
    _certification_response as _certification_response,
)
from app.api.v1.endpoints.admin_catalog import (
    create_managed_category as create_managed_category,
)
from app.api.v1.endpoints.admin_catalog import (
    create_managed_certification as create_managed_certification,
)
from app.api.v1.endpoints.admin_catalog import (
    list_managed_categories as list_managed_categories,
)
from app.api.v1.endpoints.admin_catalog import (
    list_managed_certifications as list_managed_certifications,
)
from app.api.v1.endpoints.admin_catalog import (
    register_catalog_routes,
)
from app.api.v1.endpoints.admin_catalog import (
    update_category_publication as update_category_publication,
)
from app.api.v1.endpoints.admin_catalog import (
    update_certification_publication as update_certification_publication,
)
from app.api.v1.endpoints.admin_question_media import (
    _question_image_http_error as _question_image_http_error,
)
from app.api.v1.endpoints.admin_question_media import (
    _question_image_response as _question_image_response,
)
from app.api.v1.endpoints.admin_question_media import (
    _validated_question_image as _validated_question_image,
)
from app.api.v1.endpoints.admin_question_media import (
    add_managed_question_image as add_managed_question_image,
)
from app.api.v1.endpoints.admin_question_media import (
    get_r2_storage as get_r2_storage,
)
from app.api.v1.endpoints.admin_question_media import (
    register_question_media_routes,
)
from app.api.v1.endpoints.admin_question_media import (
    remove_managed_question_image as remove_managed_question_image,
)
from app.api.v1.endpoints.admin_question_media import (
    replace_managed_question_image as replace_managed_question_image,
)
from app.db.session import get_session
from app.models.user import User
from app.schemas.admin_question import (
    AdminAnswerOptionOut,
    AdminQuestionImageOut,
    QuestionBankDetail,
    QuestionBankItem,
    QuestionBankList,
    QuestionDraftCreate,
    QuestionDraftCreated,
    QuestionDraftEdit,
    QuestionRejectionRequest,
    RubricCriterionOut,
)
from app.schemas.admin_user import (
    AdminUserOut,
    GradingPermissionsChangeOut,
    GradingPermissionsUpdateIn,
    UserRoleChangeIn,
    UserRoleChangeOut,
    UsersPageOut,
)
from app.schemas.question_retirement import (
    QuestionRetirementRequest,
    QuestionRetirementResponse,
)
from app.services.admin_question_bank_query_service import query_question_bank
from app.services.admin_question_service import (
    QuestionBankDetails,
    QuestionBankNotAuthorizedError,
    QuestionBankNotFoundError,
    QuestionDraftNotEditableError,
    QuestionDraftNotPublishableError,
    QuestionDraftNotRejectableError,
    QuestionDraftScopeError,
    QuestionEditPreconditionRequiredError,
    QuestionPublishedRevisionForbiddenError,
    QuestionReviewTransitionError,
    create_question_draft,
    edit_question_draft,
    get_question_bank_details,
    publish_question_draft,
    reject_question_draft,
    request_question_changes,
    start_question_review,
    submit_question_for_review,
)
from app.services.admin_user_service import (
    AdministratorRoleChangeError,
    GradingPermissionsConflictError,
    NotAContributorError,
    SelfRoleChangeError,
    UserNotFoundError,
    change_role,
    list_users,
    update_grading_permissions,
)
from app.services.question_retirement_service import (
    QuestionNotRetirableError,
    QuestionRetirementNotFoundError,
    retire_question,
)

router = APIRouter(
    route_class=AuditedAdminRoute,
    dependencies=[Depends(require_contributor_or_administrator)],
)


def _question_detail_response(
    detail: QuestionBankDetails,
) -> QuestionBankDetail:
    return QuestionBankDetail(
        question_id=detail.question_id,
        question_version_id=detail.question_version_id,
        version_number=detail.version_number,
        certification_id=detail.certification_id,
        certification_name=detail.certification_name,
        category_id=detail.category_id,
        category_name=detail.category_name,
        difficulty=detail.difficulty,
        question_text=detail.question_text,
        question_type=detail.question_type,
        allows_multiple_answers=(detail.allows_multiple_answers),
        ai_assistance_enabled=detail.ai_assistance_enabled,
        explanation=detail.explanation,
        review_status=detail.review_status,
        publication_status=detail.publication_status,
        review_note=detail.review_note,
        is_flagged=detail.is_flagged,
        created_by_id=detail.created_by_id,
        submitted_by_id=detail.submitted_by_id,
        last_updated=detail.last_updated,
        options=[
            AdminAnswerOptionOut(
                position=option.position,
                option_text=option.option_text,
                is_correct=option.is_correct,
            )
            for option in detail.options
        ],
        expected_answer=detail.expected_answer,
        max_points=detail.max_points,
        criteria_markdown=detail.criteria_markdown,
        rubric=[
            RubricCriterionOut(
                position=criterion.position,
                name=criterion.name,
                points=criterion.points,
            )
            for criterion in detail.rubric
        ],
        images=[
            AdminQuestionImageOut(
                id=image.id,
                question_version_id=(image.question_version_id),
                position=image.position,
                alt_text=image.alt_text,
                media_type=image.media_type,
                url=image.url,
            )
            for image in detail.images
        ],
    )


register_catalog_routes(router)


@router.get(
    "/questions",
    response_model=QuestionBankList,
)
def list_managed_questions(
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    search: str | None = None,
    certification_id: UUID | None = None,
    category_id: UUID | None = None,
    difficulty: Literal[
        "easy",
        "medium",
        "hard",
    ]
    | None = None,
    question_type: Literal[
        "multiple_choice",
        "short_answer",
        "essay",
    ]
    | None = None,
    review_status: Literal[
        "pending",
        "submitted",
        "in_review",
        "approved",
        "rejected",
        "unsubmitted",
        "changes_requested",
        # JHEP-115 dashboard shortcut: both pending-review states at once.
        "review_queue",
    ]
    | None = None,
    publication_status: Literal[
        "draft",
        "active",
        "inactive",
        "retired",
    ]
    | None = None,
    author_email: str | None = None,
    has_image: bool | None = None,
    page: Annotated[
        int,
        Query(ge=1),
    ] = 1,
    page_size: Annotated[
        int | None,
        Query(
            ge=1,
            le=100,
        ),
    ] = None,
) -> QuestionBankList:
    result = query_question_bank(
        session,
        actor=current_user,
        search=search,
        certification_id=certification_id,
        category_id=category_id,
        difficulty=difficulty,
        question_type=question_type,
        review_status=review_status,
        author_email=author_email,
        publication_status=publication_status,
        has_image=has_image,
        page=page,
        page_size=page_size,
    )

    return QuestionBankList(
        items=[
            QuestionBankItem(
                question_id=item.question_id,
                question_version_id=(item.question_version_id),
                version_number=item.version_number,
                question_preview=item.question_preview,
                certification_id=(item.certification_id),
                certification_name=(item.certification_name),
                category_id=item.category_id,
                category_name=item.category_name,
                difficulty=item.difficulty,
                question_type=item.question_type,
                review_status=item.review_status,
                publication_status=(item.publication_status),
                changes_requested=item.changes_requested,
                is_flagged=item.is_flagged,
                has_image=item.has_image,
                created_by_id=item.created_by_id,
                last_updated=item.last_updated,
            )
            for item in result.items
        ],
        count=result.total,
    )


@router.get(
    "/questions/{question_id}",
    response_model=QuestionBankDetail,
)
def get_managed_question(
    question_id: UUID,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> QuestionBankDetail:
    try:
        detail = get_question_bank_details(
            session,
            question_id,
            actor=current_user,
        )

    except QuestionBankNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        ) from exc

    return _question_detail_response(detail)


register_question_media_routes(router)


@router.patch(
    "/questions/{question_id}",
    response_model=QuestionBankDetail,
)
def edit_managed_question(
    question_id: UUID,
    payload: QuestionDraftEdit,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    edit_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    try:
        detail = edit_question_draft(
            session,
            question_id,
            payload,
            actor=current_user,
            edit_revision=edit_revision,
            require_revision=True,
        )

    except QuestionBankNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        ) from exc

    except QuestionPublishedRevisionForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc

    except QuestionEditPreconditionRequiredError as exc:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail=str(exc),
        ) from exc

    except QuestionDraftNotEditableError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    except QuestionDraftScopeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return _question_detail_response(detail)


@router.post(
    "/questions/{question_id}/publish",
    response_model=QuestionBankDetail,
)
def publish_managed_question(
    question_id: UUID,
    administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    try:
        detail = publish_question_draft(
            session,
            question_id,
            actor=administrator,
            observed_revision=observed_revision,
        )

    except QuestionBankNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        ) from exc

    except (QuestionDraftNotPublishableError, QuestionReviewTransitionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return _question_detail_response(detail)


@router.post(
    "/questions/{question_id}/reject",
    response_model=QuestionBankDetail,
)
def reject_managed_question(
    question_id: UUID,
    payload: QuestionRejectionRequest,
    administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    try:
        detail = reject_question_draft(
            session,
            question_id,
            actor=administrator,
            review_note=payload.review_note,
            observed_revision=observed_revision,
        )

    except QuestionBankNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        ) from exc

    except (QuestionDraftNotRejectableError, QuestionReviewTransitionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return _question_detail_response(detail)


@router.post(
    "/questions/{question_id}/retire",
    response_model=QuestionRetirementResponse,
)
def retire_managed_question(
    question_id: UUID,
    payload: QuestionRetirementRequest,
    _administrator: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionRetirementResponse:
    _ = payload.confirm

    try:
        result = retire_question(
            session,
            question_id,
            observed_revision=observed_revision,
        )

    except QuestionRetirementNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found",
        ) from exc

    except QuestionNotRetirableError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return QuestionRetirementResponse(
        question_id=result.question_id,
        retired_version_ids=list(result.retired_version_ids),
        already_retired=result.already_retired,
    )


@router.post(
    "/questions",
    response_model=QuestionDraftCreated,
    status_code=status.HTTP_201_CREATED,
)
def create_draft_question(
    payload: QuestionDraftCreate,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> QuestionDraftCreated:
    try:
        created = create_question_draft(
            session,
            payload,
            actor_id=current_user.id,
        )

    except QuestionDraftScopeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return QuestionDraftCreated(
        question_id=created.question_id,
        question_version_id=created.question_version_id,
        version_number=created.version_number,
        review_status=created.review_status,
        publication_status=created.publication_status,
        last_updated=created.last_updated,
    )


def _admin_user_response(
    user: User,
) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_verified=user.is_verified,
        grade_short_answers=user.grade_short_answers,
        grade_essays=user.grade_essays,
        created_at=user.created_at,
    )


@router.get(
    "/users",
    response_model=UsersPageOut,
)
def list_accounts(
    actor: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> UsersPageOut:
    """Locate accounts for the Users & Access screen."""

    users, total = list_users(
        session,
        actor=actor,
        q=q,
        limit=limit,
        offset=offset,
    )

    return UsersPageOut(
        items=[_admin_user_response(user) for user in users],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.patch(
    "/users/{user_id}/role",
    response_model=UserRoleChangeOut,
)
def change_account_role(
    user_id: UUID,
    payload: UserRoleChangeIn,
    actor: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
) -> UserRoleChangeOut:
    """Move an account between Learner and Contributor."""

    try:
        target, audit = change_role(
            session,
            actor=actor,
            target_id=user_id,
            new_role=payload.role,
        )

    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "USER_NOT_FOUND",
                "message": str(exc),
            },
        ) from exc

    except AdministratorRoleChangeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "CANNOT_CHANGE_ADMIN_ROLE",
                "message": str(exc),
            },
        ) from exc

    except SelfRoleChangeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "CANNOT_CHANGE_OWN_ROLE",
                "message": str(exc),
            },
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return UserRoleChangeOut(
        user=_admin_user_response(target),
        action=audit.action,
        role_before=audit.role_before,
        role_after=audit.role_after,
        changed_at=audit.created_at,
    )


@router.post("/questions/{question_id}/submit", response_model=QuestionBankDetail)
def submit_question(
    question_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    """JHEP-119 AC1: the owning Contributor submits their valid Draft
    toward review. Submission never publishes."""
    try:
        detail = submit_question_for_review(
            session,
            question_id,
            actor=current_user,
            observed_revision=observed_revision,
        )
        return _question_detail_response(detail)
    except QuestionBankNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except QuestionBankNotAuthorizedError as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except QuestionReviewTransitionError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/questions/{question_id}/start-review", response_model=QuestionBankDetail)
def start_question_review_endpoint(
    question_id: UUID,
    actor: Annotated[User, Depends(require_administrator)],
    session: Annotated[Session, Depends(get_session)],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    """JHEP-119 AC2: Submitted -> In Review, stamped with the reviewer."""
    try:
        detail = start_question_review(
            session, question_id, actor=actor, observed_revision=observed_revision
        )
        return _question_detail_response(detail)
    except QuestionBankNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except QuestionReviewTransitionError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/questions/{question_id}/request-changes", response_model=QuestionBankDetail
)
def request_question_changes_endpoint(
    question_id: UUID,
    payload: QuestionRejectionRequest,
    actor: Annotated[User, Depends(require_administrator)],
    session: Annotated[Session, Depends(get_session)],
    observed_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> QuestionBankDetail:
    """JHEP-119 AC3: In Review -> the author's editable Draft, with the
    required reason kept as feedback."""
    try:
        detail = request_question_changes(
            session,
            question_id,
            actor=actor,
            review_note=payload.review_note,
            observed_revision=observed_revision,
        )
        return _question_detail_response(detail)
    except QuestionBankNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except QuestionReviewTransitionError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.patch(
    "/users/{user_id}/grading-permissions",
    response_model=GradingPermissionsChangeOut,
)
def update_grading_permissions_endpoint(
    user_id: UUID,
    payload: GradingPermissionsUpdateIn,
    actor: Annotated[User, Depends(require_administrator)],
    session: Annotated[Session, Depends(get_session)],
) -> GradingPermissionsChangeOut:
    """JHEP-192 AC1/AC5: save a Contributor's written-response grading
    permissions. Administrator-only; contributor-only targets; the
    audit rows commit atomically; stale reviewed states are rejected."""
    expected = payload.expected_permissions
    try:
        target, changes = update_grading_permissions(
            session,
            actor=actor,
            target_id=user_id,
            grade_short_answers=payload.grade_short_answers,
            grade_essays=payload.grade_essays,
            expected_permissions=(
                (expected.grade_short_answers, expected.grade_essays)
                if expected is not None
                else None
            ),
        )
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "USER_NOT_FOUND", "message": str(exc)},
        ) from exc
    except NotAContributorError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "NOT_A_CONTRIBUTOR", "message": str(exc)},
        ) from exc
    except GradingPermissionsConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "GRADING_PERMISSIONS_CONFLICT", "message": str(exc)},
        ) from exc

    return GradingPermissionsChangeOut(
        user=_admin_user_response(target),
        changes=changes,
    )
