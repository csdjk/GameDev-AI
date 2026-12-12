"""Audit shipped locale dictionaries without making network requests."""
from datetime import datetime, timezone
import hashlib
import json
import sys
import translate as builder

def main():
    manifest = json.loads(builder.MANIFEST.read_text(encoding="utf-8"))
    required = {row["en"] for row in manifest["entries"]}
    overrides = json.loads(builder.OVERRIDES.read_text(encoding="utf-8"))["entries"]
    runtime = json.loads((builder.ROOT / "tools/i18n/runtime-strings.json").read_text(encoding="utf-8"))
    terms = json.loads((builder.ROOT / "website/content/terms.json").read_text(encoding="utf-8"))
    titles = {term["title"]["en"] for term in terms}
    gallery = set(runtime["galleryTitles"])
    report = {
        "schema": 2,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceManifestSha256": hashlib.sha256(builder.MANIFEST.read_bytes()).hexdigest(),
        "requiredSources": len(required),
        "glossaryTerms": len(terms),
        "galleryCards": runtime["galleryCardCount"],
        "uniqueGalleryTitles": len(gallery),
        "checks": [
            "Every required source and captured gallery title has a local value",
            "All glossary titles have reviewed overrides in every added locale",
            "Protected content is unchanged unless explicitly reviewed",
            "Single-line text stays single-line without batch or protection markers",
            "Long ordinary prose cannot silently remain in English",
            "Mathematical symbols and formulas survive translation",
        ],
        "locales": {},
    }
    for locale in builder.LOCALES:
        path = builder.MESSAGES / (locale + ".json")
        values = json.loads(path.read_text(encoding="utf-8"))
        quality = [
            {"source": source, "issues": issues}
            for source, target in values.items()
            if (issues := builder.quality_issues(source, target))
        ]
        invalid = [
            source for source in required & values.keys()
            if locale not in overrides.get(source, {}) and not builder.valid(source, values[source])
        ]
        unreviewed = sorted(
            title for title in titles
            if locale not in overrides.get(title, {}) or values.get(title) != overrides[title][locale]
        )
        report["locales"][locale] = {
            "dictionaryEntries": len(values),
            "singleLineSources": sum("\n" not in s and "\r" not in s for s in values),
            "galleryTitles": len(gallery & values.keys()),
            "reviewedGlossaryTitles": len(titles) - len(unreviewed),
            "missingSources": sorted(required - values.keys()),
            "missingGalleryTitles": sorted(gallery - values.keys()),
            "unreviewedGlossaryTitles": unreviewed,
            "invalidProtectedContent": invalid,
            "qualityIssues": quality,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
    builder.atomic(builder.ROOT / "tools/i18n/quality-report.json", report)
    issues = ["missingSources", "missingGalleryTitles", "unreviewedGlossaryTitles", "invalidProtectedContent", "qualityIssues"]
    summary = {locale: {key: len(row[key]) for key in issues} for locale, row in report["locales"].items()}
    print(json.dumps({"requiredSources": len(required), "glossaryTerms": len(terms), "locales": summary}))
    return int(any(any(row[key] for key in issues) for row in report["locales"].values()))

if __name__ == "__main__":
    sys.exit(main())
