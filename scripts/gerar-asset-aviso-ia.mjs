#!/usr/bin/env node
/* Gera public/aviso-ia.png (aviso "Imagem ilustrativa") e
 * lib/imoveis/aviso-ia-asset.ts (o mesmo PNG em base64).
 *
 * Mesma razão de scripts/gerar-asset-marca.mjs: `public/` não entra no bundle
 * da função serverless da Vercel, então o servidor lê o base64 embutido, nunca
 * o PNG do disco. O PNG fica commitado como fonte da verdade (e é o que
 * scripts/marcar-imagens.mjs lê, por rodar em filesystem de verdade).
 *
 * O texto vai com entidade numérica para acento (sharp/librsvg corrompe acento
 * cru se o buffer não for UTF-8 explícito). Este texto não tem acento, mas a
 * regra vale para qualquer troca futura: "Imagem ilustrativa" -> escreva
 * &#225; etc. Confira o PNG sobre fundo escuro antes de commitar.
 *
 *   node scripts/gerar-asset-aviso-ia.mjs
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const LARGURA = 600;
const ALTURA = 110;
const TEXTO = "Imagem ilustrativa";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}" viewBox="0 0 ${LARGURA} ${ALTURA}">
  <rect x="0" y="0" width="${LARGURA}" height="${ALTURA}" rx="26" ry="26" fill="#14110d" fill-opacity="0.72"/>
  <text x="${LARGURA / 2}" y="${ALTURA / 2}" text-anchor="middle" dominant-baseline="central"
        font-family="Archivo, 'Helvetica Neue', Arial, sans-serif" font-size="52" font-weight="500"
        letter-spacing="1" fill="#f5efe3">${TEXTO}</text>
</svg>`;

const png = await sharp(Buffer.from(svg, "utf8")).png().toBuffer();

const ORIGEM_PNG = path.join(process.cwd(), "public", "aviso-ia.png");
const DESTINO_TS = path.join(process.cwd(), "lib", "imoveis", "aviso-ia-asset.ts");

await writeFile(ORIGEM_PNG, png);

const base64 = png.toString("base64");
const conteudo = `// GERADO POR scripts/gerar-asset-aviso-ia.mjs — NÃO EDITE À MÃO.
// Fonte: public/aviso-ia.png (${png.length} bytes).
//
// Embutido como base64 porque \`public/\` não entra no bundle da função
// serverless da Vercel. Ver scripts/gerar-asset-aviso-ia.mjs.
export const AVISO_IA_BASE64 =
  "${base64}";
`;

await writeFile(DESTINO_TS, conteudo, "utf8");
console.log(`aviso-ia.png (${png.length} bytes) e aviso-ia-asset.ts gerados`);
