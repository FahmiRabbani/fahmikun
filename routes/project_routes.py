"""Project routes — /api/projects CRUD + knowledge-base file upload/delete."""

import io
import logging
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Request, HTTPException, Form, UploadFile, File

from core.database import SessionLocal, Project, ProjectFile, Session as DbSession
from src.auth_helpers import effective_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["projects"])

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_project_or_404(db, project_id: str, owner: str | None):
    q = db.query(Project).filter(Project.id == project_id)
    if owner:
        q = q.filter(Project.owner == owner)
    p = q.first()
    if not p:
        raise HTTPException(404, f"Project {project_id} not found")
    return p


def _extract_text(content: bytes, filename: str, mime_type: str = "") -> str:
    """Best-effort text extraction from uploaded bytes."""
    fname = (filename or "").lower()
    # Plain text / code / markdown
    if fname.endswith((".txt", ".md", ".py", ".js", ".ts", ".html", ".css",
                        ".json", ".yaml", ".yml", ".csv", ".log", ".sh",
                        ".bash", ".sql", ".xml", ".rst")):
        try:
            return content.decode("utf-8", errors="replace")
        except Exception:
            return content.decode("latin-1", errors="replace")
    # PDF — try pdfminer or PyPDF2, fallback to raw decode
    if fname.endswith(".pdf") or mime_type == "application/pdf":
        try:
            import pdfminer.high_level as pdfminer
            return pdfminer.extract_text(io.BytesIO(content)) or ""
        except Exception:
            pass
        try:
            import PyPDF2
            reader = PyPDF2.PdfReader(io.BytesIO(content))
            return "\n".join(p.extract_text() or "" for p in reader.pages)
        except Exception:
            pass
        return content.decode("utf-8", errors="replace")
    # Default: attempt UTF-8 decode
    try:
        return content.decode("utf-8", errors="replace")
    except Exception:
        return ""


# ---------------------------------------------------------------------------
# Project CRUD
# ---------------------------------------------------------------------------

@router.get("/projects")
def list_projects(request: Request):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        q = db.query(Project).filter(Project.is_archived == False)
        if owner:
            q = q.filter(Project.owner == owner)
        projects = q.order_by(Project.sort_order, Project.created_at.desc()).all()
        result = []
        for p in projects:
            file_count = db.query(ProjectFile).filter(ProjectFile.project_id == p.id).count()
            session_count = db.query(DbSession).filter(
                DbSession.project_id == p.id,
                DbSession.archived == False,
            ).count()
            result.append({
                "id": p.id,
                "name": p.name,
                "description": p.description or "",
                "emoji": p.emoji or "📁",
                "color": p.color,
                "custom_instructions": p.custom_instructions or "",
                "is_archived": p.is_archived,
                "sort_order": p.sort_order,
                "file_count": file_count,
                "session_count": session_count,
                "created_at": p.created_at.isoformat() if p.created_at else None,
                "updated_at": p.updated_at.isoformat() if p.updated_at else None,
            })
        return result
    finally:
        db.close()


@router.post("/projects")
async def create_project(request: Request):
    owner = effective_user(request)
    body = await request.json()
    name = (body.get("name") or "New Project").strip()[:200]
    emoji = (body.get("emoji") or "📁").strip()[:8]
    color = (body.get("color") or "").strip()[:20] or None
    description = (body.get("description") or "").strip()[:2000]
    custom_instructions = (body.get("custom_instructions") or "").strip()

    db = SessionLocal()
    try:
        now = datetime.utcnow()
        pid = str(uuid.uuid4())
        project = Project(
            id=pid,
            owner=owner,
            name=name,
            emoji=emoji,
            color=color,
            description=description,
            custom_instructions=custom_instructions,
            is_archived=False,
            sort_order=0,
            created_at=now,
            updated_at=now,
        )
        db.add(project)
        db.commit()
        db.refresh(project)
        return {
            "id": project.id,
            "name": project.name,
            "description": project.description or "",
            "emoji": project.emoji or "📁",
            "color": project.color,
            "custom_instructions": project.custom_instructions or "",
            "is_archived": project.is_archived,
            "sort_order": project.sort_order,
            "file_count": 0,
            "session_count": 0,
            "created_at": project.created_at.isoformat() if project.created_at else None,
            "updated_at": project.updated_at.isoformat() if project.updated_at else None,
        }
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating project: {e}")
        raise HTTPException(500, "Failed to create project")
    finally:
        db.close()


