/** What can be tried in the lab, one thing at a time (T16). */
export type LabScenario = Readonly<{
  title: string;
  steps: readonly string[];
  /** What the platform does, and where it shows */
  expected: string;
}>;

export const LAB_SCENARIOS: readonly LabScenario[] = [
  {
    title: "Estoque insuficiente",
    steps: [
      "Crie um pedido de teste com mais unidades de um produto do que as disponíveis. A tela avisa, e deixa confirmar.",
      "Acompanhe a linha do tempo do pedido.",
    ],
    expected:
      "O estoque não separa nenhum item, e o pedido é cancelado por estoque insuficiente, sem cobrança.",
  },
  {
    title: "Cartão recusado",
    steps: [
      "Ligue “Recusar todos os cartões”.",
      "Crie um pedido de teste e pague com o cartão que os testes aprovam.",
    ],
    expected:
      "O provedor recusa o cartão, o pedido é cancelado e as unidades voltam a ficar disponíveis no estoque.",
  },
  {
    title: "PIX expirado",
    steps: [
      "Crie um pedido de teste com PIX.",
      "Não pague. Aqui o prazo é de 2 minutos; fora do laboratório, de 15.",
    ],
    expected:
      "No fim do prazo o pagamento expira, o pedido é cancelado e o estoque é devolvido.",
  },
  {
    title: "Provedor fora do ar",
    steps: [
      "Ligue “Provedor fora do ar” e crie um ou dois pedidos de teste com PIX.",
      "Espere cerca de 30 segundos: depois de cinco falhas, o circuito da sessão abre.",
      "Desligue a falha.",
    ],
    expected:
      "Os pedidos esperam sem se perder. O circuito testa o provedor, fecha, e as cobranças saem sozinhas. O circuito dos outros pedidos continua fechado.",
  },
  {
    title: "Confirmação duplicada",
    steps: [
      "Crie um pedido de teste com PIX e pague no simulador.",
      "Quando ele estiver aprovado, reenvie a confirmação.",
    ],
    expected:
      "O pagamento mostra as duas confirmações, a segunda como ignorada, e o pedido não muda.",
  },
  {
    title: "E-mail falhando",
    steps: [
      "Ligue “Falha no envio de e-mail”, crie um pedido de teste com PIX e pague no simulador.",
      "Em cerca de um minuto a mensagem chega à DLQ, na tela Eventos.",
      "Desligue a falha e reprocesse a mensagem.",
    ],
    expected:
      "O pedido segue mesmo sem o e-mail. Depois de reprocessada, a mensagem é tratada e o e-mail sai.",
  },
];
