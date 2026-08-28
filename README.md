# Sincronização do estoque LANNIC/CML → Supabase

Rotina que, todo **dia útil às 12:00 (America/Sao_Paulo)**, pega a posição de
estoque da LANNIC/CML que chega por e-mail e atualiza o Supabase, para que os
agentes de outros projetos consultem o estoque atualizado.

## Arquitetura (Google Apps Script)

```
E-mail "POSIÇÃO DE ESTOQUE - LANNIC" (anexo .xlsx) no Gmail
        │
        ▼   Google Apps Script (dias úteis 12h, na sua conta Google)
   lê o anexo direto do Gmail → converte o .xlsx → mapeia as linhas
        │
        ▼   POST/DELETE na API REST do Supabase (service_role key)
Supabase → projeto BASE MERCOS (copedienigaaibycpjic)
           tabela public.estoque_cml  +  view public.estoque_cml_atual
```

O código está em [`apps-script/Code.gs`](./apps-script/Code.gs) e o passo a passo de
instalação em [`apps-script/SETUP.md`](./apps-script/SETUP.md).

### Por que Apps Script (e não uma "Claude Routine")

Testamos primeiro rodar a rotina como uma Claude Routine agendada e esbarramos em
dois bloqueios:

1. **Escrita bloqueada** — uma sessão agendada do Claude não tem confirmação humana,
   e o classificador de permissões recusa o `INSERT` no Supabase.
2. **Fonte parada** — a automação que salvava os anexos numa pasta do Drive parou
   por volta de 08/05/2026, então o Drive tinha só dados velhos.

O Apps Script resolve os dois: **roda na sua conta Google** (sem classificador de
permissão, escreve no Supabase à vontade) e **lê o anexo direto do Gmail** (não
depende de nenhuma automação intermediária).

## Estrutura do arquivo de estoque

Uma linha por **item × lote × série × endereço**. Colunas:

| Coluna planilha | Campo na tabela | Observação |
|---|---|---|
| Item | `item` | código do produto (SKU) |
| Descricao | `descricao` | |
| UM | `um` | unidade |
| Cat.Item | `categoria` | |
| Data recebimento | `data_recebimento` | |
| Restricao | `restricao` | `DISPONÍVEL` ou `QUARENTENA` |
| Endereco | `endereco` | posição no armazém |
| Lote / Série | `lote` / `serie` | |
| Data produção / validade | `data_producao` / `data_validade` | `1/1/1900` vira `NULL` |
| NF Entr/Serie/Seq | `nf_entrada` | |
| Qtd.Regulariz | `qtd_regulariz` | |
| **Dispon.Exped.** | `disponivel_exped` | **qtd disponível p/ expedição** |

O campo `data_posicao` vem do nome do arquivo (`LANNIC DD-MM-YYYY.xlsx`). A gravação
é **idempotente**: apaga a posição daquela data e reinsere, então rodar duas vezes
no mesmo dia não duplica.

## Consultando o estoque (outros projetos)

```sql
-- Resumo por produto na posição mais recente
select * from public.estoque_cml_atual;

-- Disponível de um SKU específico
select qtd_disponivel from public.estoque_cml_atual where item = 'T-DPIG0003';

-- Detalhe por lote/validade na posição mais recente
select * from public.estoque_cml
where data_posicao = (select max(data_posicao) from public.estoque_cml)
order by item, data_validade;
```

## Arquivos

- `apps-script/Code.gs` — a rotina (Gmail → Supabase). **É o que roda em produção.**
- `apps-script/appsscript.json` — manifesto (timezone, serviço Drive, escopos).
- `apps-script/SETUP.md` — passo a passo de instalação (~10 min).
- `sql/schema.sql` — DDL da tabela `estoque_cml` e da view `estoque_cml_atual`
  (já aplicado no BASE MERCOS).
- `.mcp.json` — servidor MCP da Cakto (HTTP), com as credenciais lidas de
  variáveis de ambiente. Veja "MCP da Cakto" abaixo.
- `scripts/parse_lannic_xlsx.py` — parser `.xlsx` → SQL em Python (stdlib), útil
  para reprocessar um arquivo manualmente fora do Apps Script.

## Reprocessar um arquivo manualmente (opcional, via Python)

```bash
python3 scripts/parse_lannic_xlsx.py "LANNIC 08-05-2026.xlsx" > out.sql
# rode out.sql no projeto BASE MERCOS (idempotente por data_posicao)
```

## MCP da Cakto (transporte HTTP)

O servidor MCP da Cakto está declarado em [`.mcp.json`](./.mcp.json) (escopo de
projeto), então qualquer sessão do Claude Code aberta nesta pasta já enxerga o
servidor — não precisa rodar `claude mcp add` de novo em cada máquina.

As credenciais **não** ficam no repositório: o `.mcp.json` usa expansão de
variáveis de ambiente. Exporte as duas antes de abrir o Claude Code:

```bash
export CAKTO_CLIENT_ID="seu_client_id"
export CAKTO_CLIENT_SECRET="seu_client_secret"
```

Depois confirme a conexão:

```bash
claude mcp list          # deve mostrar "cakto: ... - ✓ Connected"
claude mcp get cakto     # detalhe da configuração
```

Na primeira vez que abrir o projeto, o Claude Code pede aprovação do servidor MCP
vindo do `.mcp.json` — aceite. Para revisar essa decisão depois:
`claude mcp reset-project-choices`.

Se preferir configurar fora do repositório (só na sua máquina, escopo local):

```bash
claude mcp add --transport http cakto https://mcp.cakto.com.br \
  --header "X-Cakto-Client-Id: $CAKTO_CLIENT_ID" \
  --header "X-Cakto-Client-Secret: $CAKTO_CLIENT_SECRET"
```
