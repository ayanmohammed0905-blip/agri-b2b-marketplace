"use client";

import { useCallback, useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { en, type Dictionary } from "@/lib/i18n/en";
import { getDeliveryForOrder, upsertDelivery } from "@/lib/services/deliveries";
import { cn } from "@/lib/utils";
import type { Delivery, DeliveryStatus } from "@/lib/types";

const DELIVERY_STATUSES: DeliveryStatus[] = [
    "pending",
    "assigned",
    "picked_up",
    "in_transit",
    "delivered",
    "cancelled",
];

const DELIVERY_STATUS_KEY: Record<DeliveryStatus, keyof Dictionary> = {
    pending: "deliveryStatusPending",
    assigned: "deliveryStatusAssigned",
    picked_up: "deliveryStatusPickedUp",
    in_transit: "deliveryStatusInTransit",
    delivered: "deliveryStatusDelivered",
    cancelled: "deliveryStatusCancelled",
};

function isDictionaryKey(key: string): key is keyof Dictionary {
    return key in en;
}

function getDeliveryBadgeStyle(status: DeliveryStatus): string {
    switch (status) {
        case "pending":
            return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800";
        case "assigned":
        case "picked_up":
        case "in_transit":
            return "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800";
        case "delivered":
            return "bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300 border border-green-200 dark:border-green-800";
        case "cancelled":
            return "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800";
    }
}

function toLocalInputValue(iso: string | null): string {
    if (!iso) return "";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return "";
    const offsetMs = parsed.getTimezoneOffset() * 60000;
    return new Date(parsed.getTime() - offsetMs).toISOString().slice(0, 16);
}

function fromLocalInputValue(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
}

export interface DeliveryPanelProps {
    orderId: string;
    defaultPickupLocation?: string;
    defaultDropLocation?: string;
}

export function DeliveryPanel({
    orderId,
    defaultPickupLocation = "",
    defaultDropLocation = "",
}: DeliveryPanelProps) {
    const { t } = useLanguage();

    const [delivery, setDelivery] = useState<Delivery | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [pickupLocation, setPickupLocation] = useState(defaultPickupLocation);
    const [dropLocation, setDropLocation] = useState(defaultDropLocation);
    const [scheduledAt, setScheduledAt] = useState("");
    const [distanceKm, setDistanceKm] = useState("");
    const [estimatedFare, setEstimatedFare] = useState("");
    const [carrierName, setCarrierName] = useState("");
    const [status, setStatus] = useState<DeliveryStatus>("pending");
    const [fieldError, setFieldError] = useState<keyof Dictionary | null>(null);

    const syncFormFromDelivery = useCallback(
        (record: Delivery | null) => {
            if (record) {
                setPickupLocation(record.pickupLocation);
                setDropLocation(record.dropLocation);
                setScheduledAt(toLocalInputValue(record.scheduledAt));
                setDistanceKm(
                    record.distanceKm !== null ? String(record.distanceKm) : ""
                );
                setEstimatedFare(
                    record.estimatedFare !== null ? String(record.estimatedFare) : ""
                );
                setCarrierName(record.carrierName ?? "");
                setStatus(record.status);
            } else {
                setPickupLocation(defaultPickupLocation);
                setDropLocation(defaultDropLocation);
                setScheduledAt("");
                setDistanceKm("");
                setEstimatedFare("");
                setCarrierName("");
                setStatus("pending");
            }
        },
        [defaultPickupLocation, defaultDropLocation]
    );

    useEffect(() => {
        if (!orderId) return;
        let active = true;

        async function loadDelivery() {
            setLoading(true);
            setErrorMessage(null);
            try {
                const record = await getDeliveryForOrder(orderId);
                if (!active) return;
                setDelivery(record);
                syncFormFromDelivery(record);
            } catch (err: unknown) {
                if (!active) return;
                const msg = err instanceof Error ? err.message : String(err);
                setErrorMessage(msg);
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        void loadDelivery();

        return () => {
            active = false;
        };
    }, [orderId, syncFormFromDelivery]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFieldError(null);
        setErrorMessage(null);

        if (!pickupLocation.trim()) {
            setFieldError("errPickupLocation");
            return;
        }
        if (!dropLocation.trim()) {
            setFieldError("errDropLocation");
            return;
        }

        let parsedDistance: number | null = null;
        if (distanceKm.trim()) {
            const num = Number(distanceKm);
            if (!Number.isFinite(num) || num < 0) {
                setFieldError("errNonNegativeNumber");
                return;
            }
            parsedDistance = num;
        }

        let parsedFare: number | null = null;
        if (estimatedFare.trim()) {
            const num = Number(estimatedFare);
            if (!Number.isFinite(num) || num < 0) {
                setFieldError("errNonNegativeNumber");
                return;
            }
            parsedFare = num;
        }

        setSaving(true);
        try {
            const saved = await upsertDelivery({
                id: delivery?.id,
                orderId,
                pickupLocation,
                dropLocation,
                scheduledAt: fromLocalInputValue(scheduledAt),
                distanceKm: parsedDistance,
                estimatedFare: parsedFare,
                carrierName: carrierName.trim() || null,
                status,
            });
            setDelivery(saved);
            syncFormFromDelivery(saved);
            toast.success(t("deliverySaved"));
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            setErrorMessage(msg);
            toast.error(isDictionaryKey(msg) ? t(msg) : msg);
        } finally {
            setSaving(false);
        }
    };

    const resolvedError =
        errorMessage && isDictionaryKey(errorMessage)
            ? t(errorMessage)
            : errorMessage;

    return (
        <Card className="p-6">
            <CardHeader className="p-0 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <CardTitle className="flex items-center gap-2 text-xl font-bold">
                        <Truck className="size-5 text-primary" />
                        <span>{t("transportTitle")}</span>
                    </CardTitle>
                    {delivery ? (
                        <Badge
                            variant="secondary"
                            className={cn(
                                "px-3 py-1 text-sm font-semibold",
                                getDeliveryBadgeStyle(delivery.status)
                            )}
                        >
                            {t(DELIVERY_STATUS_KEY[delivery.status])}
                        </Badge>
                    ) : (
                        <Badge variant="outline" className="px-3 py-1 text-sm font-medium">
                            {t("noDeliveryYet")}
                        </Badge>
                    )}
                </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-4 p-0">
                {resolvedError && (
                    <div
                        role="alert"
                        className="rounded-lg bg-destructive/10 p-3 text-base font-medium text-destructive"
                    >
                        {resolvedError}
                    </div>
                )}

                {loading ? (
                    <p className="text-base text-muted-foreground">{t("loading")}</p>
                ) : (
                    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                        {fieldError && (
                            <p className="text-sm font-medium text-destructive">
                                {t(fieldError)}
                            </p>
                        )}

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="pickupLocation" className="text-base font-medium">
                                    {t("pickupLocation")}
                                </Label>
                                <Input
                                    id="pickupLocation"
                                    value={pickupLocation}
                                    onChange={(e) => setPickupLocation(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="dropLocation" className="text-base font-medium">
                                    {t("dropLocation")}
                                </Label>
                                <Input
                                    id="dropLocation"
                                    value={dropLocation}
                                    onChange={(e) => setDropLocation(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="scheduledAt" className="text-base font-medium">
                                    {t("scheduledAt")}
                                </Label>
                                <Input
                                    id="scheduledAt"
                                    type="datetime-local"
                                    value={scheduledAt}
                                    onChange={(e) => setScheduledAt(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="carrierName" className="text-base font-medium">
                                    {t("carrierName")}
                                </Label>
                                <Input
                                    id="carrierName"
                                    value={carrierName}
                                    onChange={(e) => setCarrierName(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="distanceKm" className="text-base font-medium">
                                    {t("distanceKm")}
                                </Label>
                                <Input
                                    id="distanceKm"
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={distanceKm}
                                    onChange={(e) => setDistanceKm(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="estimatedFare" className="text-base font-medium">
                                    {t("estimatedFare")}
                                </Label>
                                <Input
                                    id="estimatedFare"
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={estimatedFare}
                                    onChange={(e) => setEstimatedFare(e.target.value)}
                                    className="min-h-12 text-base"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label className="text-base font-medium">
                                    {t("deliveryStatus")}
                                </Label>
                                <Select
                                    value={status}
                                    onValueChange={(val) => setStatus(val as DeliveryStatus)}
                                >
                                    <SelectTrigger className="min-h-12 w-full text-base">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {DELIVERY_STATUSES.map((s) => (
                                            <SelectItem key={s} value={s} className="text-base">
                                                {t(DELIVERY_STATUS_KEY[s])}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div>
                            <Button
                                type="submit"
                                size="lg"
                                disabled={saving}
                                className="min-h-12 w-full sm:w-auto px-8 text-base font-bold"
                            >
                                {saving
                                    ? t("loading")
                                    : delivery
                                      ? t("saveDelivery")
                                      : t("createDelivery")}
                            </Button>
                        </div>
                    </form>
                )}
            </CardContent>
        </Card>
    );
}
