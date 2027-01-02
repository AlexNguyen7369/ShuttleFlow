"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";

/**
 * Fades and lifts its children in the first time they enter the viewport: on page load for what is
 * already on screen, on scroll for the rest. `delay` (ms) staggers neighbours.
 * With "reduce motion" on, content is simply shown.
 */
export default function Reveal({ as: Tag = "div", delay = 0, className, children, ...props }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setShown(true); observer.disconnect(); }
    }, { threshold: 0.15 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref} style={delay ? { animationDelay: `${delay}ms` } : undefined}
      className={cn(
        shown ? "animate-in fade-in zoom-in-95 slide-in-from-bottom-8 fill-mode-both duration-700" : "opacity-0",
        "motion-reduce:animate-none motion-reduce:opacity-100", className)}
      {...props}>
      {children}
    </Tag>
  );
}
