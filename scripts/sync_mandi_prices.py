import math
import os
import sys
from datetime import datetime
from typing import Any

import requests
from supabase import create_client

DATAGOV_RESOURCE_URL = (
    "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
)
STATE = "Karnataka"

CROP_ALIASES: dict[str, str] = {
    "onion": "Onion",
    "tomato": "Tomato",
    "potato": "Potato",
    "carrot": "Carrot",
    "beans": "Beans",
    "cluster beans": "Beans",
    "french beans (cluster)": "Beans",
    "french beans (frasbean)": "Beans",
    "french beans": "Beans",
}


def validate_env() -> tuple[str, str]:
    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()  # server-side only

    if not supabase_url or not service_key:
        print(
            "ERROR: Missing required environment variables SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY.",
            file=sys.stderr,
        )
        sys.exit(1)

    if not supabase_url.startswith(("http://", "https://")):
        print(
            "ERROR: SUPABASE_URL must start with http:// or https://.",
            file=sys.stderr,
        )
        sys.exit(1)

    return supabase_url, service_key


def normalize_crop(raw: Any) -> str | None:
    if raw is None:
        return None
    cleaned = str(raw).strip()
    if not cleaned or cleaned.lower() in {"nan", "none", "null"}:
        return None
    lowered = cleaned.lower()
    if lowered in CROP_ALIASES:
        return CROP_ALIASES[lowered]
    return cleaned


def parse_price(value: Any) -> float | None:
    if value is None:
        return None
    try:
        parsed = float(str(value).replace(",", "").strip())
    except (ValueError, TypeError):
        return None
    if not math.isfinite(parsed) or parsed <= 0:
        return None
    return parsed


def parse_reported_date(value: Any) -> str | None:
    if value is None:
        return None
    raw = str(value).strip()
    if not raw or raw.lower() in {"nan", "nat", "none", "null"}:
        return None

    date_part = raw.split("T")[0].split(" ")[0].strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d-%b-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(date_part, fmt).date().isoformat()
        except ValueError:
            continue

    return None


def pick_column(row: dict[str, Any], candidates: tuple[str, ...]) -> Any:
    for key in candidates:
        if key in row and row[key] is not None:
            return row[key]
    return None


def main() -> int:
    supabase_url, service_key = validate_env()
    datagov_api_key = os.environ.get("DATAGOV_API_KEY", "").strip()

    if not datagov_api_key:
        print(
            "WARNING: DATAGOV_API_KEY is not set. Skipping external mandi fetch and keeping existing market_prices rows."
        )
        return 0

    try:
        response = requests.get(
            DATAGOV_RESOURCE_URL,
            params={
                "api-key": datagov_api_key,
                "format": "json",
                "filters[state]": STATE,
                "limit": 200,
            },
            timeout=20,
        )
        response.raise_for_status()
        payload = response.json()
    except (requests.RequestException, ValueError) as exc:
        print(
            f"WARNING: Failed to fetch Karnataka mandi prices from data.gov.in: {exc}. "
            "Keeping existing market_prices rows."
        )
        return 0

    records = payload.get("records") if isinstance(payload, dict) else None
    if not isinstance(records, list) or len(records) == 0:
        print(
            "WARNING: data.gov.in returned 0 Karnataka mandi records. "
            "Keeping existing market_prices rows."
        )
        return 0

    deduped: dict[tuple[str, str, str], dict[str, Any]] = {}

    for raw_record in records:
        if not isinstance(raw_record, dict):
            continue

        row = {str(k).strip().lower(): v for k, v in raw_record.items()}

        crop = normalize_crop(pick_column(row, ("commodity", "crop")))
        raw_market = pick_column(row, ("market", "market_name", "market name"))
        raw_min = pick_column(row, ("min_price", "min price"))
        raw_max = pick_column(row, ("max_price", "max price"))
        raw_date = pick_column(row, ("arrival_date", "arrival date", "reported_on", "date"))

        min_quintal = parse_price(raw_min)
        max_quintal = parse_price(raw_max)
        reported_on = parse_reported_date(raw_date)

        if not crop or min_quintal is None or max_quintal is None or reported_on is None:
            continue

        # AGMARKNET / data.gov.in reports in Rs./Quintal (100 kg); convert to Rs./kg
        min_kg = round(min_quintal / 100.0, 2)
        max_kg = round(max_quintal / 100.0, 2)
        if min_kg > max_kg:
            min_kg, max_kg = max_kg, min_kg

        market_str = str(raw_market).strip() if raw_market is not None else ""
        if not market_str or market_str.lower() in {"nan", "none", "null"}:
            market_str = "Karnataka Mandi"

        key = (crop, market_str, reported_on)
        deduped[key] = {
            "crop": crop,
            "market": market_str,
            "min_price": min_kg,
            "max_price": max_kg,
            "reported_on": reported_on,
            "source": "data_gov_agmarknet",
            "is_sample": False,
        }

    rows_to_upsert = list(deduped.values())
    if not rows_to_upsert:
        print(
            "WARNING: No valid Karnataka mandi rows remained after normalization. "
            "Keeping existing market_prices rows."
        )
        return 0

    supabase = create_client(supabase_url, service_key)
    try:
        supabase.table("market_prices").upsert(
            rows_to_upsert,
            on_conflict="crop,market,reported_on",
        ).execute()
    except Exception as exc:
        print(f"ERROR: Supabase upsert failed: {exc}", file=sys.stderr)
        return 1

    print(
        f"Upserted {len(rows_to_upsert)} deduplicated row(s) from data.gov.in AGMARKNET."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
