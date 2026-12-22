import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { Acabamento } from "@/lib/maquete/acabamentos";
import { PALETA } from "./paleta";

/** Lado do canvas; teto de 512 px por lado (restrição global). */
const LADO = 512;

const cache = new Map<Acabamento, CanvasTexture>();

/** Gerador determinístico (a textura não pode mudar entre renders). */
function aleatorio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

function madeira(ctx: Ctx) {
  const rnd = aleatorio(11);
  const reguas = 4;
  const h = LADO / reguas;
  ctx.fillStyle = PALETA.pisoMadeira;
  ctx.fillRect(0, 0, LADO, LADO);
  for (let r = 0; r < reguas; r++) {
    const y = r * h;
    // juntas desencontradas: cada régua é cortada num ponto diferente
    const corte = ((r * 0.37 + 0.15) % 1) * LADO;
    for (const [x0, x1] of [
      [0, corte],
      [corte, LADO],
    ]) {
      ctx.fillStyle = `hsl(31 ${38 + rnd() * 8}% ${50 + rnd() * 8}%)`;
      ctx.fillRect(x0, y, x1 - x0, h);
      // veio
      ctx.strokeStyle = "rgba(90,58,30,0.18)";
      ctx.lineWidth = 1;
      for (let v = 0; v < 6; v++) {
        const vy = y + 6 + rnd() * (h - 12);
        ctx.beginPath();
        ctx.moveTo(x0, vy);
        ctx.bezierCurveTo(
          x0 + (x1 - x0) * 0.3,
          vy + (rnd() - 0.5) * 5,
          x0 + (x1 - x0) * 0.7,
          vy + (rnd() - 0.5) * 5,
          x1,
          vy,
        );
        ctx.stroke();
      }
    }
    ctx.fillStyle = PALETA.pisoMadeiraJunta;
    ctx.fillRect(0, y, LADO, 2);
    ctx.fillRect(corte - 1, y, 2, h);
  }
  ctx.fillRect(0, 0, 2, LADO);
}

function ceramica(ctx: Ctx) {
  const rnd = aleatorio(23);
  const n = 2;
  const t = LADO / n;
  ctx.fillStyle = PALETA.pisoRejunte;
  ctx.fillRect(0, 0, LADO, LADO);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      ctx.fillStyle = `hsl(42 14% ${85 + rnd() * 4}%)`;
      ctx.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
    }
  }
}

function deck(ctx: Ctx) {
  const rnd = aleatorio(37);
  const tabuas = 4;
  const h = LADO / tabuas;
  ctx.fillStyle = PALETA.pisoDeck;
  ctx.fillRect(0, 0, LADO, LADO);
  for (let r = 0; r < tabuas; r++) {
    ctx.fillStyle = `hsl(27 ${30 + rnd() * 6}% ${45 + rnd() * 6}%)`;
    ctx.fillRect(0, r * h + 3, LADO, h - 6);
    ctx.strokeStyle = "rgba(60,40,22,0.2)";
    for (let v = 0; v < 4; v++) {
      const vy = r * h + 10 + rnd() * (h - 20);
      ctx.beginPath();
      ctx.moveTo(0, vy);
      ctx.lineTo(LADO, vy + (rnd() - 0.5) * 3);
      ctx.stroke();
    }
    ctx.fillStyle = PALETA.pisoDeckJunta;
    ctx.fillRect(0, r * h, LADO, 3);
  }
}

function cimento(ctx: Ctx) {
  const rnd = aleatorio(53);
  ctx.fillStyle = PALETA.pisoCimento;
  ctx.fillRect(0, 0, LADO, LADO);
  // ruído suave: manchas translúcidas, sem granulação dura
  for (let i = 0; i < 900; i++) {
    const claro = rnd() > 0.5;
    ctx.fillStyle = claro ? "rgba(255,255,255,0.05)" : "rgba(60,56,48,0.05)";
    const r = 6 + rnd() * 26;
    ctx.beginPath();
    ctx.arc(rnd() * LADO, rnd() * LADO, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function grama(ctx: Ctx) {
  const rnd = aleatorio(71);
  ctx.fillStyle = PALETA.pisoGrama;
  ctx.fillRect(0, 0, LADO, LADO);
  // manchas largas e translúcidas de tons próximos (sem granulação dura)
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `hsla(${88 + rnd() * 18} ${30 + rnd() * 12}% ${32 + rnd() * 14}% / 0.16)`;
    const r = 8 + rnd() * 30;
    // desenha também deslocado em ±LADO para a textura emendar sem costura
    const x = rnd() * LADO;
    const y = rnd() * LADO;
    for (const dx of [-LADO, 0, LADO]) {
      for (const dy of [-LADO, 0, LADO]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // tufos: pequenos traços finos, levemente inclinados
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 1400; i++) {
    const claro = rnd() > 0.5;
    ctx.strokeStyle = claro ? "rgba(150,182,96,0.35)" : "rgba(54,84,38,0.30)";
    const x = rnd() * LADO;
    const y = rnd() * LADO;
    const h = 4 + rnd() * 6;
    const inclina = (rnd() - 0.5) * 4;
    for (const dx of [-LADO, 0, LADO]) {
      for (const dy of [-LADO, 0, LADO]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y + dy);
        ctx.lineTo(x + dx + inclina, y + dy - h);
        ctx.stroke();
      }
    }
  }
}

const DESENHO: Record<Acabamento, (ctx: Ctx) => void> = { madeira, ceramica, deck, cimento, grama };

/** Textura do acabamento, desenhada em canvas e memoizada (uma por acabamento). */
export function texturaDoPiso(acabamento: Acabamento): CanvasTexture {
  const guardada = cache.get(acabamento);
  if (guardada) return guardada;
  const canvas = document.createElement("canvas");
  canvas.width = LADO;
  canvas.height = LADO;
  const ctx = canvas.getContext("2d");
  if (ctx) DESENHO[acabamento](ctx);
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(acabamento, tex);
  return tex;
}
