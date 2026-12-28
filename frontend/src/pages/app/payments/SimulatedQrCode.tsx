import { SIZE, darkModules } from "./qrDrawing";

/**
 * The drawing that stands for the QR Code of a simulated PIX. No phone reads
 * it, and the text below says so: whoever pays copies the code.
 */
export function SimulatedQrCode({ text }: { text: string }) {
  return (
    <figure className="grid justify-items-center gap-2">
      <svg
        aria-hidden="true"
        viewBox={`-2 -2 ${SIZE + 4} ${SIZE + 4}`}
        shapeRendering="crispEdges"
        className="size-40 rounded-control bg-white text-black"
      >
        <path d={darkModules(text)} fill="currentColor" />
      </svg>
      <figcaption className="text-center text-xs text-fg-muted">
        QR Code simulado: nenhum aplicativo de banco o lê.
      </figcaption>
    </figure>
  );
}
