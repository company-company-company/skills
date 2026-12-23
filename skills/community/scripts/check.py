"""Preview a Discord message locally. No dependencies beyond Python 3.9+."""
import argparse
from datetime import datetime, timezone
import re
import sys


def preview(text, at=None):
    warnings = []
    if at:
        moment = datetime.fromisoformat(at.replace("Z", "+00:00"))
        if moment.utcoffset() is None:
            raise ValueError("Include the UTC offset, for example +02:00")
        utc = moment.astimezone(timezone.utc)
        if "{time}" not in text:
            warnings.append("No {time} placeholder")
        text = text.replace("{time}", f"<t:{int(utc.timestamp())}:F>")
    elif "{time}" in text:
        warnings.append("Supply --at to replace {time}")
    if not text.strip():
        warnings.append("Empty message")
    if len(text.encode("utf-16-le")) // 2 > 2000:
        warnings.append("Split this message before sending (2000-unit review limit)")
    if re.search(r"@(?:everyone|here)|<@(?:[!&])?\d+>", text, re.I):
        warnings.append("Review potential notifications")
    if re.search(r"(?:discord\.gg/|discord(?:app)?\.com/invite/)", text, re.I):
        warnings.append("Check audience and expiry of invite link")
    return text, utc.isoformat() if at else None, warnings


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--at", help="ISO 8601 timestamp with UTC offset")
    args = parser.parse_args()
    try:
        body, stamp, issues = preview(sys.stdin.read(), args.at)
    except ValueError as error:
        parser.error(str(error))
    if stamp:
        print("UTC", stamp, file=sys.stderr)
    print(body)
    for issue in issues:
        print("Review:", issue, file=sys.stderr)
    sys.exit(1 if issues else 0)
