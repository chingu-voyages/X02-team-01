"""Protect admin route registration during endpoint refactoring."""

from app.api.audit_route import AuditedAdminRoute
from app.api.deps import (
    require_administrator,
    require_contributor_or_administrator,
)
from app.api.v1.endpoints import admin, admin_question_media
from app.services.audit_action_service import ACTION_SPECS


MOVED_ROUTES = {
    ("GET", "/certifications"),
    ("POST", "/certifications"),
    ("PATCH", "/certifications/{certification_id}/publication"),
    ("GET", "/categories"),
    ("POST", "/categories"),
    ("PATCH", "/categories/{category_id}/publication"),
    ("POST", "/questions/{question_id}/images"),
    ("PATCH", "/questions/{question_id}/images/{image_id}"),
    ("DELETE", "/questions/{question_id}/images/{image_id}"),
}

AUDITED_ADMIN_ENDPOINTS = {
    "change_account_role",
    "create_draft_question",
    "edit_managed_question",
    "submit_question",
    "start_question_review_endpoint",
    "publish_managed_question",
    "reject_managed_question",
    "retire_managed_question",
}


def test_admin_routes_remain_unique_and_protected():
    registered = []

    for route in admin.router.routes:
        assert isinstance(route, AuditedAdminRoute)

        dependencies = {dependency.call for dependency in route.dependant.dependencies}

        assert require_contributor_or_administrator in dependencies

        for method in route.methods:
            registered.append((method, route.path))

    assert len(registered) == len(set(registered))
    assert MOVED_ROUTES <= set(registered)


def test_catalog_mutations_remain_administrator_only():
    for route in admin.router.routes:
        if not route.path.startswith(("/categories", "/certifications")):
            continue

        if not route.methods.intersection({"POST", "PATCH"}):
            continue

        dependencies = {dependency.call for dependency in route.dependant.dependencies}

        assert require_administrator in dependencies


def test_audited_admin_endpoint_identities_are_preserved():
    audited = {
        route.name: route
        for route in admin.router.routes
        if route.audit_spec is not None
    }

    assert set(audited) == AUDITED_ADMIN_ENDPOINTS

    for name, route in audited.items():
        assert route.audit_spec == ACTION_SPECS[name]
        assert route.endpoint.__module__ == ("app.api.v1.endpoints.admin")
        assert route.endpoint._jhep111_atomic_audit is True


def test_media_storage_dependency_identity_is_preserved():
    assert admin.get_r2_storage is admin_question_media.get_r2_storage

    for route in admin.router.routes:
        if "/images" not in route.path:
            continue

        dependencies = {dependency.call for dependency in route.dependant.dependencies}

        assert admin.get_r2_storage in dependencies
