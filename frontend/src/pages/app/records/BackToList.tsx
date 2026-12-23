import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { TextLink } from "../../../components/ui/TextLink";
import { useListReturn } from "./listReturn";

type BackToListProps = {
  /** Address of the list, without filters */
  path: string;
  /** As in "Voltar para produtos" */
  children: ReactNode;
};

/** From a record to its list, with the filters the person had there. */
export function BackToList({ path, children }: BackToListProps) {
  const { to } = useListReturn(path);

  return (
    <TextLink to={to} className="inline-flex items-center gap-1 text-sm">
      <ArrowLeft aria-hidden="true" className="size-4" />
      {children}
    </TextLink>
  );
}
