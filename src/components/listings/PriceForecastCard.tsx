"use client";

import { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

interface ForecastSeriesPoint {
    date: string;
    midPrice: number;
    minPrice: number;
    maxPrice: number;
    source: string | null;
    isSample: boolean;
}

interface ForecastNoDataResponse {
    crop: string;
    market: string | null;
    status: "no_data";
    sampleCount: number;
    label: string;
    note: string;
}

interface ForecastInsufficientResponse {
    crop: string;
    market: string | null;
    status: "insufficient_history";
    sampleCount: number;
    latestPrice: number;
    latestDate: string;
    horizonDays: number;
    label: string;
    note: string;
    series: ForecastSeriesPoint[];
}

interface ForecastOkResponse {
    crop: string;
    market: string | null;
    status: "ok";
    sampleCount: number;
    latestPrice: number;
    latestDate: string;
    movingAvg7: number;
    slopePerDay: number;
    horizonDays: number;
    forecastPrice: number;
    forecastRange: {
        low: number;
        high: number;
    };
    label: string;
    note: string;
    series: ForecastSeriesPoint[];
}

type PriceForecastResponse =
    | ForecastNoDataResponse
    | ForecastInsufficientResponse
    | ForecastOkResponse;

interface ForecastRequestState {
    requestKey: string;
    data: PriceForecastResponse | null;
    hasError: boolean;
}

export interface PriceForecastCardProps {
    crop: string;
    market?: string;
}

export function PriceForecastCard({ crop, market }: PriceForecastCardProps) {
    const { t } = useLanguage();
    const trimmedCrop = crop.trim();
    const trimmedMarket = market?.trim() ?? "";
    const requestKey = `${trimmedCrop.toLowerCase()}::${trimmedMarket.toLowerCase()}`;

    const [requestState, setRequestState] = useState<ForecastRequestState | null>(null);

    useEffect(() => {
        if (!trimmedCrop) {
            return;
        }

        let active = true;
        const controller = new AbortController();

        const timer = setTimeout(async () => {
            try {
                const params = new URLSearchParams({
                    crop: trimmedCrop,
                    days: "7",
                });
                if (trimmedMarket) {
                    params.set("market", trimmedMarket);
                }

                const res = await fetch(`/api/price-forecast?${params.toString()}`, {
                    signal: controller.signal,
                });

                if (!res.ok) {
                    if (active) {
                        setRequestState({
                            requestKey,
                            data: null,
                            hasError: true,
                        });
                    }
                    return;
                }

                const payload = (await res.json()) as PriceForecastResponse;
                if (active) {
                    setRequestState({
                        requestKey,
                        data: payload,
                        hasError: false,
                    });
                }
            } catch (err: unknown) {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }
                if (active) {
                    setRequestState({
                        requestKey,
                        data: null,
                        hasError: true,
                    });
                }
            }
        }, 300);

        return () => {
            active = false;
            clearTimeout(timer);
            controller.abort();
        };
    }, [trimmedCrop, trimmedMarket, requestKey]);

    if (!trimmedCrop) {
        return null;
    }

    const isCurrent = requestState?.requestKey === requestKey;
    const loading = !isCurrent;
    const hasError = isCurrent && requestState.hasError;
    const forecast = isCurrent ? requestState.data : null;

    const latestPoint =
        forecast && "series" in forecast && forecast.series.length > 0
            ? forecast.series[forecast.series.length - 1]
            : null;

    return (
        <Card className="border-border bg-muted/30 p-4">
            <CardContent className="flex flex-col gap-2.5 p-0 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                        <TrendingUp className="size-4 text-primary" />
                        <span>{t("priceForecastTitle")}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="text-xs font-medium">
                            {t("estimatedForecast")}
                        </Badge>
                        {latestPoint?.isSample && (
                            <Badge variant="outline" className="text-xs">
                                {t("sampleData")}
                            </Badge>
                        )}
                    </div>
                </div>

                {loading && (
                    <p className="text-muted-foreground">{t("loading")}</p>
                )}

                {!loading && hasError && (
                    <p className="text-muted-foreground">{t("forecastUnavailable")}</p>
                )}

                {!loading && !hasError && forecast?.status === "no_data" && (
                    <p className="text-muted-foreground">{t("forecastNoData")}</p>
                )}

                {!loading && !hasError && forecast?.status === "insufficient_history" && (
                    <div className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-muted-foreground">{t("latestMandiPrice")}</span>
                            <span className="text-base font-bold text-foreground">
                                ₹{forecast.latestPrice}
                                {forecast.market ? ` (${forecast.market})` : ""}
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {t("forecastSamples")}: {forecast.sampleCount} · {t("reportedOn")} {forecast.latestDate}
                        </p>
                        <p className="text-muted-foreground">{t("forecastInsufficientHistory")}</p>
                    </div>
                )}

                {!loading && !hasError && forecast?.status === "ok" && (
                    <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-muted-foreground">{t("latestMandiPrice")}</span>
                            <span className="font-semibold text-foreground">
                                ₹{forecast.latestPrice}
                                {forecast.market ? ` (${forecast.market})` : ""}
                            </span>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-muted-foreground">{t("forecast7Day")}</span>
                            <span className="text-lg font-bold text-primary">
                                ₹{forecast.forecastPrice}
                            </span>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-muted-foreground">{t("forecastRange")}</span>
                            <span className="font-medium text-foreground">
                                ₹{forecast.forecastRange.low} – ₹{forecast.forecastRange.high}
                            </span>
                        </div>

                        <div className="border-t border-border/60 pt-2 text-xs text-muted-foreground flex flex-col gap-1">
                            <p>
                                {t("forecastSamples")}: {forecast.sampleCount} · {t("reportedOn")} {forecast.latestDate}
                                {latestPoint?.source ? ` · ${t("forecastSource")}: ${latestPoint.source}` : ""}
                            </p>
                            <p>{t("forecastDisclaimer")}</p>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
