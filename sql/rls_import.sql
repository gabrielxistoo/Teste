-- Políticas de acesso para a página web (index.html) gravar em estoque_cml.
--
-- A página usa a REST API do Supabase (PostgREST) para DELETE + INSERT na
-- posição do dia. Com a chave `service_role` isso já funciona (a service_role
-- ignora RLS) — mas essa chave NÃO deve ficar exposta numa página pública.
--
-- O caminho recomendado é usar a chave `anon` e habilitar RLS com políticas
-- que só liberem o que a importação precisa. Escolha UMA das opções abaixo.

-- =========================================================================
-- OPÇÃO A — página protegida por login Supabase (recomendado)
-- Só usuários autenticados (papel `authenticated`) podem importar; leitura
-- liberada para todos. Exige adicionar Supabase Auth na página.
-- =========================================================================

alter table public.estoque_cml enable row level security;

-- Leitura pública (os agentes/consultas via anon continuam funcionando)
create policy "estoque_cml_select_public"
  on public.estoque_cml for select
  using (true);

-- Gravação só para usuários logados
create policy "estoque_cml_insert_auth"
  on public.estoque_cml for insert to authenticated
  with check (true);

create policy "estoque_cml_delete_auth"
  on public.estoque_cml for delete to authenticated
  using (true);


-- =========================================================================
-- OPÇÃO B — ferramenta interna, chave anon, sem login
-- Libera insert/delete direto para a chave `anon`. Simples, porém qualquer
-- pessoa com a chave anon (que é pública) pode gravar. Use SOMENTE se a
-- página não for exposta publicamente. Comente a Opção A e use estas:
-- =========================================================================

-- alter table public.estoque_cml enable row level security;
--
-- create policy "estoque_cml_select_anon" on public.estoque_cml
--   for select to anon using (true);
-- create policy "estoque_cml_insert_anon" on public.estoque_cml
--   for insert to anon with check (true);
-- create policy "estoque_cml_delete_anon" on public.estoque_cml
--   for delete to anon using (true);
