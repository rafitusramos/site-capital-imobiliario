import type { FaqItem } from "@/lib/seo/faq";

// FAQ das landings. É a ÚNICA fonte: a página renderiza os <details> a partir
// destes arrays e o FAQPage JSON-LD sai dos mesmos itens (lib/seo/faq.ts).
// Marcação tem de representar o conteúdo visível — editar aqui muda os dois.

export const FAQ_FINANCIAMENTO: FaqItem[] = [
  {
    "pergunta": "Preciso já ter escolhido o imóvel para começar?",
    "resposta": "Não — e o ideal é começar antes. A pré-aprovação de crédito vale por cerca de 90 dias e define seu teto real de compra. Negociar um imóvel com carta pré-aprovada na mão é negociar de outra posição."
  },
  {
    "pergunta": "Qual a entrada mínima?",
    "resposta": "Em geral 20% do valor do imóvel. Alguns bancos, em programas especiais como o Santander Select, chegam a financiar até 90% — os demais 10% de entrada podem, inclusive, ser compostos com FGTS, dentro das regras de uso do fundo."
  },
  {
    "pergunta": "Posso usar meu FGTS?",
    "resposta": "Sim, se você tem 3 anos de trabalho sob o regime do FGTS (somando períodos), não tem outro financiamento ativo no SFH nem outro imóvel residencial na cidade onde mora ou trabalha, nas vizinhas ou na mesma região metropolitana, e o imóvel é residencial urbano dentro do teto do SFH — hoje R$ 2,25 milhões. O fundo pode entrar na entrada e, depois, a cada 2 anos, para amortizar o saldo."
  },
  {
    "pergunta": "SAC ou Price: qual escolher?",
    "resposta": "No SAC a parcela começa maior e cai todo mês, com menos juros no total do contrato. Na Price a parcela é fixa, mais leve no início, mas o custo total é maior. A escolha certa depende do seu fluxo de renda — essa conta faz parte do diagnóstico."
  },
  {
    "pergunta": "Quais os custos além da entrada?",
    "resposta": "ITBI (imposto municipal de transmissão) e registro em cartório, que juntos somam por volta de 4% a 5% do valor do imóvel, além da tarifa de avaliação do banco. Esses valores precisam estar reservados fora da entrada — e entram no planejamento desde a primeira conversa."
  },
  {
    "pergunta": "Sou autônomo ou empresário. Consigo financiar?",
    "resposta": "Sim. A comprovação de renda muda de formato: extratos bancários, declaração de imposto de renda, pró-labore, faturamento da empresa ou DECORE. Cada banco pesa esses documentos de um jeito — mais um motivo para cotar em vários."
  },
  {
    "pergunta": "Posso somar renda com outra pessoa?",
    "resposta": "Sim. A composição de renda com cônjuge, companheiro ou familiar é aceita pela maioria dos bancos e aumenta o valor financiável. Os participantes entram juntos na análise de crédito e no contrato."
  },
  {
    "pergunta": "Quanto tempo demora até as chaves?",
    "resposta": "A pré-aprovação sai em horas ou poucos dias, dependendo do banco. Da proposta aceita até o registro e a liberação do recurso, o processo completo costuma levar de 30 a 60 dias — e o acompanhamento de cada etapa serve para mantê-lo nesse prazo."
  },
  {
    "pergunta": "E se as taxas caírem depois que eu assinar?",
    "resposta": "Existe a portabilidade de crédito: você transfere o saldo devedor para outro banco com taxa menor, sem refazer a compra. Quem financia hoje garante o preço do imóvel de hoje — e mantém a porta aberta para reduzir a taxa amanhã. Esse monitoramento faz parte do acompanhamento pós-contrato."
  }
];

export const FAQ_HOME_EQUITY: FaqItem[] = [
  {
    "pergunta": "Perco a propriedade do imóvel?",
    "resposta": "Não. Você permanece dono e com posse plena. O imóvel fica alienado fiduciariamente à instituição durante o contrato — a mesma estrutura de um financiamento imobiliário comum. Quitou, a garantia é baixada."
  },
  {
    "pergunta": "Quanto do valor do imóvel consigo liberar?",
    "resposta": "Em geral até 60% do valor de avaliação, variando por instituição e perfil. Minha recomendação parte sempre do menor crédito que resolve o seu objetivo — não do máximo que o banco libera."
  },
  {
    "pergunta": "Minha empresa fatura mais de R$ 4,8 milhões. Tenho alternativa ao Pronampe?",
    "resposta": "O Pronampe é restrito a empresas até esse faturamento. Acima dele, as opções usuais são capital de giro a taxas altas ou crédito estruturado com garantias — e é exatamente onde o home equity costuma ser a estrutura mais eficiente: custo menor, prazo maior e valores compatíveis com operações relevantes."
  },
  {
    "pergunta": "Qual o risco real da operação?",
    "resposta": "O risco é a garantia: em caso de inadimplência prolongada, a instituição pode executar o imóvel. Por isso a etapa de diagnóstico avalia sua capacidade de pagamento em cenário de estresse antes de qualquer proposta. Se a conta não fecha com folga, eu digo."
  },
  {
    "pergunta": "Qual a diferença entre home equity e financiamento imobiliário?",
    "resposta": "No financiamento imobiliário, você pega dinheiro emprestado para comprar um imóvel. No home equity, você usa um imóvel que já é seu como garantia para pegar dinheiro emprestado para qualquer finalidade — quitar dívidas, investir, reformar, entre outras."
  },
  {
    "pergunta": "Quais são as taxas de juros?",
    "resposta": "As taxas começam a partir de 1,09% a.m. + IPCA. A taxa exata depende do banco, do seu perfil de crédito, do valor do imóvel e da relação entre o valor do crédito e o valor do imóvel (LTV)."
  },
  {
    "pergunta": "Quanto tempo demora para liberar o crédito?",
    "resposta": "O prazo médio é de 20 a 40 dias úteis, desde a simulação até a liberação do crédito na conta. O acompanhamento de cada etapa ajuda a manter o processo dentro desse prazo."
  },
  {
    "pergunta": "Que tipos de imóvel são aceitos?",
    "resposta": "Casas, apartamentos, salas comerciais e terrenos urbanos. O imóvel precisa ter matrícula regular e estar em área urbana. Imóveis rurais geralmente não são aceitos."
  },
  {
    "pergunta": "Como a Capital Imobiliário consegue taxas melhores?",
    "resposta": "Porque comparamos simultaneamente as condições de mais de 30 bancos para o seu perfil. Essa concorrência entre instituições resulta em ofertas melhores do que você conseguiria indo sozinho a um único banco."
  }
];

