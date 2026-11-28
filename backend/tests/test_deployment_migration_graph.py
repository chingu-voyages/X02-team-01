"""Validate deployment migration history without loading app settings or a DB.

Read literal revision identifiers from the real migration sources, then use
Alembic's RevisionMap for graph traversal. No migration environment is executed.
"""

import ast
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script.revision import Revision, RevisionMap

VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"
BASE = "d122203a4b5c"
RECOVERY = "e089a1b2c3d4"
RUBRICS = "f7a2b9c4d6e8"
MERGE = "a089121d0e01"


@pytest.fixture
def migration_graph():
    revisions = []
    paths = {}
    fields = {"revision", "down_revision", "branch_labels", "depends_on"}
    for path in sorted(VERSIONS.glob("*.py")):
        if path.name == "__init__.py":
            continue
        identifiers = {}
        for node in ast.parse(path.read_text(encoding="utf-8")).body:
            if isinstance(node, ast.AnnAssign):
                targets, value = [node.target], node.value
            elif isinstance(node, ast.Assign):
                targets, value = node.targets, node.value
            else:
                continue
            for target in targets:
                if isinstance(target, ast.Name) and target.id in fields:
                    identifiers[target.id] = ast.literal_eval(value)
        assert {"revision", "down_revision"} <= identifiers.keys(), path.name
        revision_id = identifiers["revision"]
        assert revision_id not in paths, f"Duplicate revision: {revision_id}"
        paths[revision_id] = path
        revisions.append(
            Revision(
                revision_id,
                identifiers["down_revision"],
                dependencies=identifiers.get("depends_on"),
                branch_labels=identifiers.get("branch_labels"),
            )
        )
    return RevisionMap(lambda: iter(revisions)), paths


def test_deployment_history_has_one_head(migration_graph):
    graph, _ = migration_graph
    # Do not pin the latest head: future migrations must remain possible.
    assert len(graph.heads) == 1, (
        f"Deployment requires one Alembic head; found {graph.heads}. "
        "Add a reviewed merge revision before merging migration-bearing PRs."
    )
    assert graph.get_revision("head") is not None


def test_deployment_merge_keeps_existing_revision_identifiers(migration_graph):
    graph, _ = migration_graph
    assert graph.get_revision(RECOVERY).down_revision == BASE
    assert graph.get_revision(RUBRICS).down_revision == BASE
    assert set(graph.get_revision(MERGE).down_revision) == {RECOVERY, RUBRICS}
    ancestors = {item.revision for item in graph.iterate_revisions("heads", "base")}
    assert {BASE, RECOVERY, RUBRICS, MERGE} <= ancestors


@pytest.mark.parametrize(
    ("current", "expected"),
    [
        (BASE, {RECOVERY, RUBRICS, MERGE}),
        (RECOVERY, {RUBRICS, MERGE}),
        (RUBRICS, {RECOVERY, MERGE}),
        ((RECOVERY, RUBRICS), {MERGE}),
    ],
)
def test_merge_path_runs_only_missing_parents(migration_graph, current, expected):
    graph, _ = migration_graph
    pending = list(graph.iterate_revisions(MERGE, current, implicit_base=True))
    assert {item.revision for item in pending} == expected
    # Alembic returns reverse topological order; upgrade reverses this order.
    assert pending[0].revision == MERGE


@pytest.mark.parametrize("direction", ["upgrade", "downgrade"])
def test_merge_point_itself_emits_no_schema_or_data_sql(migration_graph, direction):
    _, paths = migration_graph
    spec = spec_from_file_location("render_migration_merge", paths[MERGE])
    assert spec is not None and spec.loader is not None
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql",
        opts={"as_sql": True, "output_buffer": output},
    )
    with Operations.context(context):
        getattr(migration, direction)()
    assert output.getvalue() == ""
