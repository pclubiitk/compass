"use client";
import { useGContext } from "@/components/ContextProvider";
import { Heart } from "lucide-react";
import { useMemo } from "react";

// Variety in size, color, and animation
const SIZES = ["w-5 h-5", "w-6 h-6", "w-7 h-7", "w-8 h-8"];
const COLORS = ["text-pink-400", "text-pink-500", "text-rose-400", "text-rose-500", "text-fuchsia-400", "text-fuchsia-500"];
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

function PuppyLoveHearts() {
  const hearts = useMemo(() => Array.from({ length: 22 }, () => ({
    size: pick(SIZES),
    color: pick(COLORS),
    left: `${Math.random() * 100}%`,
    animationDelay: `${Math.random() * 5}s`,
    animationDuration: `${5 + Math.random() * 5}s`,
    opacity: 0.7 + Math.random() * 0.3,
    rotate: Math.random() > 0.5 ? "rotate-[10deg]" : "-rotate-[12deg]",
    blur: Math.random() > 0.7 ? "blur-[1.5px]" : "",
  })), []);
  const floating = useMemo(() => Array.from({ length: 4 }, () => ({
    left: `${10 + Math.random() * 80}%`,
    top: `${Math.random() * 80}%`,
    animationDelay: `${Math.random() * 6}s`,
    animationDuration: `${6 + Math.random() * 6}s`,
    opacity: 0.5 + Math.random() * 0.5,
  })), []);

  return (
    <div className="hearts-container pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      {hearts.map(({ size, color, rotate, blur, ...style }, i) => (
        <div key={i} className={`heart-particle ${size} ${rotate} ${blur}`} style={style}>
          <Heart className={`${size} ${color} drop-shadow-[0_0_6px_rgba(255,0,128,0.25)] animate-pulse`} />
        </div>
      ))}
      {floating.map((style, i) => (
        <div key={"float-" + i} className="heart-float-particle w-10 h-10 absolute" style={style}>
          <Heart className="w-10 h-10 text-pink-300/70 animate-none" />
        </div>
      ))}
    </div>
  );
}

export default function StudentsShell({ children }: { children: React.ReactNode }) {
  const { isPuppyLove } = useGContext();
  return (
    <div className={`students-app min-h-screen transition-colors duration-500 relative bg-linear-to-r from-blue-100 to-teal-100 dark:from-slate-800 dark:to-slate-900 ${isPuppyLove ? "puppy-love-mode" : ""}`}>
      {isPuppyLove && <PuppyLoveHearts />}
      <div className="relative z-10 w-full h-full">{children}</div>
    </div>
  );
}
