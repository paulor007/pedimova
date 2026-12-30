import { useState } from "react";
import { useLocation } from "react-router";

/**
 * Says the name of the page that opened. The browser reads the first one by
 * itself; the next ones take its place without a new page, and who does not
 * see the screen would not know.
 */
export function PageAnnouncer({ title }: { title: string }) {
  const { pathname } = useLocation();
  const [last, setLast] = useState(pathname);
  const [announced, setAnnounced] = useState("");

  if (pathname !== last) {
    setLast(pathname);
    setAnnounced(title);
  }

  return (
    <p aria-live="polite" className="sr-only">
      {announced}
    </p>
  );
}
