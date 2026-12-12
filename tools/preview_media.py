"""Maintain card thumbnails and fingerprint every rendition of a captured preview.

The cover is the image oracle. Do not publish an unrelated/older derivative.
Existing equivalent thumbnails are retained to avoid rewriting the whole library.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import time

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = "website/content/preview-media.json"
THUMB_SIZE = (384, 216)
MAX_THUMB_MAE = 3.0


def sha(data):
    return hashlib.sha256(data).hexdigest()


def replace(part, path):
    for delay in (.05, .15, .4, .8):
        try:
            os.replace(part, path)
            return
        except PermissionError:
            time.sleep(delay)
    os.replace(part, path)


def thumbnail_mae(cover, thumb):
    with Image.open(cover) as src, Image.open(thumb) as image:
        if image.size != THUMB_SIZE:
            return float("inf")
        source = src.convert("RGB").resize(THUMB_SIZE, Image.Resampling.LANCZOS)
        return sum(ImageStat.Stat(ImageChops.difference(source, image.convert("RGB"))).mean) / 3


def refresh(root=ROOT):
    root = Path(root)
    public = root / "website/public"
    path = root / REGISTRY
    previous = json.loads(path.read_text("utf8")) if path.is_file() else {}
    records = {}
    updated = []
    for collection in ("unity", "urp", "skills"):
        for cover in sorted((public / "effect-covers" / collection).glob("*.webp")):
            if cover.name.endswith(".partial.webp"):
                continue
            key = collection + ":" + cover.stem
            body = cover.read_bytes()
            cover_hash = sha(body)
            thumb = public / "effect-thumbnails" / collection / cover.name
            thumb.parent.mkdir(parents=True, exist_ok=True)
            old = previous.get(key, {})
            thumb_hash = sha(thumb.read_bytes()) if thumb.is_file() else ""
            # A first-run audit compares actual decoded images. Every later
            # capture reuses that proof only if both exact hashes still match.
            verified = old.get("coverSha256") == cover_hash and old.get("thumbnailSha256") == thumb_hash and bool(thumb_hash)
            if not verified:
                mae = thumbnail_mae(cover, thumb) if thumb.is_file() else float("inf")
                if mae > MAX_THUMB_MAE:
                    with Image.open(cover) as image:
                        image = image.convert("RGB").resize(THUMB_SIZE, Image.Resampling.LANCZOS)
                    part = thumb.with_suffix(".partial.webp")
                    image.save(part, format="WEBP", quality=80, method=4)
                    if thumbnail_mae(cover, part) > MAX_THUMB_MAE:
                        image.save(part, format="WEBP", lossless=True, method=4)
                    replace(part, thumb)
                    updated.append(key)
                    thumb_hash = sha(thumb.read_bytes())
            movie = cover.with_suffix(".mp4")
            card = hashlib.sha256(body)
            if movie.is_file():
                card.update(movie.read_bytes())
            record = {"coverSha256": cover_hash, "thumbnailSha256": thumb_hash, "card": card.hexdigest()[:12], "thumbnail": thumb_hash[:12]}
            poster = public / "effect-posters" / collection / cover.name
            if poster.is_file():
                digest = hashlib.sha256(poster.read_bytes())
                for variant in ("wide", "mobile"):
                    other = public / "effect-posters" / variant / collection / cover.name
                    if other.is_file():
                        digest.update(other.read_bytes())
                record["poster"] = digest.hexdigest()[:12]
            records[key] = record
    if records != previous:
        part = path.with_suffix(".partial.json")
        part.write_text(json.dumps(records, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf8")
        replace(part, path)
    print(f"Preview media: {len(records)} covers verified, {len(updated)} thumbnails refreshed", flush=True)
    for key in updated:
        print("  " + key, flush=True)
    return records


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args()
    refresh(args.root)
