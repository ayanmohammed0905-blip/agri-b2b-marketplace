"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useAuth, homePathForRole } from "@/lib/auth/AuthProvider";
import { checkBackend, type BackendStatus } from "@/lib/supabase/client";
import { en, type Dictionary } from "@/lib/i18n/en";

function isDictionaryKey(key: string): key is keyof Dictionary {
    return key in en;
}

const loginSchema = z.object({
    phone: z.string().regex(/^[6-9]\d{9}$/, { message: "errPhone" }),
    password: z.string().min(6, { message: "errPassword" }),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginPage() {
    const { t } = useLanguage();
    const { login: authLogin } = useAuth();
    const router = useRouter();

    const [serverError, setServerError] = useState<string | null>(null);
    const [lastAttempt, setLastAttempt] = useState<{ phone: string; password?: string } | null>(null);
    const [retrying, setRetrying] = useState(false);
    const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);
    const [checkingBackend, setCheckingBackend] = useState(false);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<LoginFormData>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            phone: "",
            password: "",
        },
    });

    const backendMode = process.env.NEXT_PUBLIC_BACKEND || "mock";
    const isMock = backendMode === "mock";
    const isSupabase = backendMode === "supabase";
    const isNetworkOrConfigError =
        serverError === "errNetwork" || serverError === "errConfig";

    const runBackendCheck = useCallback(async () => {
        if (!isSupabase) return;
        setCheckingBackend(true);
        try {
            const status = await checkBackend();
            setBackendStatus(status);
        } finally {
            setCheckingBackend(false);
        }
    }, [isSupabase]);

    useEffect(() => {
        if (!isSupabase) return;
        let active = true;
        checkBackend()
            .then((status) => {
                if (active) {
                    setBackendStatus(status);
                }
            })
            .catch(() => {
                if (active) {
                    setBackendStatus("unreachable");
                }
            });
        return () => {
            active = false;
        };
    }, [isSupabase]);

    const handleLogin = async (phone: string, password?: string) => {
        setLastAttempt({ phone, password });
        try {
            setServerError(null);
            const user = await authLogin(phone, password);
            router.push(homePathForRole(user.role));
        } catch (err) {
            if (err instanceof Error) {
                setServerError(err.message);
            } else {
                setServerError("errLogin");
            }
        }
    };

    const onSubmit = async (data: LoginFormData) => {
        await handleLogin(data.phone, data.password);
    };

    const handleRetry = async () => {
        setRetrying(true);
        try {
            if (lastAttempt) {
                await handleLogin(lastAttempt.phone, lastAttempt.password);
            } else {
                await handleSubmit(onSubmit)();
            }
        } finally {
            setRetrying(false);
        }
    };

    return (
        <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-4">
            <Card className="w-full max-w-md p-6">
                <CardHeader className="mb-6 p-0 text-center">
                    <CardTitle className="text-2xl font-bold">
                        {t("loginTitle")}
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    {isSupabase &&
                        (backendStatus === "unreachable" || backendStatus === "misconfigured") && (
                            <div
                                role="alert"
                                className="mb-4 flex flex-col gap-3 rounded-lg bg-destructive/10 p-3 text-base font-medium text-destructive"
                            >
                                <p>
                                    {backendStatus === "unreachable"
                                        ? t("errNetwork")
                                        : t("errConfig")}
                                </p>
                                {backendStatus === "unreachable" && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={checkingBackend}
                                        onClick={() => void runBackendCheck()}
                                        className="min-h-12 w-fit text-base font-medium text-foreground"
                                    >
                                        {t("retry")}
                                    </Button>
                                )}
                            </div>
                        )}
                    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        {serverError && (
                            <div
                                role="alert"
                                className="flex flex-col gap-3 rounded-lg bg-destructive/10 p-3 text-base font-medium text-destructive"
                            >
                                <p>{isDictionaryKey(serverError) ? t(serverError) : serverError}</p>
                                {isNetworkOrConfigError && (
                                    <div className="flex flex-wrap gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isSubmitting || retrying}
                                            onClick={handleRetry}
                                            className="min-h-12 text-base font-medium text-foreground"
                                        >
                                            {t("retry")}
                                        </Button>
                                        {isMock && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                disabled={isSubmitting || retrying}
                                                onClick={() => handleLogin("9000000001", "demo123")}
                                                className="min-h-12 text-base font-medium"
                                            >
                                                {t("useDemoMode")}
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="phone" className="text-base">{t("phone")}</Label>
                            <Input
                                id="phone"
                                type="tel"
                                className="min-h-12 text-base"
                                {...register("phone")}
                            />
                            {errors.phone?.message && (
                                <p className="text-sm font-medium text-destructive">
                                    {t(errors.phone.message as keyof Dictionary)}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="password" className="text-base">{t("password")}</Label>
                            <Input
                                id="password"
                                type="password"
                                className="min-h-12 text-base"
                                {...register("password")}
                            />
                            {errors.password?.message && (
                                <p className="text-sm font-medium text-destructive">
                                    {t(errors.password.message as keyof Dictionary)}
                                </p>
                            )}
                        </div>

                        <Button
                            type="submit"
                            disabled={isSubmitting || retrying}
                            className="mt-2 min-h-12 w-full text-base font-semibold"
                        >
                            {t("login")}
                        </Button>
                    </form>

                    {/* Demo Login Section */}
                    {isMock && (
                        <div className="mt-6 border-t border-border pt-6">
                            <p className="mb-3 text-center text-sm text-muted-foreground">
                                {t("demoNote")}
                            </p>
                            <div className="flex flex-col gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-12 w-full text-base font-medium"
                                    onClick={() => handleLogin("9000000001", "demo123")}
                                >
                                    {t("demoFarmer")}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-12 w-full text-base font-medium"
                                    onClick={() => handleLogin("9000000011", "demo123")}
                                >
                                    {t("demoBuyer")}
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* No account */}
                    <div className="mt-6 text-center text-sm text-muted-foreground">
                        <span>{t("noAccount")} </span>
                        <Link
                            href="/register"
                            className="font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
                        >
                            {t("register")}
                        </Link>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
