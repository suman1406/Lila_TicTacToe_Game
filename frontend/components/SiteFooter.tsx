import { Cpu, ExternalLink } from "lucide-react";

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer-content">
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Cpu size={16} />
          <span>Powered by Nakama Realtime Runtime & Next.js</span>
        </div>
        
        <div className="footer-links">
          <a href="https://github.com/suman1406/Lila_TicTacToe_Game" target="_blank" rel="noopener noreferrer" className="logo" style={{ fontSize: "0.9rem", opacity: 0.7 }}>
            <ExternalLink size={18} />
            Source Code
          </a>
        </div>
      </div>
      
      <p style={{ fontSize: "0.75rem", opacity: 0.5 }}>
        &copy; {new Date().getFullYear()} Lila Multiplayer. All rights reserved.
      </p>
    </footer>
  );
}
