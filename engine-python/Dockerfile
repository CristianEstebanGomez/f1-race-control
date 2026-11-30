FROM python:3.12-slim

WORKDIR /app

RUN pip install --no-cache-dir uv \
    && groupadd --system app \
    && useradd --system --gid app --create-home app \
    && chown app:app /app

USER app

COPY --chown=app:app pyproject.toml ./
RUN uv venv /app/.venv && uv pip install --python /app/.venv/bin/python -e .

COPY --chown=app:app app ./app
COPY --chown=app:app data ./data
COPY --chown=app:app scripts ./scripts

EXPOSE 8001

CMD ["/app/.venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