@router.patch("/projects/{project_id}")
async def update_project(request: Request, project_id: str):
    owner = effective_user(request)
    body = await request.json()
    db = SessionLocal()
    try:
        p = _get_project_or_404(db, project_id, owner)
        if "name" in body:
            p.name = (body["name"] or "Untitled").strip()[:200]
        if "description" in body:
            p.description = (body["description"] or "").strip()[:2000]
        if "emoji" in body:
            p.emoji = (body["emoji"] or "📁").strip()[:8]
        if "color" in body:
            p.color = (body["color"] or "").strip()[:20] or None
        if "custom_instructions" in body:
            p.custom_instructions = (body["custom_instructions"] or "").strip()
        if "sort_order" in body:
            try:
                p.sort_order = int(body["sort_order"])
            except (TypeError, ValueError):
                pass
        p.updated_at = datetime.utcnow()
        db.commit()
        return {
            "id": p.id,
            "name": p.name,
            "description": p.description or "",
            "emoji": p.emoji or "📁",
            "color": p.color,
            "custom_instructions": p.custom_instructions or "",
            "is_archived": p.is_archived,
            "sort_order": p.sort_order,
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error updating project {project_id}: {e}")
        raise HTTPException(500, "Failed to update project")
    finally:
        db.close()


@router.post("/projects/{project_id}/archive")
def archive_project(request: Request, project_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        p = _get_project_or_404(db, project_id, owner)
        p.is_archived = True
        p.updated_at = datetime.utcnow()
        db.commit()
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to archive project: {e}")
    finally:
        db.close()


@router.post("/projects/{project_id}/unarchive")
def unarchive_project(request: Request, project_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        p = _get_project_or_404(db, project_id, owner)
        p.is_archived = False
        p.updated_at = datetime.utcnow()
        db.commit()
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to unarchive project: {e}")
    finally:
        db.close()


@router.delete("/projects/{project_id}")
def delete_project(request: Request, project_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        p = _get_project_or_404(db, project_id, owner)
        # Unlink sessions (don't delete them — just remove project association)
        db.query(DbSession).filter(DbSession.project_id == project_id).update(
            {"project_id": None}, synchronize_session=False
        )
        db.delete(p)
        db.commit()
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error deleting project {project_id}: {e}")
        raise HTTPException(500, "Failed to delete project")
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Sessions within a project
# ---------------------------------------------------------------------------

@router.get("/projects/{project_id}/sessions")
def list_project_sessions(request: Request, project_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        _get_project_or_404(db, project_id, owner)
        sessions = db.query(DbSession).filter(
            DbSession.project_id == project_id,
            DbSession.archived == False,
        ).order_by(DbSession.last_message_at.desc().nulls_last()).all()
        return [
            {
                "id": s.id,
                "name": s.name,
                "model": s.model,
                "project_id": s.project_id,
                "created_at": s.created_at.isoformat() if s.created_at else None,
                "last_message_at": s.last_message_at.isoformat() if s.last_message_at else None,
                "message_count": s.message_count or 0,
            }
            for s in sessions
        ]
    finally:
        db.close()


@router.patch("/session/{session_id}/project")
async def assign_session_to_project(request: Request, session_id: str):
    """Move a session into (or out of) a project."""
    owner = effective_user(request)
    body = await request.json()
    project_id = body.get("project_id")  # None to unassign

    db = SessionLocal()
    try:
        q = db.query(DbSession).filter(DbSession.id == session_id)
        if owner:
            q = q.filter(DbSession.owner == owner)
        s = q.first()
        if not s:
            raise HTTPException(404, f"Session {session_id} not found")

        if project_id:
            # Verify project belongs to owner
            _get_project_or_404(db, project_id, owner)
            s.project_id = project_id
        else:
            s.project_id = None
        s.updated_at = datetime.utcnow()
        db.commit()
        return {"ok": True, "project_id": s.project_id}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to assign session to project: {e}")
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Knowledge-base files
# ---------------------------------------------------------------------------

@router.get("/projects/{project_id}/files")
def list_project_files(request: Request, project_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        _get_project_or_404(db, project_id, owner)
        files = db.query(ProjectFile).filter(
            ProjectFile.project_id == project_id
        ).order_by(ProjectFile.created_at).all()
        return [
            {
                "id": f.id,
                "filename": f.filename,
                "file_size": f.file_size,
                "mime_type": f.mime_type,
                "char_count": f.char_count,
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
            for f in files
        ]
    finally:
        db.close()


@router.post("/projects/{project_id}/files")
async def upload_project_file(
    request: Request,
    project_id: str,
    file: UploadFile = File(...),
):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        _get_project_or_404(db, project_id, owner)

        content_bytes = await file.read()
        if len(content_bytes) > 10 * 1024 * 1024:  # 10 MB max
            raise HTTPException(413, "File too large (max 10 MB)")

        mime_type = file.content_type or ""
        text_content = _extract_text(content_bytes, file.filename or "", mime_type)
        # Trim to ~200k chars to avoid bloating DB
        text_content = text_content[:200_000]

        now = datetime.utcnow()
        fid = str(uuid.uuid4())
        pf = ProjectFile(
            id=fid,
            project_id=project_id,
            owner=owner,
            filename=file.filename or "file",
            content=text_content,
            file_size=len(content_bytes),
            mime_type=mime_type,
            char_count=len(text_content),
            created_at=now,
            updated_at=now,
        )
        db.add(pf)

        # Update project updated_at
        p = db.query(Project).filter(Project.id == project_id).first()
        if p:
            p.updated_at = now
        db.commit()

        return {
            "id": pf.id,
            "filename": pf.filename,
            "file_size": pf.file_size,
            "mime_type": pf.mime_type,
            "char_count": pf.char_count,
            "created_at": pf.created_at.isoformat() if pf.created_at else None,
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error uploading project file: {e}")
        raise HTTPException(500, "Failed to upload file")
    finally:
        db.close()


@router.delete("/projects/{project_id}/files/{file_id}")
def delete_project_file(request: Request, project_id: str, file_id: str):
    owner = effective_user(request)
    db = SessionLocal()
    try:
        _get_project_or_404(db, project_id, owner)
        pf = db.query(ProjectFile).filter(
            ProjectFile.id == file_id,
            ProjectFile.project_id == project_id,
        ).first()
        if not pf:
            raise HTTPException(404, f"File {file_id} not found")
        db.delete(pf)
        db.commit()
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Failed to delete file: {e}")
    finally:
        db.close()


@router.get("/projects/{project_id}/context")
def get_project_context(request: Request, project_id: str):
    """Return the project's system-level context: instructions + file summaries."""
    owner = effective_user(request)
    db = SessionLocal()
    try:
        p = _get_project_or_404(db, project_id, owner)
        files = db.query(ProjectFile).filter(
            ProjectFile.project_id == project_id
        ).order_by(ProjectFile.created_at).all()
        file_list = [
            {
                "id": f.id,
                "filename": f.filename,
                "char_count": f.char_count,
                "content": f.content,
            }
            for f in files
        ]
        return {
            "project_id": p.id,
            "name": p.name,
            "custom_instructions": p.custom_instructions or "",
            "files": file_list,
        }
    finally:
        db.close()
