import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export type BackendStatus = "ok" | "unreachable" | "misconfigured";

function getValidatedConfig(): { url: string; anonKey: string } {
    const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

    let url = rawUrl.replace(/\/+$/, "");
    if (url.endsWith("/rest/v1")) {
        url = url.slice(0, -"/rest/v1".length).replace(/\/+$/, "");
    }

    if (!url.startsWith("https://") || !anonKey) {
        throw new Error("errConfig");
    }

    return { url, anonKey };
}

export function getSupabase(): SupabaseClient {
    if (client) {
        return client;
    }

    const { url, anonKey } = getValidatedConfig();
    client = createClient(url, anonKey);
    return client;
}

export async function checkBackend(): Promise<BackendStatus> {
    let url: string;
    let anonKey: string;
    try {
        ({ url, anonKey } = getValidatedConfig());
    } catch {
        return "misconfigured";
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
        const response = await fetch(`${url}/auth/v1/health`, {
            method: "GET",
            headers: {
                apikey: anonKey,
            },
            signal: controller.signal,
        });

        if (response.ok) {
            return "ok";
        }

        if (response.status === 401 || response.status === 403 || response.status === 404) {
            return "misconfigured";
        }

        return "unreachable";
    } catch {
        return "unreachable";
    } finally {
        clearTimeout(timeoutId);
    }
}
