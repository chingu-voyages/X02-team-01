# syntax=docker/dockerfile:1

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN pip install --no-cache-dir --upgrade pip

COPY requirements-runtime.txt .
RUN pip install --no-cache-dir -r requirements-runtime.txt

COPY app ./app
COPY alembic.ini .
COPY alembic ./alembic
# Package operational entry points, not development seed or benchmark scripts.
COPY scripts/__init__.py scripts/run_short_answer_ai_worker.py scripts/bootstrap_admin.py ./scripts/


# Normalize copied code permissions independently of the build context's umask.
# Source remains root-owned and non-root runtimes need only read/traverse access.
RUN find /app/app /app/alembic /app/scripts -type d -exec chmod 0755 {} + \
    && find /app/app /app/alembic /app/scripts -type f -exec chmod a+r,go-w {} + \
    && chmod 0644 /app/alembic.ini

EXPOSE 8000

# Run database migrations, then start the API.
# PORT is injected by the hosting platform (falls back to 8000 locally).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
