"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Sprout, MapPin, Calendar, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useRequireRole } from "@/lib/auth/useRequireRole";
import {
    deleteListing,
    getListingsByFarmer,
    toggleListingStatus,
} from "@/lib/services/listings";
import type { Listing } from "@/lib/types";

export default function FarmerListingsPage() {
    const { user, ready } = useRequireRole("farmer");
    const { t } = useLanguage();

    const [listings, setListings] = useState<Listing[]>([]);
    const [loadingListings, setLoadingListings] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);

    useEffect(() => {
        if (!ready || !user) return;
        let active = true;

        async function loadListings() {
            if (!user) return;
            try {
                const items = await getListingsByFarmer(user.id);
                if (active) {
                    setListings(items);
                }
            } catch (err: unknown) {
                if (active) {
                    const msg = err instanceof Error ? err.message : String(err);
                    toast.error(msg);
                }
            } finally {
                if (active) {
                    setLoadingListings(false);
                }
            }
        }

        void loadListings();

        return () => {
            active = false;
        };
    }, [ready, user]);

    if (!ready || !user || loadingListings) {
        return (
            <main className="mx-auto max-w-7xl px-4 py-12">
                <p className="text-base text-muted-foreground">{t("loading")}</p>
            </main>
        );
    }

    const handleToggle = async (listing: Listing) => {
        setBusyId(listing.id);
        try {
            const updated = await toggleListingStatus(listing.id, !listing.isAvailable);
            setListings((prev) =>
                prev.map((item) => (item.id === updated.id ? updated : item))
            );
            toast.success(t("listingUpdated"));
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            toast.error(msg);
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (id: string) => {
        setBusyId(id);
        try {
            await deleteListing(id);
            setListings((prev) => prev.filter((item) => item.id !== id));
            toast.success(t("listingDeleted"));
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            toast.error(msg);
        } finally {
            setBusyId(null);
        }
    };

    return (
        <main className="mx-auto max-w-7xl px-4 py-8 pb-16">
            <div className="flex flex-col gap-8">
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                        {t("myListings")}
                    </h1>
                    <Button size="lg" asChild className="min-h-12 gap-2 px-6 text-base font-semibold">
                        <Link href="/farmer/listings/new">
                            <Plus className="size-5" />
                            <span>{t("addCrop")}</span>
                        </Link>
                    </Button>
                </div>

                {listings.length === 0 ? (
                    <Card className="p-12 text-center">
                        <div className="flex flex-col items-center gap-4">
                            <p className="text-lg font-medium text-muted-foreground">
                                {t("noListings")}
                            </p>
                            <Button size="lg" asChild className="min-h-12 px-6 text-base font-semibold">
                                <Link href="/farmer/listings/new">
                                    <Plus className="size-5" />
                                    <span>{t("addCrop")}</span>
                                </Link>
                            </Button>
                        </div>
                    </Card>
                ) : (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {listings.map((listing) => {
                            const activeStock = listing.isAvailable && listing.quantity > 0;
                            const isBusy = busyId === listing.id;
                            return (
                                <Card key={listing.id} className="flex flex-col justify-between overflow-hidden">
                                    <div className="flex flex-col">
                                        <div className="relative aspect-video w-full overflow-hidden bg-muted">
                                            {listing.photos && listing.photos.length > 0 && listing.photos[0] ? (
                                                <img
                                                    src={listing.photos[0]}
                                                    alt={listing.crop}
                                                    className="h-full w-full object-cover"
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center bg-green-50 text-green-600 dark:bg-green-950/30 dark:text-green-400">
                                                    <Sprout className="size-16" />
                                                </div>
                                            )}
                                        </div>

                                        <CardContent className="flex flex-col gap-3 p-5">
                                            <div className="flex items-start justify-between gap-2">
                                                <h2 className="text-xl font-bold text-foreground">
                                                    {listing.crop}
                                                    {listing.variety ? ` (${listing.variety})` : ""}
                                                </h2>
                                                <Badge
                                                    variant={activeStock ? "default" : "secondary"}
                                                    className="shrink-0 text-sm font-semibold"
                                                >
                                                    {activeStock ? t("available") : t("unavailable")}
                                                </Badge>
                                            </div>

                                            <div className="flex items-baseline justify-between gap-2">
                                                <span className="text-2xl font-bold text-green-600 dark:text-green-500">
                                                    ₹{listing.askingPrice}/{listing.unit}
                                                </span>
                                                <span className="text-base font-medium text-muted-foreground">
                                                    {listing.quantity} {listing.unit}
                                                </span>
                                            </div>

                                            <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm text-muted-foreground">
                                                <div className="flex items-center gap-2">
                                                    <MapPin className="size-4 shrink-0 text-primary" />
                                                    <span>{listing.location}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Calendar className="size-4 shrink-0 text-primary" />
                                                    <span>{listing.harvestDate}</span>
                                                </div>
                                            </div>
                                        </CardContent>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isBusy}
                                            onClick={() => void handleToggle(listing)}
                                            className="min-h-12 flex-1 text-base font-medium"
                                        >
                                            {listing.isAvailable
                                                ? t("markUnavailable")
                                                : t("markAvailable")}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isBusy}
                                            aria-label={t("deleteListing")}
                                            onClick={() => void handleDelete(listing.id)}
                                            className="min-h-12 px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                        >
                                            <Trash2 className="size-5" />
                                        </Button>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>
        </main>
    );
}
