"""JHEP-235: publication and deletion require a reviewed configuration."""

import pytest
from test_admin_practice_exam_deletion import ADMIN, _headers, _seed, _user
from test_admin_practice_exam_deletion import environment as environment


@pytest.mark.parametrize("action", ["publish", "unpublish", "delete"])
@pytest.mark.parametrize("precondition", ["missing", "stale", "other-exam"])
def test_admin_action_rejects_unverified_configuration(
    environment, action, precondition
):
    client, session = environment
    first = _headers(_user(session))
    second_admin = _user(session)
    second = _headers(second_admin)
    exam, sibling, _, _ = _seed(
        session,
        second_admin,
        exam_status="published" if action == "unpublish" else "draft",
    )
    url = f"{ADMIN}/{exam.id}"
    original = client.get(url, headers=first).json()
    if action == "unpublish":
        # Change the saved mix while the first administrator retains the old token.
        mix_count = 0 if original["short_answer_count"] is None else None
        response = client.patch(
            f"{url}/publication",
            headers=second,
            json={
                "is_published": False,
                "expected_configuration_token": original["configuration_token"],
            },
        )
        assert response.status_code == 200, response.text
        unpublished = response.json()
        edited = client.put(
            url,
            headers=second,
            json={
                "name": original["name"],
                "certification_id": original["certification_id"],
                "category_id": original["category_id"],
                "question_count": 1,
                "short_answer_count": mix_count,
                "essay_count": mix_count,
                "expected_configuration_token": unpublished["configuration_token"],
            },
        )
        assert edited.status_code == 200, edited.text
        republished = client.patch(
            f"{url}/publication",
            headers=second,
            json={
                "is_published": True,
                "expected_configuration_token": edited.json()["configuration_token"],
            },
        )
        assert republished.status_code == 200, republished.text
        latest = republished.json()
    else:
        response = client.put(
            url,
            headers=second,
            json={
                "name": "Newer configuration",
                "certification_id": original["certification_id"],
                "category_id": original["category_id"],
                "question_count": 1,
                "expected_configuration_token": original["configuration_token"],
            },
        )
        assert response.status_code == 200, response.text
        latest = response.json()
    assert latest["configuration_token"] != original["configuration_token"]
    token = original["configuration_token"]
    if precondition == "other-exam":
        token = client.get(f"{ADMIN}/{sibling.id}", headers=first).json()[
            "configuration_token"
        ]
    if action == "delete":
        headers = dict(first)
        if precondition != "missing":
            headers["X-Exam-Configuration-Token"] = token
        rejected = client.delete(url, headers=headers)
    else:
        payload = {"is_published": action == "publish"}
        if precondition != "missing":
            payload["expected_configuration_token"] = token
        rejected = client.patch(f"{url}/publication", headers=first, json=payload)
    assert rejected.status_code == 409, rejected.text
    assert rejected.json()["detail"]["code"] == "PRACTICE_EXAM_CONFIGURATION_CONFLICT"
    assert client.get(url, headers=first).json() == latest

    # A deliberate, freshly reviewed action still works.
    if action == "delete":
        response = client.delete(
            url,
            headers={
                **first,
                "X-Exam-Configuration-Token": latest["configuration_token"],
            },
        )
        assert response.status_code == 204, response.text
        assert client.get(url, headers=first).status_code == 404
    else:
        response = client.patch(
            f"{url}/publication",
            headers=first,
            json={
                "is_published": action == "publish",
                "expected_configuration_token": latest["configuration_token"],
            },
        )
        assert response.status_code == 200, response.text
        assert response.json()["status"] == (
            "published" if action == "publish" else "unpublished"
        )
    assert client.get(f"{ADMIN}/{sibling.id}", headers=first).status_code == 200
