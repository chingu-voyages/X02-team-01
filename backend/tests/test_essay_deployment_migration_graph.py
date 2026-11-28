"""Exercise the joined graph without connecting to an application database."""

from importlib.util import module_from_spec, spec_from_file_location

import pytest
from test_deployment_migration_graph import migration_graph as migration_graph

ESSAY = "e120a6b4c9d2"
RUBRIC = "f7a2b9c4d6e8"
RECOVERY = "e089a1b2c3d4"
ESSAY_RUBRIC = "a120121b4c5d"
LOCAL = "a089120121de"
DEPLOYED = "a089121d0e01"
FINAL = "a12089d0e111"


def test_combined_head_preserves_applied_merge_revisions(migration_graph):
    graph, _ = migration_graph
    assert len(graph.heads) == 1
    assert FINAL in {item.revision for item in graph.iterate_revisions("heads", "base")}
    assert set(graph.get_revision(FINAL).down_revision) == {LOCAL, DEPLOYED}
    assert set(graph.get_revision(LOCAL).down_revision) == {ESSAY_RUBRIC, RECOVERY}
    assert set(graph.get_revision(DEPLOYED).down_revision) == {RECOVERY, RUBRIC}
    assert set(graph.get_revision(ESSAY_RUBRIC).down_revision) == {ESSAY, RUBRIC}


@pytest.mark.parametrize(
    ("current", "expected"),
    [
        (LOCAL, {DEPLOYED, FINAL}),
        (DEPLOYED, {ESSAY, ESSAY_RUBRIC, LOCAL, FINAL}),
        ((LOCAL, DEPLOYED), {FINAL}),
        (ESSAY_RUBRIC, {RECOVERY, LOCAL, DEPLOYED, FINAL}),
        (RUBRIC, {ESSAY, RECOVERY, ESSAY_RUBRIC, LOCAL, DEPLOYED, FINAL}),
        (RECOVERY, {ESSAY, RUBRIC, ESSAY_RUBRIC, LOCAL, DEPLOYED, FINAL}),
        (
            "d122203a4b5c",
            {ESSAY, RUBRIC, RECOVERY, ESSAY_RUBRIC, LOCAL, DEPLOYED, FINAL},
        ),
    ],
)
def test_upgrade_to_joined_history(migration_graph, current, expected):
    graph, _ = migration_graph
    pending = list(graph.iterate_revisions(FINAL, current, implicit_base=True))
    assert {revision.revision for revision in pending} == expected
    assert pending[0].revision == FINAL


def test_final_join_is_forward_only(migration_graph):
    _, paths = migration_graph
    spec = spec_from_file_location("essay_deployment_merge", paths[FINAL])
    assert spec is not None and spec.loader is not None
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert migration.upgrade() is None
    with pytest.raises(RuntimeError, match="Unsafe essay/deployment merge downgrade"):
        migration.downgrade()
