import { Copy, Link } from "lucide-react";

import type { MenuAction } from "../../../components/ui/ActionMenu";
import { useCopy } from "./useCopy";

type CopiedRecord = {
  /** "produto" or "cliente", for the texts */
  noun: string;
  /** What identifies the record for people: its SKU, CPF or CNPJ */
  code: { label: string; value: string };
  /** Address of the record inside the platform */
  path: string;
};

/**
 * The actions of any record: to copy its code, as it is written on the
 * screen, and its link. The link has only the id: whoever opens it signs in
 * and sees what their own profile allows.
 */
export function useCopyActions(): (record: CopiedRecord) => MenuAction[] {
  const copy = useCopy();

  return ({ noun, code, path }) => [
    {
      label: `Copiar ${code.label}`,
      icon: Copy,
      onSelect: () =>
        void copy(
          code.value,
          `${code.label} copiado.`,
          `Não foi possível copiar o ${code.label}. Selecione-o na tela e copie.`,
        ),
    },
    {
      label: `Copiar link do ${noun}`,
      icon: Link,
      onSelect: () =>
        void copy(
          new URL(path, window.location.origin).href,
          "Link copiado.",
          "Não foi possível copiar o link. Copie o endereço da página.",
        ),
    },
  ];
}
