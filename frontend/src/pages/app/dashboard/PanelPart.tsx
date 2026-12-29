import type { ReactNode } from "react";

import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { formatTime } from "../../../lib/dates";
import { errorMessage } from "../records/errorMessage";
import type { Fresh } from "./useFreshLoad";

type PanelPartProps<T> = Readonly<{
  part: Fresh<T>;
  /** The shape of the content, while the first answer does not come */
  placeholder: ReactNode;
  children: (value: T) => ReactNode;
}>;

/**
 * A part of the panel in the state it is: on its way, here, here but old, or
 * failed. The rest of the panel does not depend on it.
 */
export function PanelPart<T>({
  part,
  placeholder,
  children,
}: PanelPartProps<T>) {
  const failed = part.error !== undefined;

  if (part.value === undefined) {
    return failed ? (
      <Alert
        tone="danger"
        role="alert"
        action={
          <Button
            variant="secondary"
            loading={part.retrying}
            onClick={part.retry}
          >
            Tentar de novo
          </Button>
        }
      >
        {errorMessage(part.error)}
      </Alert>
    ) : (
      placeholder
    );
  }

  return (
    <>
      {children(part.value)}
      {failed && part.at !== undefined && (
        <p className="mt-3 text-sm text-warning">
          Sem atualização agora; os dados são de {formatTime(part.at)}.
        </p>
      )}
    </>
  );
}
