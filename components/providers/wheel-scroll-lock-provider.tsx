"use client";

import { useEffect, type ReactNode } from "react";

/**
 * Prevents accidental mouse-wheel value changes when a <input type="number"> is focused.
 */
export function WheelScrollLockProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const handleWheel = (event: WheelEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement &&
        target.type === "number" &&
        document.activeElement === target
      ) {
        target.blur();
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: true });
    return () => window.removeEventListener("wheel", handleWheel);
  }, []);

  return <>{children}</>;
}
