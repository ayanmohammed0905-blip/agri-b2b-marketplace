import os
from datetime import date, timedelta
from agmarknet import Agmarknet
from supabase import create_client

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]  # server-side only

supabase = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)
api = Agmarknet()

CROPS = ["Onion", "Beans", "Potato", "Tomato", "Carrot"]
STATE = "Karnataka"

to_dt = date.today().isoformat()
from_dt = (date.today() - timedelta(days=3)).isoformat()

rows_to_upsert = []
for crop in CROPS:
    df = api.report(
        from_date=from_dt,
        to_date=to_dt,
        commodity=crop,
        state=STATE,
        data_type="price",
    )
    if df is None or df.empty:
        continue

    for _, r in df.iterrows():
        # AGMARKNET reports in Rs./Quintal (100 kg); convert to Rs./kg
        min_p = float(r["min_price"]) / 100.0
        max_p = float(r["max_price"]) / 100.0
        rows_to_upsert.append({
            "crop": crop,
            "market": str(r.get("market_name", "Karnataka Mandi")),
            "min_price": round(min_p, 2),
            "max_price": round(max_p, 2),
            "reported_on": str(r["arrival_date"])[:10],
            "source": "agmarknet",
            "is_sample": False,
        })

if rows_to_upsert:
    supabase.table("market_prices").upsert(
        rows_to_upsert,
        on_conflict="crop,market,reported_on",
    ).execute()
    print(f"Upserted {len(rows_to_upsert)} rows from AGMARKNET.")
else:
    print("No new rows returned.")
