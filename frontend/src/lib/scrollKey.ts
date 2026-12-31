import type { Location } from "react-router";

/**
 * What the position of the scroll is kept under. Every address that opens by
 * itself, and not by a link of the platform, has the key "default": with it
 * alone, one screen would open where another one was left.
 */
export function scrollKeyOf({ key, pathname, search }: Location): string {
  return key === "default" ? pathname + search : key;
}
