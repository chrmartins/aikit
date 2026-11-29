/** Componentes pequenos e reutilizados pelas telas. */
import type { ReactNode } from 'react';
import type { SituacaoDeTeste, Desfecho } from '../../../core/src/esteira/execucao.js';
import type { Situacao, StatusLoop } from '../../../core/src/loops/tipos.js';
import { classes } from './apoio.ts';

// ─── ícones (traço de 1.6px, 16×16) ──────────────────────────────────────────

const CAMINHOS = {
  inicio: 'M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H10V10H6v3.5H3a.5.5 0 0 1-.5-.5z',
  loop: 'M13 8a5 5 0 1 1-1.46-3.54M13 2.5V5h-2.5',
  mais: 'M8 3v10M3 8h10',
  teste: 'M6 2.5h4M6.5 2.5v4L3 13a.5.5 0 0 0 .45.75h9.1A.5.5 0 0 0 13 13L9.5 6.5v-4',
  status: 'M1.5 8h3l2-4.5 3 9 2-4.5h3',
  play: 'M5 3.5v9l7-4.5z',
  pausa: 'M5.5 3.5v9M10.5 3.5v9',
  parar: 'M4 4h8v8H4z',
  check: 'M3.5 8.5 6.5 11.5 12.5 4.5',
  x: 'M4 4l8 8M12 4l-8 8',
  aviso: 'M8 2.5 14 13H2zM8 6.5v3M8 11.2v.1',
  terminal: 'M2.5 4.5 6 8l-3.5 3.5M8 11.5h5.5',
  pasta: 'M1.5 4a1 1 0 0 1 1-1h3.5l1.5 1.5h6a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z',
  branch: 'M5 2.5v11M5 10.5c0-3 6-2 6-5M11 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM5 13.5a1.5 1.5 0 1 0 0-3',
  sol: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1',
  lua: 'M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z',
  seta: 'M3 8h10M9 4l4 4-4 4',
  voltar: 'M13 8H3M7 4 3 8l4 4',
  recuperado: 'M12.5 6A4.8 4.8 0 1 0 13 9M13 3v3h-3',
  paralelo: 'M4 2.5v11M4 6c4 0 7 1 7 5v2.5',
  lixo: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5',
  aprovar: 'M2.5 8.5 6 12l7.5-8',
} as const;

export type NomeDoIcone = keyof typeof CAMINHOS;

export function Icone({ nome, tamanho = 16, className }: { nome: NomeDoIcone; tamanho?: number; className?: string }) {
  return (
    <svg className={classes('icone', className)} width={tamanho} height={tamanho} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d={CAMINHOS[nome]} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── status e situações ──────────────────────────────────────────────────────

export const ROTULO_DO_STATUS: Record<StatusLoop, string> = {
  rascunho: 'rascunho',
  pendente: 'pendente',
  executando: 'executando',
  aguardando: 'aguardando você',
  pausado: 'pausado',
  falhou: 'falhou',
  interrompido: 'interrompido',
  concluido: 'concluído',
};

/** A cor de cada status, como classe (tom-*): o mesmo significado em todas as telas. */
export const TOM_DO_STATUS: Record<StatusLoop, string> = {
  rascunho: 'cinza',
  pendente: 'cinza',
  executando: 'ciano',
  aguardando: 'magenta',
  pausado: 'ambar',
  falhou: 'vermelho',
  interrompido: 'cinza',
  concluido: 'verde',
};

export const TOM_DA_SITUACAO: Record<Situacao | SituacaoDeTeste, string> = {
  pendente: 'cinza',
  rodando: 'ciano',
  ok: 'verde',
  aviso: 'ambar',
  falhou: 'vermelho',
  pulado: 'cinza',
};

export const TOM_DO_DESFECHO: Record<Desfecho, string> = {
  executando: 'ciano',
  sucesso: 'verde',
  avisos: 'ambar',
  falha: 'vermelho',
  cancelado: 'cinza',
};

export const ROTULO_DO_DESFECHO: Record<Desfecho, string> = {
  executando: 'executando',
  sucesso: 'passou',
  avisos: 'passou com avisos',
  falha: 'falhou',
  cancelado: 'cancelada',
};

export function PillDeStatus({ status }: { status: StatusLoop }) {
  return (
    <span className={classes('pill', `tom-${TOM_DO_STATUS[status]}`, status === 'executando' && 'pulsa')}>
      <span className="ponto" />
      {ROTULO_DO_STATUS[status]}
    </span>
  );
}

export function Pill({ tom, children, pulsa }: { tom: string; children: ReactNode; pulsa?: boolean }) {
  return (
    <span className={classes('pill', `tom-${tom}`, pulsa && 'pulsa')}>
      <span className="ponto" />
      {children}
    </span>
  );
}

/** O círculo de cada passo, etapa ou suíte. */
export function Marcador({ situacao, numero, tamanho = 'normal' }: { situacao: Situacao | SituacaoDeTeste; numero?: number; tamanho?: 'normal' | 'pequeno' }) {
  const conteudo =
    situacao === 'ok' ? (
      <Icone nome="check" tamanho={12} />
    ) : situacao === 'falhou' ? (
      <Icone nome="x" tamanho={12} />
    ) : situacao === 'aviso' ? (
      <span className="exclamacao">!</span>
    ) : situacao === 'rodando' ? (
      <span className="giro" />
    ) : situacao === 'pulado' ? (
      '–'
    ) : (
      (numero ?? '')
    );
  return <span className={classes('marcador', `tom-${TOM_DA_SITUACAO[situacao]}`, `marcador-${situacao}`, tamanho === 'pequeno' && 'pequeno')}>{conteudo}</span>;
}

/** Barra de progresso; `segmentos` desenha várias partes (as fases, por exemplo). */
export function Barra({ valor, total, tom = 'verde', ativo = 0 }: { valor: number; total: number; tom?: string; ativo?: number }) {
  const feito = total ? (valor / total) * 100 : 0;
  const rodando = total ? (ativo / total) * 100 : 0;
  return (
    <div className="barra">
      <div className={`barra-feita tom-fundo-${tom}`} style={{ width: `${feito}%` }} />
      {ativo > 0 && <div className="barra-ativa" style={{ width: `${rodando}%` }} />}
    </div>
  );
}

export function Botao({
  children,
  icone,
  onClick,
  tipo = 'secundario',
  desativado,
  titulo,
  enviar,
}: {
  children: ReactNode;
  icone?: NomeDoIcone;
  onClick?: () => void;
  tipo?: 'primario' | 'secundario' | 'perigo' | 'fantasma';
  desativado?: boolean;
  titulo?: string;
  /** Botão de envio do formulário em volta. */
  enviar?: boolean;
}) {
  return (
    <button type={enviar ? 'submit' : 'button'} className={classes('botao', `botao-${tipo}`)} onClick={onClick} disabled={desativado} title={titulo}>
      {icone && <Icone nome={icone} />}
      {children}
    </button>
  );
}

export function Cartao({ children, className, destaque }: { children: ReactNode; className?: string; destaque?: string }) {
  return <section className={classes('cartao', destaque && `cartao-${destaque}`, className)}>{children}</section>;
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="vazio">
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
