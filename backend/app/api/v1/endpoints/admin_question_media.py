"""Administrative question image endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlmodel import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_session
from app.models.user import User
from app.schemas.admin_question import AdminQuestionImageOut
from app.services.admin_question_image_service import (
    ManagedQuestionImage,
    QuestionImageLimitError,
    QuestionImageNotFoundError,
    QuestionImagePermissionError,
    QuestionImagePreconditionRequiredError,
    QuestionImageStateError,
    add_question_image,
    remove_question_image,
    replace_question_image,
)
from app.services.media_url import resolve_media_url
from app.services.question_image_validation import (
    QuestionImageAltTextError,
    QuestionImageDimensionsError,
    QuestionImageInvalidContentError,
    QuestionImageTooLargeError,
    QuestionImageUnsupportedTypeError,
    validate_question_image,
)
from app.services.r2_storage import R2ConfigurationError, R2Storage, R2StorageError


def get_r2_storage() -> R2Storage:
    """Resolve backend-only question-image storage."""

    try:
        return R2Storage()

    except R2ConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Question image storage is unavailable",
        ) from exc


async def _validated_question_image(
    *,
    file: UploadFile,
    alt_text: str,
):
    """Read and validate one uploaded question image."""

    try:
        content = await file.read(settings.max_question_image_bytes + 1)

    finally:
        await file.close()

    return validate_question_image(
        content=content,
        alt_text=alt_text,
    )


def _question_image_http_error(
    exc: Exception,
) -> HTTPException:
    if isinstance(
        exc,
        QuestionImageTooLargeError,
    ):
        return HTTPException(
            status_code=413,
            detail=str(exc),
        )

    if isinstance(
        exc,
        QuestionImageUnsupportedTypeError,
    ):
        return HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=str(exc),
        )

    if isinstance(
        exc,
        (
            QuestionImageInvalidContentError,
            QuestionImageDimensionsError,
            QuestionImageAltTextError,
        ),
    ):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        )

    if isinstance(
        exc,
        QuestionImageNotFoundError,
    ):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )

    if isinstance(
        exc,
        QuestionImagePermissionError,
    ):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )

    if isinstance(exc, QuestionImagePreconditionRequiredError):
        return HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail=str(exc),
        )

    if isinstance(
        exc,
        (
            QuestionImageLimitError,
            QuestionImageStateError,
        ),
    ):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )

    if isinstance(
        exc,
        R2StorageError,
    ):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Question image storage is unavailable",
        )

    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unable to manage question image",
    )


def _question_image_response(
    image: ManagedQuestionImage,
) -> AdminQuestionImageOut:
    """Return safe management metadata without exposing storage keys."""

    return AdminQuestionImageOut(
        id=image.id,
        question_version_id=image.question_version_id,
        position=image.position,
        alt_text=image.alt_text,
        media_type=image.media_type,
        url=resolve_media_url(image.storage_key),
    )


async def add_managed_question_image(
    question_id: UUID,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    storage: Annotated[
        R2Storage,
        Depends(get_r2_storage),
    ],
    file: Annotated[
        UploadFile,
        File(...),
    ],
    alt_text: Annotated[
        str,
        Form(...),
    ],
    edit_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> AdminQuestionImageOut:
    try:
        validated = await _validated_question_image(
            file=file,
            alt_text=alt_text,
        )

        image = add_question_image(
            session,
            question_id=question_id,
            image=validated,
            actor=current_user,
            storage=storage,
            edit_revision=edit_revision,
            require_revision=True,
        )

    except (
        QuestionImageTooLargeError,
        QuestionImageUnsupportedTypeError,
        QuestionImageInvalidContentError,
        QuestionImageDimensionsError,
        QuestionImageAltTextError,
        QuestionImageNotFoundError,
        QuestionImagePermissionError,
        QuestionImageLimitError,
        QuestionImageStateError,
        R2StorageError,
    ) as exc:
        raise _question_image_http_error(exc) from exc

    return _question_image_response(image)


async def replace_managed_question_image(
    question_id: UUID,
    image_id: UUID,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    storage: Annotated[
        R2Storage,
        Depends(get_r2_storage),
    ],
    file: Annotated[
        UploadFile,
        File(...),
    ],
    alt_text: Annotated[
        str,
        Form(...),
    ],
    edit_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> AdminQuestionImageOut:
    try:
        validated = await _validated_question_image(
            file=file,
            alt_text=alt_text,
        )

        image = replace_question_image(
            session,
            question_id=question_id,
            image_id=image_id,
            image=validated,
            actor=current_user,
            storage=storage,
            edit_revision=edit_revision,
            require_revision=True,
        )

    except (
        QuestionImageTooLargeError,
        QuestionImageUnsupportedTypeError,
        QuestionImageInvalidContentError,
        QuestionImageDimensionsError,
        QuestionImageAltTextError,
        QuestionImageNotFoundError,
        QuestionImagePermissionError,
        QuestionImageLimitError,
        QuestionImageStateError,
        R2StorageError,
    ) as exc:
        raise _question_image_http_error(exc) from exc

    return _question_image_response(image)


def remove_managed_question_image(
    question_id: UUID,
    image_id: UUID,
    current_user: Annotated[
        User,
        Depends(get_current_user),
    ],
    session: Annotated[
        Session,
        Depends(get_session),
    ],
    storage: Annotated[
        R2Storage,
        Depends(get_r2_storage),
    ],
    edit_revision: Annotated[
        str | None,
        Header(alias="X-Question-Edit-Revision", max_length=256),
    ] = None,
) -> Response:
    try:
        remove_question_image(
            session,
            question_id=question_id,
            image_id=image_id,
            actor=current_user,
            storage=storage,
            edit_revision=edit_revision,
            require_revision=True,
        )

    except (
        QuestionImageNotFoundError,
        QuestionImagePermissionError,
        QuestionImageStateError,
        R2StorageError,
    ) as exc:
        raise _question_image_http_error(exc) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


def register_question_media_routes(router: APIRouter) -> None:
    """Register endpoints on the protected admin router."""
    router.post(
        "/questions/{question_id}/images",
        response_model=AdminQuestionImageOut,
        status_code=status.HTTP_201_CREATED,
    )(add_managed_question_image)

    router.patch(
        "/questions/{question_id}/images/{image_id}",
        response_model=AdminQuestionImageOut,
    )(replace_managed_question_image)

    router.delete(
        "/questions/{question_id}/images/{image_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )(remove_managed_question_image)
