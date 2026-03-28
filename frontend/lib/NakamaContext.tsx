"use client";
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Client, Session, Socket } from '@heroiclabs/nakama-js';

// Nakama Client instance
const useSSL = process.env.NEXT_PUBLIC_NAKAMA_USE_SSL === 'true';
const serverKey = process.env.NEXT_PUBLIC_NAKAMA_SERVER_KEY || "defaultkey";
export const nakamaClient = new Client(serverKey, process.env.NEXT_PUBLIC_NAKAMA_HOST || "127.0.0.1", process.env.NEXT_PUBLIC_NAKAMA_PORT || "7350", useSSL);

export interface NakamaContextType {
    client: Client;
    session: Session | null;
    socket: Socket | null;
    login: (nickname: string) => Promise<void>;
    logout: () => void;
    isReady: boolean;
}

const NakamaContext = createContext<NakamaContextType | null>(null);

export function NakamaProvider({ children }: { children: React.ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [socket, setSocket] = useState<Socket | null>(null);
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        let isMounted = true;
        const init = async () => {
            // Asynchronous wake-up ping to spin up Render free-tier backend from sleep
            try {
                const protocol = process.env.NEXT_PUBLIC_NAKAMA_USE_SSL === 'true' ? 'https://' : 'http://';
                const host = process.env.NEXT_PUBLIC_NAKAMA_HOST || "127.0.0.1";
                const port = process.env.NEXT_PUBLIC_NAKAMA_PORT ? `:${process.env.NEXT_PUBLIC_NAKAMA_PORT}` : '';
                fetch(`${protocol}${host}${port}/`).catch(() => {});
            } catch (e) {
                // Ignore ping errors
            }

            const token = typeof window !== 'undefined' ? localStorage.getItem("nakamaToken") : null;
            if (token) {
                const s = Session.restore(token, "");
                if (!s.isexpired(Math.floor(Date.now() / 1000))) {
                    if (isMounted) setSession(s);
                    const sock = nakamaClient.createSocket(useSSL, false);
                    try {
                        await sock.connect(s, true);
                        if (isMounted) setSocket(sock);
                    } catch (e) {
                        console.error("Socket connect failed", e);
                    }
                } else {
                    localStorage.removeItem("nakamaToken");
                }
            }
            if (isMounted) setIsReady(true);
        };
        init();
        return () => { isMounted = false; };
    }, []);

    const getDeviceId = (forceRefresh = false) => {
        const cached = !forceRefresh ? localStorage.getItem("deviceId") : null;
        if (cached && cached.trim().length >= 8) {
            return cached;
        }

        const nextDeviceId = crypto.randomUUID();
        localStorage.setItem("deviceId", nextDeviceId);
        return nextDeviceId;
    };

    const buildUsernameCandidates = (nickname: string) => {
        const base = nickname.trim().slice(0, 24);
        const fallback = `${base}-${Math.floor(Math.random() * 1000)}`;
        return [base, fallback];
    };

    const getErrorMessage = async (error: unknown) => {
        if (error instanceof Response) {
            try {
                const payload = await error.json();
                return payload.message || `Authentication failed (${error.status}).`;
            } catch {
                return `Authentication failed (${error.status}).`;
            }
        }

        if (error instanceof Error) {
            return error.message;
        }

        return "Could not connect to the game server.";
    };

    const login = async (nickname: string) => {
        const trimmedNickname = nickname.trim();
        if (!trimmedNickname) {
            alert("Enter a nickname before continuing.");
            return;
        }

        try {
            const tryAuthenticate = async (forceRefreshDeviceId = false) => {
                const deviceId = getDeviceId(forceRefreshDeviceId);

                for (const username of buildUsernameCandidates(trimmedNickname)) {
                    try {
                        const s = await nakamaClient.authenticateDevice(deviceId, true, username);
                        localStorage.setItem("deviceId", deviceId);
                        return s;
                    } catch (error) {
                        if (!(error instanceof Response) || error.status !== 409) {
                            throw error;
                        }
                    }
                }

                throw new Error("Could not allocate a unique username.");
            };

            let s: Session;
            try {
                s = await tryAuthenticate(false);
            } catch (error) {
                if (!(error instanceof Response)) {
                    throw error;
                }

                s = await tryAuthenticate(true);
            }

            localStorage.setItem("nakamaToken", s.token);
            setSession(s);
            
            const sock = nakamaClient.createSocket(useSSL, false);
            await sock.connect(s, true);
            setSocket(sock);
        } catch (e) {
            console.error("Login failed or socket timed out:", e);
            alert(await getErrorMessage(e));
        }
    };

    const logout = () => {
        socket?.disconnect(false);
        setSession(null);
        setSocket(null);
        localStorage.removeItem("nakamaToken");
    };

    return (
        <NakamaContext.Provider value={{ client: nakamaClient, session, socket, login, logout, isReady }}>
            {children}
        </NakamaContext.Provider>
    );
}

export const useNakama = () => {
    const ctx = useContext(NakamaContext);
    if (!ctx) throw new Error("useNakama must be used within NakamaProvider");
    return ctx;
};
