import { useToast } from "../../../components/ui/toast/useToast";

/** Copies a text, and says that it did, or that the person has to do it. */
export function useCopy() {
  const toast = useToast();

  return async (text: string, done: string, failed: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      // The person denied it, or the page has no HTTPS: there the browser
      // has no clipboard to offer.
      toast.error(failed);
    }
  };
}
