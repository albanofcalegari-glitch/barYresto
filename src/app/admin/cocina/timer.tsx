"use client";

import { useEffect, useState } from "react";

export function CocinaTimer({ createdAt }: { createdAt: string }) {
  const [elapsed, setElapsed] = useState("");
  const [color, setColor] = useState("text-green-400");

  useEffect(() => {
    function update() {
      const diff = Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000);
      const mins = Math.floor(diff / 60);
      const secs = diff % 60;
      setElapsed(`${mins}:${secs.toString().padStart(2, "0")}`);
      if (mins >= 20) setColor("text-red-400 font-bold");
      else if (mins >= 10) setColor("text-amber-400");
      else setColor("text-green-400");
    }
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [createdAt]);

  return <span className={`text-xs font-mono ${color}`}>{elapsed}</span>;
}
