from __future__ import annotations

import html
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db, get_engine, get_session_factory
from app.models import Event
from app.routers import auth, events, participants, public_reveal
from app.services.code_generator import normalize_code
from app.services.scheduler import SchedulerRunner

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")


def _resolve_static_dir() -> Path | None:
    candidates = [
        Path("/app/static"),
        Path(__file__).resolve().parents[2] / "frontend" / "dist",
    ]
    for p in candidates:
        if (p / "index.html").is_file():
            return p
    return None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    runner: SchedulerRunner | None = None
    if not settings.IS_TESTING:
        runner = SchedulerRunner(get_session_factory(), get_engine(), interval_seconds=30)
        runner.start()
    try:
        yield
    finally:
        if runner is not None:
            await runner.stop()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Adivinha? — Amigo Oculto", version="1.0.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(events.router)
    app.include_router(participants.router)
    app.include_router(public_reveal.router)

    static_dir = _resolve_static_dir()
    if static_dir is not None:
        assets_dir = static_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
        icons_dir = static_dir / "icons"
        if icons_dir.is_dir():
            app.mount("/icons", StaticFiles(directory=str(icons_dir)), name="icons")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False, response_model=None)
    async def spa_fallback(
        full_path: str,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ) -> HTMLResponse | FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            from fastapi import HTTPException

            raise HTTPException(status_code=404, detail="Rota da API não encontrada.")

        # Serve static root files like manifest.webmanifest or favicon if present
        if static_dir is not None and full_path:
            candidate = (static_dir / full_path).resolve()
            if str(candidate).startswith(str(static_dir.resolve())) and candidate.is_file():
                return FileResponse(candidate)

        is_event_route = full_path == "e" or full_path.startswith("e/")
        headers = {"X-Robots-Tag": "noindex, nofollow"} if is_event_route else {}

        base_html = (
            (static_dir / "index.html").read_text(encoding="utf-8")
            if static_dir is not None
            else "<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'><title>Adivinha?</title></head><body><div id='root'></div></body></html>"
        )

        if is_event_route:
            parts = full_path.split("/")
            og_title = "Adivinha? — Amigo Oculto"
            og_desc = "Acesse o amigo oculto com o código do evento."
            if len(parts) >= 2 and parts[1]:
                ev_code = normalize_code(parts[1])[:4]
                ev = await db.scalar(select(Event).where(Event.code == ev_code))
                if ev is not None:
                    og_title = f"Adivinha? — {html.escape(ev.title)}"
                    og_desc = "Participe ou acesse seu sorteio do amigo oculto."
            meta_tags = (
                '<meta name="robots" content="noindex, nofollow">\n'
                f'<meta property="og:title" content="{og_title}">\n'
                f'<meta property="og:description" content="{og_desc}">\n'
            )
            base_html = base_html.replace("</head>", f"{meta_tags}</head>", 1)

        return HTMLResponse(content=base_html, headers=headers)

    return app


app = create_app()
