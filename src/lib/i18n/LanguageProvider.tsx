"use client";

import React, { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import type { Language } from "@/lib/types";
import { en, type Dictionary } from "./en";
import { kn } from "./kn";

interface LanguageContextValue {
    language: Language;
    setLanguage(lang: Language): void;
    t(key: keyof Dictionary): string;
}

const dictionaries: Record<Language, Dictionary> = {
    en,
    kn,
};

const LANGUAGE_CHANGE_EVENT = "agri-language-change";

function subscribeLanguage(onStoreChange: () => void): () => void {
    window.addEventListener("storage", onStoreChange);
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);
    return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);
    };
}

function getLanguageSnapshot(): Language {
    try {
        const stored = localStorage.getItem("language");
        if (stored === "en" || stored === "kn") {
            return stored;
        }
    } catch {
        // Ignore storage read errors
    }
    return "en";
}

function getLanguageServerSnapshot(): Language {
    return "en";
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const language = useSyncExternalStore(
        subscribeLanguage,
        getLanguageSnapshot,
        getLanguageServerSnapshot
    );

    const setLanguage = (lang: Language) => {
        try {
            localStorage.setItem("language", lang);
        } catch {
            // Ignore storage write errors
        }
        window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
    };

    useEffect(() => {
        document.documentElement.lang = language;
    }, [language]);

    const t = (key: keyof Dictionary): string => {
        return dictionaries[language][key] ?? en[key] ?? key;
    };

    return (
        <LanguageContext.Provider value={{ language, setLanguage, t }}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage(): LanguageContextValue {
    const context = useContext(LanguageContext);
    if (!context) {
        throw new Error("useLanguage must be used within a LanguageProvider");
    }
    return context;
}
