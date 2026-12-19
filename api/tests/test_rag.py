"""RAG retrieval over courses/job roles (pgvector), with keyword fallback.

Hermetic: fake deterministic embeddings + fake cursor. No Gemini key, no DB.
"""
from api import rag


VOCAB = ["machine", "learning", "data", "react", "python"]


def fake_embed(texts):
    """Keyword-count vectors padded to the production embedding dimension."""
    out = []
    for text in texts:
        t = text.lower()
        vec = [float(t.count(w)) for w in VOCAB] + [0.0] * (rag.EMBEDDING_DIM - len(VOCAB))
        if not any(vec):
            vec[0] = 1.0
        out.append(vec)
    return out


class FakeCursor:
    """Canned rows keyed by a substring of the SQL, records every execute."""

    def __init__(self, responses=None):
        self.responses = responses or {}
        self.calls = []
        self._rows = []

    def execute(self, sql, params=None):
        self.calls.append((sql, params))
        self._rows = []
        for key, rows in self.responses.items():
            if key in sql:
                self._rows = rows
                break

    def fetchall(self):
        return self._rows

    def fetchone(self):
        return self._rows[0] if self._rows else None


def test_build_course_document_carries_name_field_and_url():
    doc = rag.build_course_document(
        {"id": 7, "course_name": "React Crash Course", "course_url": "https://x/react",
         "field": "Web Development", "description": "Components and hooks"}
    )
    assert doc["source_type"] == "course"
    assert doc["source_id"] == "7"
    assert doc["metadata"] == {"name": "React Crash Course", "url": "https://x/react",
                                "field": "Web Development"}
    assert "React Crash Course" in doc["content"]
    assert "Components and hooks" in doc["content"]


def test_build_role_document_joins_required_skills():
    doc = rag.build_role_document(
        {"id": 3, "title": "Data Scientist", "description": "Builds models",
         "category": "Data", "skills": ["Python", "Machine Learning"]})
    assert doc["source_type"] == "role"
    assert doc["source_id"] == "3"
    assert doc["metadata"]["role"] == "Data Scientist"
    assert "Python" in doc["content"] and "Machine Learning" in doc["content"]


def test_retrieve_courses_ranks_by_similarity_and_maps_name_url():
    cursor = FakeCursor({"rag_documents": [
        {"title": "Machine Learning Crash Course", "metadata": {"name": "ML Crash", "url": "https://ml"},
         "score": 0.91},
        {"title": "React Course", "metadata": {"name": "React", "url": "https://react"},
         "score": 0.12},
    ]})
    hits = rag.retrieve_courses("machine learning data", cursor=cursor,
                                embed_fn=lambda texts: fake_embed(texts), limit=5)
    assert hits[0] == {"name": "ML Crash", "url": "https://ml", "score": 0.91}
    # The vector literal and course-only filter reached SQL.
    sql, params = cursor.calls[0]
    assert "source_type = 'course'" in sql
    assert params[0].startswith("[") and params[0].endswith("]")


def test_retrieve_courses_returns_empty_without_embeddings():
    cursor = FakeCursor()
    hits = rag.retrieve_courses("anything", cursor=cursor, embed_fn=lambda texts: None)
    assert hits == []
    assert cursor.calls == []  # no query issued when embedding unavailable


def test_index_documents_skips_unchanged_and_embeds_new():
    course = {"id": 1, "course_name": "Python Basics", "course_url": "https://py",
              "field": "Programming", "description": ""}
    doc = rag.build_course_document(course)
    cursor = FakeCursor({
        "FROM courses": [course],
        "FROM job_roles": [],
        "FROM rag_documents": [
            {"source_type": "course", "source_id": "1", "content_hash": rag.content_hash(doc["content"])}
        ],
    })
    embedded = []

    def counting_embed(texts):
        embedded.extend(texts)
        return fake_embed(texts)

    n = rag.index_documents(cursor=cursor, embed_fn=counting_embed)
    assert n == 0
    assert embedded == []  # unchanged hash -> no embedding call, no upsert
    assert not any("INSERT INTO rag_documents" in sql for sql, _ in cursor.calls)

    # Changed content -> embedded and upserted exactly once.
    cursor2 = FakeCursor({"FROM courses": [course], "FROM job_roles": [], "FROM rag_documents": []})
    n2 = rag.index_documents(cursor=cursor2, embed_fn=counting_embed)
    assert n2 == 1
    assert len(embedded) == 1
    assert any("INSERT INTO rag_documents" in sql for sql, _ in cursor2.calls)
