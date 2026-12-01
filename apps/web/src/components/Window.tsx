import type { ReactNode } from 'react';

/** Janela no estilo do Habbo: fundo preto, borda branca, barra de título. */
export function Window({
  title,
  subtitle,
  aside,
  ribbon,
  bar = false,
  id,
  className = '',
  children,
}: {
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  ribbon?: boolean;
  bar?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = `${id ?? title.replace(/\W+/g, '-').toLowerCase()}-title`;
  return (
    <section className={`janela ${className}`} id={id} aria-labelledby={headingId}>
      {ribbon && <div className="fita" aria-hidden="true" />}
      <header className={bar ? 'janela-topo' : 'janela-cab'}>
        <div>
          <h2 className="titulo" id={headingId}>
            {title}
          </h2>
          {subtitle && <p className="sub">{subtitle}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}
