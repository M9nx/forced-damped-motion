import { useEffect, useState, type RefObject } from "react";

export function usePlotFrame(hostRef: RefObject<HTMLElement | null>): {
  width: number;
  height: number;
} {
  const [size, setSize] = useState({ width: 480, height: 160 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const apply = () => {
      const width = Math.floor(host.clientWidth);
      const height = Math.floor(host.clientHeight);
      if (width >= 120 && height >= 72) {
        setSize({ width, height });
      }
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(host);
    return () => observer.disconnect();
  }, [hostRef]);

  return size;
}
