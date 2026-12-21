// Deliveries service with Supabase integration and localStorage mock fallback.

import type { Delivery, DeliveryStatus } from "@/lib/types";
import { getSupabase } from "@/lib/supabase/client";
import { deliveryFromRow, type DeliveryRow } from "@/lib/supabase/mappers";

const DELIVERIES_KEY = "agri-deliveries-v1";

const DELIVERY_SELECT =
    "id, order_id, pickup_location, drop_location, scheduled_at, distance_km, estimated_fare, carrier_name, status";

function isSupabaseMode(): boolean {
    return process.env.NEXT_PUBLIC_BACKEND === "supabase";
}

function getStoredDeliveries(): Delivery[] {
    try {
        const raw = localStorage.getItem(DELIVERIES_KEY);
        if (raw) {
            return JSON.parse(raw) as Delivery[];
        }
    } catch {
        // Ignore storage read errors in mock mode
    }
    return [];
}

function saveStoredDeliveries(deliveries: Delivery[]): void {
    try {
        localStorage.setItem(DELIVERIES_KEY, JSON.stringify(deliveries));
    } catch {
        // Ignore storage write errors in mock mode
    }
}

export interface UpsertDeliveryInput {
    id?: string;
    orderId: string;
    pickupLocation: string;
    dropLocation: string;
    scheduledAt: string | null;
    distanceKm: number | null;
    estimatedFare: number | null;
    carrierName: string | null;
    status: DeliveryStatus;
}

export async function getDeliveryForOrder(orderId: string): Promise<Delivery | null> {
    if (!isSupabaseMode()) {
        const all = getStoredDeliveries();
        return all.find((d) => d.orderId === orderId) ?? null;
    }

    const supabase = getSupabase();
    const {
        data: { session },
        error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
        throw new Error(sessionError.message);
    }

    if (!session?.user) {
        throw new Error("errAuthRequired");
    }

    const { data, error } = await supabase
        .from("deliveries")
        .select(DELIVERY_SELECT)
        .eq("order_id", orderId)
        .limit(1)
        .maybeSingle();

    if (error) {
        throw new Error(error.message);
    }

    return data ? deliveryFromRow(data as DeliveryRow) : null;
}

export async function upsertDelivery(input: UpsertDeliveryInput): Promise<Delivery> {
    const cleanPickup = input.pickupLocation.trim();
    const cleanDrop = input.dropLocation.trim();
    const cleanCarrier = input.carrierName ? input.carrierName.trim() : null;

    if (!isSupabaseMode()) {
        const all = getStoredDeliveries();
        const existingIndex = all.findIndex(
            (d) => (input.id && d.id === input.id) || d.orderId === input.orderId
        );

        const nextRecord: Delivery = {
            id: existingIndex >= 0 ? all[existingIndex].id : `d${Date.now()}`,
            orderId: input.orderId,
            pickupLocation: cleanPickup,
            dropLocation: cleanDrop,
            scheduledAt: input.scheduledAt,
            distanceKm: input.distanceKm,
            estimatedFare: input.estimatedFare,
            carrierName: cleanCarrier || null,
            status: input.status,
        };

        if (existingIndex >= 0) {
            all[existingIndex] = nextRecord;
        } else {
            all.unshift(nextRecord);
        }

        saveStoredDeliveries(all);
        return nextRecord;
    }

    const supabase = getSupabase();
    const {
        data: { session },
        error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
        throw new Error(sessionError.message);
    }

    if (!session?.user) {
        throw new Error("errAuthRequired");
    }

    const payload = {
        pickup_location: cleanPickup,
        drop_location: cleanDrop,
        scheduled_at: input.scheduledAt,
        distance_km: input.distanceKm,
        estimated_fare: input.estimatedFare,
        carrier_name: cleanCarrier || null,
        status: input.status,
    };

    if (input.id) {
        const { data, error } = await supabase
            .from("deliveries")
            .update(payload)
            .eq("id", input.id)
            .select(DELIVERY_SELECT)
            .single();

        if (error || !data) {
            throw new Error(error?.message || "Failed to update delivery");
        }

        return deliveryFromRow(data as DeliveryRow);
    }

    const { data, error } = await supabase
        .from("deliveries")
        .insert({
            order_id: input.orderId,
            ...payload,
        })
        .select(DELIVERY_SELECT)
        .single();

    if (error || !data) {
        throw new Error(error?.message || "Failed to create delivery");
    }

    return deliveryFromRow(data as DeliveryRow);
}
