-- Schema da posição de estoque LANNIC/CML no Supabase (projeto BASE MERCOS).
-- Aplicado via migration create_estoque_cml. Mantido aqui para versionamento.

create table if not exists public.estoque_cml (
  id             bigint generated always as identity primary key,
  data_posicao   date        not null,        -- data da posição (título do arquivo)
  depositante    text,
  item           text        not null,        -- código do produto (SKU)
  descricao      text,
  um             text,                          -- unidade de medida
  categoria      text,                          -- Cat.Item
  data_recebimento timestamp,
  restricao      text,                          -- DISPONÍVEL / QUARENTENA
  endereco       text,                          -- posição no armazém
  lote           text,
  serie          text,
  data_producao  date,
  data_validade  date,
  nf_entrada     text,                          -- NF Entr/Serie/Seq
  qtd_regulariz  numeric,
  disponivel_exped numeric,                     -- Dispon.Exped. (qtd disponível p/ expedição)
  arquivo_origem text,
  importado_em   timestamptz not null default now()
);

create index if not exists idx_estoque_cml_data on public.estoque_cml (data_posicao);
create index if not exists idx_estoque_cml_item on public.estoque_cml (item);
create index if not exists idx_estoque_cml_data_item on public.estoque_cml (data_posicao, item);

-- Resumo por item na posição mais recente (o que os agentes normalmente consultam).
create or replace view public.estoque_cml_atual as
with ultima as (
  select max(data_posicao) as data_posicao from public.estoque_cml
)
select
  e.item,
  max(e.descricao)                                                          as descricao,
  max(e.um)                                                                 as um,
  e.data_posicao,
  coalesce(sum(e.disponivel_exped) filter (where e.restricao = 'DISPONÍVEL'), 0) as qtd_disponivel,
  coalesce(sum(e.disponivel_exped) filter (where e.restricao = 'QUARENTENA'), 0) as qtd_quarentena,
  coalesce(sum(e.disponivel_exped), 0)                                      as qtd_total,
  min(e.data_validade) filter (where e.restricao = 'DISPONÍVEL')            as validade_mais_proxima
from public.estoque_cml e
join ultima u on u.data_posicao = e.data_posicao
group by e.item, e.data_posicao
order by e.item;
