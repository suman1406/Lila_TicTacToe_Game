"use client";

import { useNakama } from "../lib/NakamaContext";
import { Swords, User, LogOut } from "lucide-react";
import Link from "next/link";

export default function SiteHeader() {
  const { session, logout } = useNakama();

  return (
    <header className="navbar">
      <div className="nav-content">
        <Link href="/" className="logo">
          <Swords size={28} color="var(--primary)" />
          <span>LILA</span>
        </Link>

        {session && (
          <div className="nav-actions">
            <div className="user-tag">
              <User size={14} />
              <span>{session.username}</span>
            </div>
            <button 
              onClick={() => logout()} 
              className="btn secondary-button" 
              style={{ padding: "0.5rem 1rem", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <LogOut size={14} />
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
