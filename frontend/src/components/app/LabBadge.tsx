import { FlaskConical } from "lucide-react";

/** The mark of what was made in a session of the lab, for everybody (RN27). */
export function LabBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-domain-platform/40 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-domain-platform">
      <FlaskConical aria-hidden="true" className="size-3" />
      Laboratório
    </span>
  );
}
