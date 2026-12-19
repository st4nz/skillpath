"""RAG over the course catalog + job roles, backed by pgvector.

Documents are embedded once at seed time (see ``seed_rag_documents``) and
stored in ``rag_documents``. Retrieval is a pure similarity lookup: callers
fall back to the existing keyword/field queries when embeddings are
unavailable (no API key) or nothing scores high enough.
"""

import hashlib
import json
import logging

from api.ai_provider import embed_texts

logger = logging.getLogger("resume-analyzer")

EMBEDDING_DIM = 768  # Gemini text-embedding-004 / OpenAI text-embedding-3-small @768
MIN_SCORE = 0.15


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def build_course_document(row) -> dict:
    name = row.get("course_name") or row.get("name") or ""
    field = row.get("field") or ""
    description = (row.get("description") or "").strip()
    content = "\n".join(p for p in [name, f"Field: {field}" if field else "", description] if p)
    return {
        "source_type": "course",
        "source_id": str(row.get("id") or f"{field}:{name}"),
        "title": name,
        "content": content,
        "metadata": {"name": name, "url": row.get("course_url") or row.get("url") or "", "field": field},
    }


def build_role_document(row) -> dict:
    title = row.get("title") or ""
    skills = row.get("skills") or []
    content = "\n".join(p for p in [
        title,
        row.get("description") or "",
        f"Category: {row['category']}" if row.get("category") else "",
        f"Required skills: {', '.join(skills)}" if skills else "",
    ] if p)
    return {
        "source_type": "role",
        "source_id": str(row.get("id") or title),
        "title": title,
        "content": content,
        "metadata": {"role": title, "skills": list(skills), "category": row.get("category") or ""},
    }


def _vector_literal(vec) -> str:
    return "[" + ",".join(repr(float(x)) for x in vec) + "]"


def _default_embed(texts, task_type="retrieval_document"):
    return embed_texts(texts, task_type=task_type)


def retrieve_courses(query_text, cursor=None, embed_fn=None, limit=5, min_score=MIN_SCORE) -> list:
    """Top course hits for a query as [{name, url, score}]; [] when unavailable."""
    embed_fn = embed_fn or (lambda texts: _default_embed(texts, "retrieval_query"))
    vectors = embed_fn([query_text]) if query_text else None
    if not vectors or len(vectors[0]) != EMBEDDING_DIM:
        return []
    literal = _vector_literal(vectors[0])

    own_conn = None
    try:
        if cursor is None:
            from api.database import get_db_connection
            own_conn = get_db_connection()
            cursor = own_conn.cursor()
        cursor.execute(
            """
            SELECT title, metadata, 1 - (embedding <=> %s::vector) AS score
            FROM rag_documents
            WHERE source_type = 'course' AND embedding IS NOT NULL
              AND 1 - (embedding <=> %s::vector) >= %s
            ORDER BY embedding <=> %s::vector
            LIMIT %s
            """,
            (literal, literal, min_score, literal, limit),
        )
        hits = []
        for row in cursor.fetchall():
            meta = row.get("metadata") or {}
            if isinstance(meta, str):
                meta = json.loads(meta)
            url = meta.get("url") or ""
            if url:
                hits.append({"name": meta.get("name") or row.get("title") or "",
                             "url": url, "score": float(row.get("score") or 0.0)})
        return hits
    except Exception as e:
        logger.warning(f"RAG retrieval unavailable, using keyword fallback: {e}")
        return []
    finally:
        if own_conn:
            own_conn.close()


def _load_documents(cursor) -> list:
    docs = []
    cursor.execute("SELECT id, course_name, course_url, field, description FROM courses")
    docs += [build_course_document(row) for row in cursor.fetchall()]

    cursor.execute("SELECT id, title, description, category FROM job_roles")
    roles = cursor.fetchall()
    skills_by_role = {}
    if roles:
        cursor.execute("SELECT job_role_id, skill_name FROM job_role_skills WHERE is_required = 1")
        for row in cursor.fetchall():
            skills_by_role.setdefault(row["job_role_id"], []).append(row["skill_name"])
    for role in roles:
        docs.append(build_role_document({**role, "skills": skills_by_role.get(role["id"], [])}))
    return docs


def index_documents(cursor=None, embed_fn=None) -> int:
    """Embed new/changed course+role docs into rag_documents. Returns count indexed."""
    embed_fn = embed_fn or _default_embed
    own_conn = None
    try:
        if cursor is None:
            from api.database import get_db_connection
            own_conn = get_db_connection()
            cursor = own_conn.cursor()
        try:
            cursor.execute("SELECT source_type, source_id, content_hash FROM rag_documents")
            existing = {(r["source_type"], r["source_id"]): r["content_hash"] for r in cursor.fetchall()}
        except Exception:
            return 0  # rag_documents not set up (extension unavailable at init)

        changed = [d for d in _load_documents(cursor)
                   if existing.get((d["source_type"], d["source_id"])) != content_hash(d["content"])]
        if not changed:
            return 0
        vectors = embed_fn([d["content"] for d in changed])
        if not vectors or len(vectors) != len(changed) or len(vectors[0]) != EMBEDDING_DIM:
            return 0
        for doc, vec in zip(changed, vectors):
            cursor.execute(
                """
                INSERT INTO rag_documents (source_type, source_id, title, content, content_hash, embedding, metadata)
                VALUES (%s, %s, %s, %s, %s, %s::vector, %s::jsonb)
                ON CONFLICT (source_type, source_id) DO UPDATE SET
                    title = EXCLUDED.title, content = EXCLUDED.content,
                    content_hash = EXCLUDED.content_hash, embedding = EXCLUDED.embedding,
                    metadata = EXCLUDED.metadata, updated_at = CURRENT_TIMESTAMP
                """,
                (doc["source_type"], doc["source_id"], doc["title"], doc["content"],
                 content_hash(doc["content"]), _vector_literal(vec), json.dumps(doc["metadata"])),
            )
        if own_conn:
            own_conn.commit()
        return len(changed)
    finally:
        if own_conn:
            own_conn.close()


def seed_rag_documents():
    """Seed-step wrapper: own connection, failures never block startup."""
    from api.database import get_db_connection
    conn = get_db_connection()
    try:
        n = index_documents(cursor=conn.cursor())
        conn.commit()
        if n:
            logger.info(f"RAG index: embedded {n} course/role document(s).")
    finally:
        conn.close()
