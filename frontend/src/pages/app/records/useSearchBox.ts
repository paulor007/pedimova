import { useEffect, useEffectEvent, useState } from "react";

/** Typing pauses this long before the search goes to the address. */
export const SEARCH_PAUSE_MS = 300;

/**
 * The text of the search box of a list. The box keeps what is typed, and
 * the address gets it after a pause in the typing: the list asks the API
 * once for the whole word, and no letter is lost while the address
 * changes. When the address changes for another reason, such as Back, the
 * box shows its search again.
 */
export function useSearchBox(
  fromAddress: string,
  write: (text: string) => void,
) {
  const [text, setText] = useState(fromAddress);
  // The last search seen in the address, and the last one written to it.
  const [seen, setSeen] = useState(fromAddress);
  const [written, setWritten] = useState(fromAddress);

  if (fromAddress !== seen) {
    setSeen(fromAddress);
    // A search this box wrote does not take the place of what was typed
    // after it; one that came from elsewhere does.
    if (fromAddress !== written) {
      setText(fromAddress);
      setWritten(fromAddress);
    }
  }

  const writeNow = useEffectEvent((value: string) => {
    if (value !== fromAddress) {
      setWritten(value);
      write(value);
    }
  });

  useEffect(() => {
    const timer = setTimeout(() => writeNow(text), SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  /** Shows a new search at once, as when the filters are cleared. */
  function replace(value: string) {
    setText(value);
    setWritten(value);
  }

  return { text, setText, replace };
}
