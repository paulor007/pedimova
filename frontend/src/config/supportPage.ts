/**
 * The address of a page of support, such as Grafana: what the build says, or
 * the one of compose.yaml when it says nothing. "off" means that there is none
 * for who uses the screens, as in production, where those pages answer only on
 * the server (ADR 0037): the links to them are not shown.
 */
export function supportPage(
  setting: string | undefined,
  development: string,
): string | null {
  const address = setting?.trim() || development;
  return address === "off" ? null : address;
}