// RASCUNHO do dono: o texto de /consorcio/ será revisado por ele. Nunca citar administradora,
// percentual, taxa, prazo médio de contemplação nem prometer contemplação ou aprovação.
export const FAQ_CONSORCIO: FaqItem[] = [
  {
    "pergunta": "O que é consórcio?",
    "resposta": "É um grupo de pessoas que se reúnem, sob a gestão de uma administradora, para formar uma poupança coletiva. Todo mês, as parcelas de todos compõem um fundo, e cada mês um ou mais participantes são contemplados com uma carta de crédito para comprar um imóvel, um automóvel ou um veículo pesado, conforme o grupo escolhido. Não é financiamento: não há empréstimo de um banco, e sim a divisão de um fundo entre os participantes do grupo."
  },
  {
    "pergunta": "Consórcio tem juros?",
    "resposta": "Não. O consórcio não cobra juros. Em vez disso, há uma taxa de administração, que remunera a administradora, e um fundo de reserva, que cobre inadimplências e despesas do grupo. Os percentuais e a forma de cobrança são definidos no contrato de cada administradora e de cada grupo, por isso devem ser lidos antes de assinar."
  },
  {
    "pergunta": "Como funciona a contemplação?",
    "resposta": "A contemplação acontece por sorteio ou por lance. No sorteio, o participante em dia com as parcelas concorre ao número sorteado. No lance, ele oferece um valor adicional para antecipar a contemplação, e vence a oferta definida pelas regras do grupo. Não é possível garantir quando, nem se, um participante será contemplado: depende do grupo e da assembleia."
  },
  {
    "pergunta": "Quais são os tipos de lance?",
    "resposta": "No lance fixo, o percentual é definido previamente no regulamento do grupo: quem oferta paga exatamente aquele percentual, e, se houver mais ofertantes do que cotas a contemplar, o desempate segue o regulamento, geralmente por sorteio. No lance livre, o consorciado oferta o percentual que quiser, e vencem as maiores ofertas na assembleia, até o número de contemplações disponíveis. O lance fidelidade é oferecido por algumas administradoras a quem está em dia com as parcelas e, em geral, tem um tempo mínimo no grupo; o percentual e as regras são próprios e constam do regulamento. Regras, percentuais, a possibilidade de lance embutido (uso de parte da própria carta) e a forma de pagar o lance variam por administradora e grupo: confira no regulamento antes de contratar. Nenhum tipo de lance garante a contemplação."
  },
  {
    "pergunta": "O que é a carta de crédito e como posso usá-la?",
    "resposta": "É o valor liberado ao participante contemplado para comprar um imóvel (ou construir e reformar), um automóvel ou um veículo pesado, como caminhão, ônibus, máquina ou implemento, conforme as regras da administradora e do contrato. O bem adquirido é, em geral, dado como garantia da operação, e a administradora faz a análise de crédito e da documentação antes de liberar o recurso."
  },
  {
    "pergunta": "Posso usar FGTS no consórcio?",
    "resposta": "O FGTS vale apenas para imóvel, nunca para automóvel nem para veículo pesado. No consórcio de imóvel, em alguns casos é possível usá-lo, conforme as regras do fundo e da administradora, e normalmente para o pagamento do lance ou das parcelas de um imóvel residencial que atenda às condições do FGTS. Cada situação precisa ser conferida com a administradora antes de contar com esse recurso."
  },
  {
    "pergunta": "Qual a diferença entre consórcio e financiamento?",
    "resposta": "No financiamento, o banco libera o crédito após a aprovação e cobra juros pelo prazo. No consórcio, não há juros, mas o crédito só chega com a contemplação, que não tem data garantida. Aqui a comparação vale para imóvel, que é onde os dois se encontram. Por isso, o financiamento costuma atender quem precisa do imóvel agora, e o consórcio, quem pode planejar a compra com mais folga. Quem tem pressa nem sempre deve escolher o consórcio."
  },
  {
    "pergunta": "Posso sair do consórcio ou vender minha cota?",
    "resposta": "É possível desistir ou transferir a cota, mas as regras variam. Quem desiste costuma receber de volta o que pagou ao fundo apenas quando o grupo é encerrado ou o participante é sorteado para devolução, com descontos definidos em contrato. Leia as cláusulas de desistência e de cessão de cota antes de contratar."
  },
  {
    "pergunta": "O consórcio faz sentido para mim?",
    "resposta": "Depende do seu objetivo, do prazo que você tem e da sua capacidade de pagar a parcela por todo o período. Em uma conversa, analisamos o seu caso e, se for o caso, comparamos o consórcio com outras alternativas. Não há compromisso nem custo para essa conversa."
  }
];
