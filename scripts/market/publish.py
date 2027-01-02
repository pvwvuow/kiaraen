#!/usr/bin/env python3
"""Upload a signed APK to Myket or Cafe Bazaar and send it for review.

    python3 -I scripts/market/publish.py myket|bazaar APK NOTES_FA [--auto-publish]

The first release of the app must be created by hand in the developer
panel; the API token comes from that panel (env MYKET_TOKEN or
BAZAAR_TOKEN). Without --auto-publish an approved release waits for you
to press publish in the panel.
"""
import json
import os
import sys
import urllib.error
import urllib.request
import uuid

PACKAGE = "com.kiaraen.app"
MYKET = f"https://developer.myket.ir/api/partners/applications/{PACKAGE}/release-bundle"
BAZAAR = "https://api.pishkhan.cafebazaar.ir/v1/apps/releases"


def call(method, url, headers, body=None):
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=300) as res:
            print(method, url, "->", res.status)
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {url} -> {e.code}: {e.read().decode(errors='replace')[:800]}")
    except urllib.error.URLError as e:
        sys.exit(f"{method} {url} -> not reachable from here: {e.reason}. "
                 "Upload the APK artifact by hand in the developer panel.")


def as_json(headers, data):
    return {**headers, "Content-Type": "application/json"}, json.dumps(data).encode()


def multipart(headers, fields, file_field, path):
    boundary = uuid.uuid4().hex
    out = b""
    for name, value in fields.items():
        out += (f"--{boundary}\r\nContent-Disposition: form-data; "
                f'name="{name}"\r\n\r\n{value}\r\n').encode()
    out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{file_field}\"; "
            f'filename="{os.path.basename(path)}"\r\n'
            "Content-Type: application/vnd.android.package-archive\r\n\r\n").encode()
    with open(path, "rb") as f:
        out += f.read()
    out += f"\r\n--{boundary}--\r\n".encode()
    return {**headers, "Content-Type": f"multipart/form-data; boundary={boundary}"}, out


def myket(token, apk, notes, auto):
    auth = {"X-Access-Token": token}
    h, b = as_json(auth, {
        "title": os.path.basename(apk)[:-4],
        "stagedRolloutPercent": 100,
        "translationInfos": [{"language": "fa", "description": notes}],
    })
    call("PUT", MYKET, h, b)
    # Myket documents the file field without a name.
    h, b = multipart(auth, {}, "", apk)
    call("PUT", MYKET + "/upload", h, b)
    h, b = as_json(auth, {"isManualPublish": not auto, "message": "new version"})
    call("POST", MYKET + "/commit", h, b)


def bazaar(token, apk, notes, auto):
    auth = {"CAFEBAZAAR-PISHKHAN-API-SECRET": token}
    h, b = as_json(auth, {})
    call("POST", BAZAAR + "/", h, b)
    h, b = multipart(auth, {"architecture": "all"}, "apk", apk)
    call("POST", BAZAAR + "/upload/", h, b)
    h, b = as_json(auth, {
        "changelog_fa": notes,
        "changelog_en": "Fixes and improvements",
        "developer_note": "new version",
        "staged_rollout_percentage": 100,
        "auto_publish": auto,
    })
    call("POST", BAZAAR + "/commit/", h, b)


def main(argv):
    if len(argv) < 4 or argv[1] not in ("myket", "bazaar"):
        sys.exit(__doc__)
    market, apk = argv[1], argv[2]
    with open(argv[3], encoding="utf-8") as f:
        notes = f.read().strip()
    token = os.environ.get(market.upper() + "_TOKEN", "").strip()
    if not token:
        sys.exit(f"{market.upper()}_TOKEN is empty: add it in GitHub → Settings → Secrets")
    {"myket": myket, "bazaar": bazaar}[market](token, apk, notes, "--auto-publish" in argv)


if __name__ == "__main__":
    main(sys.argv)
