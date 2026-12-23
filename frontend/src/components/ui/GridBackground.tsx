import { cn } from "../../lib/cn";

type GridBackgroundProps = {
  /** "absolute" fills the section around it; "fixed" stays still on the screen */
  position: "absolute" | "fixed";
};

/**
 * The background of the platform: a discreet grid that fades into the canvas
 * at the top and at the bottom. The login page of Keycloak repeats it in its
 * own theme (pedimova.css), with the same size, opacity and fade.
 *
 * The element around it needs `isolate`, so that the grid goes behind its
 * content and not behind the whole page.
 */
export function GridBackground({ position }: GridBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none inset-0 -z-10",
        position === "fixed" ? "fixed" : "absolute",
      )}
    >
      <div className="absolute inset-0 bg-section-grid opacity-60" />

      <div className="absolute inset-0 bg-linear-to-b from-canvas via-transparent to-canvas" />
    </div>
  );
}
