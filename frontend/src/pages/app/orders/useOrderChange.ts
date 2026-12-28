import { useRef, useState } from "react";

import type { OrderDetail } from "../../../services/orderService";
import { ServiceError } from "../../../services/serviceCall";
import { errorMessage } from "../records/errorMessage";

/**
 * A change of an order that a person asks for, one at a time: a second click
 * waits for the first. Someone, or the platform, may have changed the order
 * first (RN23), and the screen is told of it.
 */
export function useOrderChange(onOutdated: () => void) {
  const [changing, setChanging] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const changingRef = useRef(false);

  /** Answers the order as the change left it, or null when it did not happen. */
  async function change(
    ask: () => Promise<OrderDetail>,
    otherwise: string,
  ): Promise<OrderDetail | null> {
    if (changingRef.current) {
      return null;
    }
    changingRef.current = true;
    setChanging(true);
    setFailure(null);
    try {
      return await ask();
    } catch (error) {
      setFailure(errorMessage(error, otherwise));
      if (error instanceof ServiceError && error.kind === "OUTDATED") {
        onOutdated();
      }
      return null;
    } finally {
      changingRef.current = false;
      setChanging(false);
    }
  }

  return {
    changing,
    /** Why the last change did not happen */
    failure,
    change,
    forget: () => setFailure(null),
  };
}
