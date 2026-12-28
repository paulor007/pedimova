import { useEffect, useState } from "react";

import { formatTimeLeft } from "./pixDeadline";

/** The time left until a moment, second by second. */
export function TimeLeft({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    // A timer is not read aloud at each second; whoever wants it goes there.
    <span role="timer" className="font-semibold tabular-nums">
      {formatTimeLeft(until, now)}
    </span>
  );
}
