import {
  apiRequest,
} from "@/lib/api-client";

import type {
  AdminQuestionBankListResponse,
  AdminQuestionBankQuery,
  AdminQuestionDetail,
  AdminQuestionDraftCreateRequest,
  AdminQuestionDraftCreated,
  AdminQuestionDraftEditRequest,
  AdminQuestionImage,
  AdminQuestionRetirementResponse,
} from "@/types/admin-question-api.types";


function questionBankQueryString(
  query: AdminQuestionBankQuery,
) {
  const params =
    new URLSearchParams();

  if (query.search?.trim()) {
    params.set(
      "search",
      query.search.trim(),
    );
  }

  if (query.certification_id) {
    params.set(
      "certification_id",
      query.certification_id,
    );
  }

  if (query.category_id) {
    params.set(
      "category_id",
      query.category_id,
    );
  }

  if (query.difficulty) {
    params.set(
      "difficulty",
      query.difficulty,
    );
  }

  if (query.question_type) {
    params.set(
      "question_type",
      query.question_type,
    );
  }

  if (query.author_email?.trim()) {
    params.set("author_email", query.author_email.trim());
  }

  if (query.review_status) {
    params.set(
      "review_status",
      query.review_status,
    );
  }

  if (query.publication_status) {
    params.set(
      "publication_status",
      query.publication_status,
    );
  }

  if (
    query.has_image !== undefined
  ) {
    params.set(
      "has_image",
      String(query.has_image),
    );
  }

  if (query.page !== undefined) {
    params.set(
      "page",
      String(query.page),
    );
  }

  if (
    query.page_size !== undefined
  ) {
    params.set(
      "page_size",
      String(query.page_size),
    );
  }

  const value = params.toString();

  return value
    ? `?${value}`
    : "";
}


export async function getManagedQuestions(
  token: string,
  query: AdminQuestionBankQuery = {},
): Promise<AdminQuestionBankListResponse> {
  return apiRequest<AdminQuestionBankListResponse>(
    `/admin/questions${questionBankQueryString(
      query,
    )}`,
    token,
    {
      method: "GET",
    },
  );
}


export async function getManagedQuestion(
  token: string,
  questionId: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}`,
    token,
    {
      method: "GET",
    },
  );
}


export async function createManagedQuestion(
  token: string,
  payload: AdminQuestionDraftCreateRequest,
): Promise<AdminQuestionDraftCreated> {
  return apiRequest<AdminQuestionDraftCreated>(
    "/admin/questions",
    token,
    {
      method: "POST",
      body: JSON.stringify(
        payload,
      ),
    },
  );
}


export async function editManagedQuestion(
  token: string,
  questionId: string,
  payload: AdminQuestionDraftEditRequest,
  editRevision: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}`,
    token,
    {
      method: "PATCH",
      headers: { "X-Question-Edit-Revision": editRevision },
      body: JSON.stringify(
        payload,
      ),
    },
  );
}


export async function uploadManagedQuestionImage(
  token: string,
  questionId: string,
  file: File,
  altText: string,
  editRevision: string,
): Promise<AdminQuestionImage> {
  const formData =
    new FormData();

  formData.append(
    "file",
    file,
  );

  formData.append(
    "alt_text",
    altText,
  );

  return apiRequest<AdminQuestionImage>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/images`,
    token,
    {
      method: "POST",
      headers: { "X-Question-Edit-Revision": editRevision },
      body: formData,
    },
  );
}


export async function replaceManagedQuestionImage(
  token: string,
  questionId: string,
  imageId: string,
  file: File,
  altText: string,
  editRevision: string,
): Promise<AdminQuestionImage> {
  const formData =
    new FormData();

  formData.append(
    "file",
    file,
  );

  formData.append(
    "alt_text",
    altText,
  );

  return apiRequest<AdminQuestionImage>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/images/${encodeURIComponent(
      imageId,
    )}`,
    token,
    {
      method: "PATCH",
      headers: { "X-Question-Edit-Revision": editRevision },
      body: formData,
    },
  );
}


export async function removeManagedQuestionImage(
  token: string,
  questionId: string,
  imageId: string,
  editRevision: string,
): Promise<void> {
  return apiRequest<void>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/images/${encodeURIComponent(
      imageId,
    )}`,
    token,
    {
      method: "DELETE",
      headers: { "X-Question-Edit-Revision": editRevision },
    },
  );
}


export async function publishManagedQuestion(
  token: string,
  questionId: string,
  editRevision?: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/publish`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
    },
  );
}


export async function rejectManagedQuestion(
  token: string,
  questionId: string,
  reviewNote: string,
  editRevision?: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/reject`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
      body: JSON.stringify({
        review_note: reviewNote,
      }),
    },
  );
}


export async function retireManagedQuestion(
  token: string,
  questionId: string,
  editRevision?: string,
): Promise<AdminQuestionRetirementResponse> {
  return apiRequest<AdminQuestionRetirementResponse>(
    `/admin/questions/${encodeURIComponent(
      questionId,
    )}/retire`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
      body: JSON.stringify({
        confirm: true,
      }),
    },
  );
}


export async function submitManagedQuestion(
  token: string,
  questionId: string,
  editRevision?: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(questionId)}/submit`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
    },
  );
}

export async function startQuestionReview(
  token: string,
  questionId: string,
  editRevision?: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(questionId)}/start-review`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
    },
  );
}

/** Return an in-review question to draft with the author's review feedback. */
export async function requestQuestionChanges(
  token: string,
  questionId: string,
  reviewNote: string,
  editRevision?: string,
): Promise<AdminQuestionDetail> {
  return apiRequest<AdminQuestionDetail>(
    `/admin/questions/${encodeURIComponent(questionId)}/request-changes`,
    token,
    {
      method: "POST",
      headers: editRevision === undefined ? undefined : { "X-Question-Edit-Revision": editRevision },
      body: JSON.stringify({ review_note: reviewNote }),
    },
  );
}
