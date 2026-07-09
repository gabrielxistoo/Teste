# Runbook — Sincronização diária do estoque LANNIC/CML

Este é o roteiro que a **rotina agendada** (Claude Routine) executa todo dia útil
às 12:00 (America/Sao_Paulo). Siga os passos exatamente, usando as ferramentas
MCP disponíveis (Google Drive + Supabase) e o shell.

## Contexto

- Todo dia útil chega um e-mail de `rafaelle.molina@cmedlog.com.br` com o assunto
  **"POSIÇÃO DE ESTOQUE - LANNIC"** e um anexo `.xlsx` (ex.: `LANNIC 08-05-2026.xlsx`).
- Uma automação Gmail→Drive salva esse anexo na pasta do Google Drive de ID
  **`1Lo8IQNj2OqsQcJoqrb28NnLExjobrHlA`**.
- O conector do Gmail **não baixa anexos**, por isso a rotina lê o arquivo pelo
  **Google Drive** (que lê `.xlsx` nativamente) e grava no **Supabase → projeto
  `BASE MERCOS` (`copedienigaaibycpjic`)**, tabela `public.estoque_cml`.

## Passos

1. **Achar o arquivo mais recente** na pasta do Drive:
   `search_files` com a query:
   ```
   parentId = '1Lo8IQNj2OqsQcJoqrb28NnLExjobrHlA' and title contains 'LANNIC' and mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
   ```
   - Considere só arquivos cujo título casa com `^LANNIC \d{2}-\d{2}-\d{4}` (ignore
     "FATURA ...", zips, etc.).
   - Escolha o de **maior data no título** (formato `DD-MM-YYYY`), não pela data de
     modificação.

2. **Checar se já foi importado / frescor**:
   - `execute_sql` no projeto `copedienigaaibycpjic`:
     `select max(data_posicao) as ultima from public.estoque_cml;`
   - Se `data_posicao` do arquivo escolhido **já existe** na tabela, não há nada
     novo: encerre sem alterar nada.
   - Se a data do arquivo for **mais de 4 dias corridos** anterior a hoje, **avise**
     no resumo final que o Drive está desatualizado (a automação Gmail→Drive pode ter
     parado), mas ainda assim importe o arquivo disponível.

3. **Baixar e decodificar o arquivo**:
   - `download_file_content` com o `fileId` escolhido → devolve base64.
   - Salve o base64 em um arquivo e decodifique:
     ```bash
     base64 -d /tmp/lannic.b64 > /tmp/lannic.xlsx
     ```

4. **Parsear** (gera o SQL, sem dependências externas):
   ```bash
   python3 scripts/parse_lannic_xlsx.py /tmp/lannic.xlsx "<titulo-do-arquivo>.xlsx" > /tmp/lannic.sql
   ```
   O script imprime, no stderr, um JSON com `data_posicao`, `linhas` e `arquivo`.
   Confira que `linhas > 0`.

5. **Gravar no Supabase**: rode o conteúdo de `/tmp/lannic.sql` via `execute_sql`
   no projeto `copedienigaaibycpjic`. O SQL é transacional e **idempotente**
   (apaga a posição daquela data e reinsere), então rodar de novo no mesmo dia não
   duplica.

6. **Verificar e resumir**:
   ```sql
   select data_posicao, count(*) as linhas,
          sum(disponivel_exped) filter (where restricao='DISPONÍVEL') as disp
   from public.estoque_cml
   where data_posicao = (select max(data_posicao) from public.estoque_cml)
   group by data_posicao;
   ```
   Reporte: data da posição, nº de linhas, total disponível, e qualquer aviso de
   frescor. **Não** envie mensagem se nada mudou (passo 2).

## Consultas que os outros projetos/agentes usam

- Resumo atual por produto: `select * from public.estoque_cml_atual;`
- Disponível de um SKU: `select qtd_disponivel from public.estoque_cml_atual where item = 'T-DPIG0003';`
- Detalhe por lote/validade: filtrar `public.estoque_cml` por `data_posicao` mais recente.
