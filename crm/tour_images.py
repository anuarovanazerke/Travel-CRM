from pathlib import PurePosixPath
from urllib.parse import urlsplit


def normalize_tour_image_path(value):
    """Accept HTTP(S) URLs or paths rooted inside static/tours/ only."""
    value = (value or "").strip()
    if not value:
        return ""
    parsed = urlsplit(value)
    if parsed.scheme:
        if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
            raise ValueError("Use an http:// or https:// photo URL.")
        return value
    if "\\" in value or value.startswith("//"):
        raise ValueError("Use a local path under static/tours/ or an http(s) URL.")
    relative = value.lstrip("/")
    if relative.startswith("static/"):
        relative = relative[len("static/"):]
    path = PurePosixPath(relative)
    if not relative.startswith("tours/") or any(part in {"", ".", ".."} for part in path.parts) or len(path.parts) < 2:
        raise ValueError("Local photos must be inside static/tours/.")
    return path.as_posix()


def tour_image_src(tour):
    """Return a safe browser source, or None so the UI can show its placeholder."""
    try:
        normalized = normalize_tour_image_path(getattr(tour, "image_path", ""))
    except ValueError:
        return None
    if not normalized:
        return None
    if urlsplit(normalized).scheme:
        return normalized
    return f"/static/{normalized}"


def validate_photo_url(value):
    value = (value or "").strip()
    parsed = urlsplit(value)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        raise ValueError("Photo URL must use http:// or https://.")
    return value
