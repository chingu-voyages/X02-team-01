"""Configured practice exams and their administrator-controlled availability.

NULL question_count means not configured. Both NULL type counts preserve the
legacy automatic mix; explicit zero excludes that question type (JHEP-225).
"""

from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, UniqueConstraint, text
from sqlmodel import Field, SQLModel


class PracticeExam(SQLModel, table=True):
    __tablename__ = "practice_exams"

    __table_args__ = (
        ForeignKeyConstraint(
            ["certification_id", "category_id"],
            ["categories.certification_id", "categories.id"],
            name="fk_practice_exams_category_certification",
        ),
        UniqueConstraint("category_id", "name", name="uq_practice_exams_category_name"),
        CheckConstraint(
            "status IN ('draft', 'published', 'unpublished')",
            name="ck_practice_exams_status",
        ),
        CheckConstraint(
            "question_count IS NULL OR question_count BETWEEN 1 AND 100",
            name="ck_practice_exams_question_count",
        ),
        CheckConstraint(
            "(short_answer_count IS NULL AND essay_count IS NULL) OR "
            "(short_answer_count IS NOT NULL AND essay_count IS NOT NULL "
            "AND question_count IS NOT NULL "
            "AND short_answer_count >= 0 AND essay_count >= 0 "
            "AND short_answer_count + essay_count <= question_count)",
            name="ck_practice_exams_question_mix",
        ),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    certification_id: UUID = Field(
        foreign_key="certifications.id", nullable=False, index=True
    )
    category_id: UUID = Field(nullable=False, index=True)
    name: str = Field(max_length=255, nullable=False)
    question_count: int | None = Field(default=None, nullable=True)
    short_answer_count: int | None = Field(default=None, nullable=True)
    essay_count: int | None = Field(default=None, nullable=True)
    status: str = Field(
        default="draft",
        max_length=20,
        nullable=False,
        sa_column_kwargs={"server_default": text("'draft'")},
    )
