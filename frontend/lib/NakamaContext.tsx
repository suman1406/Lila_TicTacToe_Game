"use client";
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Client, Session, Socket } from '@heroiclabs/nakama-js';

// Nakama Client instance
const useSSL = process.env.NEXT_PUBLIC_NAKAMA_USE_SSL === 'true';
export const nakamaClient = new Client("defaultkey", process.env.NEXT_PUBLIC_NAKAMA_HOST || "127.0.0.1", process.env.NEXT_PUBLIC_NAKAMA_PORT || "7350", useSSL);

export interface NakamaContextType {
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

    const login = async (nickname: string) => {
        try {
            let deviceId = localStorage.getItem("deviceId");
            if (!deviceId) {
                deviceId = crypto.randomUUID();
                localStorage.setItem("deviceId", deviceId);
            }
            const s = await nakamaClient.authenticateDevice(deviceId, true, nickname);
            localStorage.setItem("nakamaToken", s.token);
            setSession(s);
            
            const sock = nakamaClient.createSocket(useSSL, false);
            await sock.connect(s, true);
            setSocket(sock);
        } catch (e) {
            console.error("Login failed or socket timed out:", e);
            alert("Could not connect to game server. Please ensure Docker is running.");
        }
    };

    const logout = () => {
        socket?.disconnect(false);
        setSession(null);
        setSocket(null);
        localStorage.removeItem("nakamaToken");
    };

    return (
        <NakamaContext.Provider value={{ session, socket, login, logout, isReady }}>
            {children}
        </NakamaContext.Provider>
    );
}

export const useNakama = () => {
    const ctx = useContext(NakamaContext);
    if (!ctx) throw new Error("useNakama must be used within NakamaProvider");
    return ctx;
};
