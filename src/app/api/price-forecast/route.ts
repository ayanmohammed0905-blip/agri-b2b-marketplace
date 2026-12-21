import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

interface PriceRow {
  crop: string;
  market: string | null;
  min_price: number | string;
  max_price: number | string;
  reported_on: string;
  source: string | null;
  is_sample: boolean | null;
}

function toMidPrice(row: PriceRow): number {
  const minP = Number(row.min_price);
  const maxP = Number(row.max_price);
  if (Number.isFinite(minP) && Number.isFinite(maxP)) return (minP + maxP) / 2;
  return Number.isFinite(maxP) ? maxP : minP;
}

export async function GET(req: NextRequest) {
  const crop = req.nextUrl.searchParams.get("crop")?.trim();
  const market = req.nextUrl.searchParams.get("market")?.trim();
  const horizonDays = Math.min(
    Math.max(Number(req.nextUrl.searchParams.get("days") ?? 7) || 7, 1),
    30
  );

  if (!crop) {
    return NextResponse.json({ error: "Missing crop query parameter" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ error: "Supabase env vars not configured" }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  let query = supabase
    .from("market_prices")
    .select("crop, market, min_price, max_price, reported_on, source, is_sample")
    .ilike("crop", crop)
    .order("reported_on", { ascending: true })
    .limit(90);

  if (market) {
    query = query.ilike("market", market);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as PriceRow[];
  const resolvedMarket = rows[rows.length - 1]?.market ?? market ?? null;

  if (rows.length === 0) {
    return NextResponse.json({
      crop,
      market: resolvedMarket,
      status: "no_data",
      sampleCount: 0,
      label: "Estimated forecast",
      note: "No mandi history found for this crop yet.",
    });
  }

  const series = rows.map((r) => ({
    date: r.reported_on,
    midPrice: Number(toMidPrice(r).toFixed(2)),
    minPrice: Number(r.min_price),
    maxPrice: Number(r.max_price),
    source: r.source,
    isSample: Boolean(r.is_sample),
  }));

  const latest = series[series.length - 1];
  const sampleCount = series.length;

  if (sampleCount < 7) {
    return NextResponse.json({
      crop,
      market: resolvedMarket,
      status: "insufficient_history",
      sampleCount,
      latestPrice: latest.midPrice,
      latestDate: latest.date,
      horizonDays,
      label: "Estimated forecast",
      note: `Only ${sampleCount} historical point(s) available; need at least 7 for trend projection.`,
      series,
    });
  }

  const window7 = series.slice(-7);
  const movingAvg7 = window7.reduce((acc, p) => acc + p.midPrice, 0) / window7.length;

  const fitSlice = series.slice(-14);
  const n = fitSlice.length;
  const meanX = (n - 1) / 2;
  const meanY = fitSlice.reduce((acc, p) => acc + p.midPrice, 0) / n;
  let num = 0;
  let den = 0;
  fitSlice.forEach((p, idx) => {
    num += (idx - meanX) * (p.midPrice - meanY);
    den += (idx - meanX) ** 2;
  });
  const slopePerDay = den === 0 ? 0 : num / den;

  const residuals = fitSlice.map((p, idx) => p.midPrice - (meanY + slopePerDay * (idx - meanX)));
  const stdDev = Math.sqrt(residuals.reduce((acc, r) => acc + r * r, 0) / n);
  const band = Math.max(stdDev * 1.25, movingAvg7 * 0.03);

  const projectedMid = Math.max(
    0,
    movingAvg7 * 0.5 + (latest.midPrice + slopePerDay * horizonDays) * 0.5
  );

  return NextResponse.json({
    crop,
    market: resolvedMarket,
    status: "ok",
    sampleCount,
    latestPrice: latest.midPrice,
    latestDate: latest.date,
    movingAvg7: Number(movingAvg7.toFixed(2)),
    slopePerDay: Number(slopePerDay.toFixed(2)),
    horizonDays,
    forecastPrice: Number(projectedMid.toFixed(2)),
    forecastRange: {
      low: Number(Math.max(0, projectedMid - band).toFixed(2)),
      high: Number((projectedMid + band).toFixed(2)),
    },
    label: "Estimated forecast",
    note: "Blend of 7-day moving average and recent linear trend; not financial advice.",
    series,
  });
}
