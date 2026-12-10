import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  getPostBySlug,
  getPublishedPosts,
  getRelatedPosts,
} from "@/lib/queries/posts";
import {
  canonicalDoArtigo,
  ctaDoArtigo,
  dividirConteudo,
  formatarData,
} from "@/lib/blog/blog";
import { PostCard } from "@/components/blog/post-card";
import { componentesMarkdownArtigo } from "@/components/blog/markdown";
import { montarJsonLdArtigo } from "@/lib/blog/json-ld";
import { imagemOg, SITE_NOME } from "@/lib/og";
import { CaixaAutor } from "@/components/blog/CaixaAutor";
import { AUTOR } from "@/lib/autor";
import { SIZES_CAPA_ARTIGO, ehCapaDeBlogOtimizavel } from "@/lib/imoveis/imagem-otimizada";
import {
  dataDeModificacao,
  dataDeRevisaoVisivel,
  formatarDataRevisao,
} from "@/lib/blog/revisao";
import { jsonLdSeguro } from "@/lib/seo/json-ld-seguro";

export const revalidate = 3600;

type PaginaArtigoProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const posts = await getPublishedPosts();
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: PaginaArtigoProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return {};

  const titulo = post.seo_title ?? post.title;
  const descricao = post.seo_description ?? post.excerpt ?? undefined;
  const imagem = imagemOg(post.cover_image, post.title);

  return {
    title: titulo,
    description: descricao,
    // Canonical sempre presente — ver canonicalDoArtigo.
    alternates: { canonical: canonicalDoArtigo(post.canonical_url, post.slug) },
    openGraph: {
      type: "article",
      siteName: SITE_NOME,
      title: titulo,
      description: descricao,
      url: `/blog/${post.slug}/`,
      images: [imagem],
      locale: "pt_BR",
      publishedTime: post.published_at ?? undefined,
      modifiedTime: dataDeModificacao(post),
      authors: [AUTOR.nome],
    },
    twitter: {
      card: "summary_large_image",
      title: titulo,
      description: descricao,
      images: [imagem.url],
    },
  };
}

export default async function PaginaArtigo({ params }: PaginaArtigoProps) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) notFound();

  const categoriaNome = post.categoria?.name ?? null;
  const cta = ctaDoArtigo(categoriaNome);
  const { primeiroParagrafo, restante } = dividirConteudo(post.content);

  const relacionados = post.category_id
    ? await getRelatedPosts(post.id, post.category_id, 3)
    : [];

  const revisadoEm = dataDeRevisaoVisivel(post);
  const blogPostingJsonLd = montarJsonLdArtigo(post);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdSeguro(blogPostingJsonLd) }}
      />
      <div className="artigo-secao">
        <article className="artigo-corpo" id="topo">
          <div className="artigo-meta">
            <span>
              Por <a href={AUTOR.url} rel="author">{AUTOR.nome}</a>
            </span>
            {categoriaNome ? (
              <>
                <span className="sep">·</span>
                {categoriaNome}
              </>
            ) : null}
            {post.published_at ? (
              <>
                <span className="sep">·</span>
                <time dateTime={post.published_at}>{formatarData(post.published_at)}</time>
              </>
            ) : null}
          </div>
          {revisadoEm ? (
            <p className="artigo-revisado">
              Revisado em <time dateTime={revisadoEm}>{formatarDataRevisao(revisadoEm)}</time>
            </p>
          ) : null}
          <h1>{post.title}</h1>

          {/* Ordem: H1, primeiro parágrafo, capa e só então o restante. */}
          <div className="artigo-texto">
            {primeiroParagrafo ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={componentesMarkdownArtigo}>
                {primeiroParagrafo}
              </ReactMarkdown>
            ) : null}

            {post.cover_image ? (
              <figure className="artigo-imagem">
                {/* LCP do artigo: priority antecipa o preload; fetchPriority põe a prioridade alta nele. */}
                <Image
                  src={post.cover_image}
                  alt={post.title}
                  width={1200}
                  height={675}
                  sizes={SIZES_CAPA_ARTIGO}
                  priority
                  fetchPriority="high"
                  unoptimized={!ehCapaDeBlogOtimizavel(post.cover_image)}
                />
              </figure>
            ) : null}

            {restante ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={componentesMarkdownArtigo}>
                {restante}
              </ReactMarkdown>
            ) : null}
          </div>

          <CaixaAutor />

          <div className="artigo-cta">
            <h3>{cta.titulo}</h3>
            {post.cta_pagina ? (
              <a className="cta" href={post.cta_pagina}>
                {cta.botao}
              </a>
            ) : null}
          </div>
        </article>
      </div>

      {relacionados.length > 0 ? (
        <section id="relacionados" className="wrap relacionados">
          <div className="eyebrow">Continue lendo</div>
          <div className="post-grade">
            {relacionados.map((relacionado) => (
              <PostCard
                key={relacionado.id}
                slug={relacionado.slug}
                imagem={relacionado.cover_image}
                titulo={relacionado.title}
                data={formatarData(relacionado.published_at)}
                rotulo={relacionado.rotulo}
                categoriaNome={relacionado.categoria?.name ?? null}
                categoriaSlug={relacionado.categoria?.slug ?? null}
                mostrarResumo={false}
              />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
