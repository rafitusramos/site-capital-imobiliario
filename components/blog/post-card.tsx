import Image from "next/image";
import Link from "next/link";
import { corCategoria } from "@/lib/blog/blog";
import {
  SIZES_CARD_BLOG,
  SIZES_DESTAQUE_BLOG,
  ehCapaDeBlogOtimizavel,
} from "@/lib/imoveis/imagem-otimizada";

type PostCardProps = {
  slug: string;
  imagem: string | null;
  titulo: string;
  resumo?: string | null;
  data: string;
  rotulo: string | null;
  categoriaNome: string | null;
  categoriaSlug: string | null;
  mostrarResumo?: boolean;
};

/**
 * Capa do card pelo otimizador do next/image (só o bucket `blog-images`; outra
 * URL vai `unoptimized`). `alt=""` de propósito: o <h2>/<h3> ao lado, dentro do
 * mesmo link, já diz o mesmo. `fill` dentro de `.post-card-img` (position:relative
 * e aspect-ratio próprios), então o layout não muda.
 */
function CapaCard({ src, sizes }: { src: string; sizes: string }) {
  return <Image src={src} alt="" fill sizes={sizes} unoptimized={!ehCapaDeBlogOtimizavel(src)} />;
}

function metaTexto(categoriaNome: string | null, data: string) {
  return categoriaNome ? `${categoriaNome} · ${data}` : data;
}

function badgeRotulo(rotulo: string | null, categoriaSlug: string | null) {
  if (!rotulo) return null;
  return (
    <span
      className="post-cat"
      style={{ "--c": corCategoria(categoriaSlug) } as React.CSSProperties}
    >
      {rotulo}
    </span>
  );
}

export function PostCard({
  slug,
  imagem,
  titulo,
  resumo,
  data,
  rotulo,
  categoriaNome,
  categoriaSlug,
  mostrarResumo = true,
}: PostCardProps) {
  return (
    <Link
      className="post-card reveal"
      data-cat={categoriaNome ?? undefined}
      href={`/blog/${slug}/`}
    >
      <div className="post-card-img">
        {imagem ? <CapaCard src={imagem} sizes={SIZES_CARD_BLOG} /> : null}
        {badgeRotulo(rotulo, categoriaSlug)}
        <span className="post-seta" aria-hidden="true">
          →
        </span>
      </div>
      <div className="post-card-corpo">
        <span className="post-data">{metaTexto(categoriaNome, data)}</span>
        <h3>{titulo}</h3>
        {mostrarResumo && resumo ? <p>{resumo}</p> : null}
        <span className="post-leiamais">Saiba mais →</span>
      </div>
    </Link>
  );
}

export function PostCardDestaque({
  slug,
  imagem,
  titulo,
  resumo,
  data,
  rotulo,
  categoriaNome,
  categoriaSlug,
}: PostCardProps) {
  return (
    <Link className="post-destaque reveal" href={`/blog/${slug}/`}>
      <div className="post-card-img">
        {imagem ? <CapaCard src={imagem} sizes={SIZES_DESTAQUE_BLOG} /> : null}
        {badgeRotulo(rotulo, categoriaSlug)}
      </div>
      <div className="post-card-corpo">
        <span className="selo-novo">Última publicação</span>
        <h2>{titulo}</h2>
        {resumo ? <p>{resumo}</p> : null}
        <span className="post-data">{metaTexto(categoriaNome, data)}</span>
        <span className="post-leiamais">Saiba mais →</span>
      </div>
    </Link>
  );
}
