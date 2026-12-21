import { TIPOS_MOVEL } from "./catalogo-moveis";

/** Prompt e responseSchema do spike (2026-12), com o tipo de móvel restrito ao catálogo. */
const PT = { type: "ARRAY", items: { type: "NUMBER" } };
const SEG = {
  type: "OBJECT",
  properties: { x1: { type: "NUMBER" }, y1: { type: "NUMBER" }, x2: { type: "NUMBER" }, y2: { type: "NUMBER" } },
  required: ["x1", "y1", "x2", "y2"],
};

export const SCHEMA_RESPOSTA = {
  type: "OBJECT",
  properties: {
    tipo_de_imagem: { type: "STRING", description: "unidade | pavimento_com_varias_unidades | varios_pavimentos | outro" },
    escala: {
      type: "OBJECT",
      properties: {
        metros_por_unidade: { type: "NUMBER", description: "quantos metros reais vale 1 unidade da grade 0-1000 no eixo x" },
        como_estimou: { type: "STRING" },
      },
      required: ["metros_por_unidade", "como_estimou"],
    },
    pavimentos: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          nome: { type: "STRING" },
          comodos: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                nome: { type: "STRING" },
                tipo: { type: "STRING" },
                poligono: { type: "ARRAY", items: PT, description: "vértices [x,y] na grade 0-1000" },
                area_m2_estimada: { type: "NUMBER" },
              },
              required: ["nome", "tipo", "poligono"],
            },
          },
          paredes: {
            type: "ARRAY",
            items: { ...SEG, properties: { ...SEG.properties, externa: { type: "BOOLEAN" } } },
          },
          aberturas: {
            type: "ARRAY",
            items: {
              ...SEG,
              properties: {
                ...SEG.properties,
                tipo: { type: "STRING", description: "porta | porta_correr | janela | porta_janela" },
              },
              required: ["x1", "y1", "x2", "y2", "tipo"],
            },
          },
          moveis: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                tipo: { type: "STRING", enum: Object.keys(TIPOS_MOVEL) },
                caixa: { type: "ARRAY", items: { type: "NUMBER" }, description: "[xmin,ymin,xmax,ymax] na grade 0-1000" },
                rotacao_graus: { type: "NUMBER" },
              },
              required: ["tipo", "caixa"],
            },
          },
        },
        required: ["nome", "comodos", "paredes", "aberturas", "moveis"],
      },
    },
    observacoes: { type: "STRING" },
  },
  required: ["tipo_de_imagem", "escala", "pavimentos", "observacoes"],
};

export const PROMPT_PLANTA = `Você recebe a imagem de uma planta humanizada de imóvel (marketing de lançamento imobiliário).
Extraia a geometria para montar uma maquete 3D. Coordenadas SEMPRE numa grade normalizada 0-1000:
x = 0 na borda esquerda da imagem e 1000 na direita; y = 0 no topo e 1000 na base (mesma grade nos dois eixos,
cada eixo normalizado pelo seu próprio tamanho).
- Ignore logotipos, textos de rodapé, mini-mapas de localização da unidade e selos.
- comodos: cada ambiente da unidade com nome em português (Sala de estar/jantar, Cozinha, Área de serviço, Suíte,
  Dormitório, Banheiro, Varanda, Lavabo, Circulação...), contorno pelo lado interno das paredes.
- paredes: segmentos pelo eixo da parede; externa=true para o perímetro da unidade.
- aberturas: portas (incluindo de correr) e janelas, como o segmento do vão sobre a parede.
- moveis: use SOMENTE os tipos permitidos (${Object.keys(TIPOS_MOVEL).join(", ")}); o que não couber em nenhum, use "outro".
- escala: estime metros por unidade da grade usando medidas típicas (porta 0,80 m, cama casal 1,38-1,58 m,
  cama solteiro 0,88 m, vaso ~0,65 m de profundidade) e qualquer metragem escrita na imagem.
- Se houver mais de um pavimento na imagem, um item em pavimentos para cada.
- Se a imagem for um pavimento inteiro com várias unidades, diga isso em tipo_de_imagem e extraia só o que for confiável.
Seja preciso nas coordenadas: elas serão sobrepostas à imagem original para conferência.`;
