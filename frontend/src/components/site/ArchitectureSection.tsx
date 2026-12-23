import { GridBackground } from "../ui/GridBackground";
import { ArchitectureDiagram } from "./ArchitectureDiagram";
import { ScrollReveal } from "./ScrollReveal";
import { SectionMarker } from "./SectionMarker";
import { SectionTitle } from "./SectionTitle";

export function ArchitectureSection() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="como-funciona-titulo"
      className="relative isolate overflow-hidden py-24 md:py-32"
    >
      <GridBackground position="absolute" />

      <div className="page-container">
        <SectionMarker sectionId="como-funciona" />

        <ScrollReveal className="mb-14 max-w-2xl">
          <SectionTitle
            id="como-funciona-titulo"
            overline="Como funciona"
            lines={["Cada área no seu ritmo,", "todas em sintonia."]}
          />

          <p className="mt-4 text-lg text-fg-muted">
            Pedidos, estoque, pagamentos, avisos aos clientes e cadastros fazem
            parte da mesma operação. Ao criar um pedido, os itens são reservados
            no estoque. Depois da aprovação do pagamento, o pedido segue para
            separação. Assim, cada área sabe quando deve agir.
          </p>
        </ScrollReveal>

        <ScrollReveal delayMs={120}>
          <ArchitectureDiagram />
        </ScrollReveal>
      </div>
    </section>
  );
}
