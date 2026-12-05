"""Read-only private drawing assets behind the existing signed operator session.

The pipeline map is the operator's private working drawing, so it is not part of the public
repository. It is read from the server's private asset folder:

    OFFICE_PIPELINE_STUDIO_DIR                          (explicit), or
    <OFFICE_STATE_DIR>/private-assets/pipeline-studio  (default)

When that folder does not exist, the studio shows a small public placeholder page instead.
A folder that exists but lacks a file is a broken install and answers 404.
"""
import os
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

from . import operator_config

ASSET_ROOT = None  # Tests point this at a folder. Production resolves the private folder below.
PLACEHOLDER = Path(__file__).parent / "assets" / "pipeline-studio-placeholder.html"
ASSETS = {"": ("index.html", "text/html"), "baseline.excalidraw": ("baseline.excalidraw", "application/json")}
PRIVATE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
                               "connect-src 'none'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
}


def asset_root() -> Path:
    if ASSET_ROOT is not None:
        return Path(ASSET_ROOT)
    explicit = os.environ.get("OFFICE_PIPELINE_STUDIO_DIR")
    return Path(explicit) if explicit else operator_config.state_dir() / "private-assets" / "pipeline-studio"


def register(app, session):
    def asset_response(request, asset_path):
        if not session(request):
            raise HTTPException(status_code=403, detail="운영자 검토 화면의 세션이 필요합니다", headers=PRIVATE_HEADERS)
        asset = ASSETS.get(asset_path)
        if asset is None:
            raise HTTPException(status_code=404, detail="자료를 찾을 수 없습니다", headers=PRIVATE_HEADERS)
        filename, media_type = asset
        root = asset_root()
        if asset_path == "" and not root.exists():  # Not installed here: say so instead of erroring.
            return FileResponse(PLACEHOLDER, media_type=media_type, headers=PRIVATE_HEADERS)
        path = root / filename
        if path.is_symlink() or path.resolve().parent != root.resolve() or not path.is_file():
            raise HTTPException(status_code=404, detail="자료를 찾을 수 없습니다", headers=PRIVATE_HEADERS)
        return FileResponse(path, media_type=media_type, headers=PRIVATE_HEADERS)

    @app.api_route("/api/pipeline-studio", methods=["GET", "HEAD"])
    @app.api_route("/api/pipeline-studio/", methods=["GET", "HEAD"])
    def studio(request: Request):
        return asset_response(request, "")

    @app.api_route("/api/pipeline-studio/{asset_path:path}", methods=["GET", "HEAD"])
    def studio_asset(request: Request, asset_path: str):
        return asset_response(request, asset_path)
