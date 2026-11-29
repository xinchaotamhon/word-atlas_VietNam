import { Volume2 } from "lucide-react";
import { useState } from "react";
import { play } from "../lib/audio";

export function Speak({
  url,
  text,
  accent,
  label,
  size = "md",
  className = "",
}: {
  url: string | null;
  text: string;
  accent: "uk" | "us";
  label?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
}) {
  const [on, setOn] = useState(false);
  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setOn(true);
    try {
      await play(url, text, accent);
    } finally {
      setOn(false);
    }
  };
  return (
    <button
      type="button"
      className={`speak speak-${size} ${on ? "is-on" : ""} ${label ? "has-label" : ""} ${className}`}
      onClick={run}
      aria-label={typeof label === "string" ? `Phát âm ${label}` : `Phát âm ${text}`}
      title="Phát âm"
    >
      <span className="speak-icon">
        <Volume2 size={size === "sm" ? 15 : 18} strokeWidth={1.8} />
        <span className="speak-waves" />
      </span>
      {label && <span className="speak-label">{label}</span>}
    </button>
  );
}
