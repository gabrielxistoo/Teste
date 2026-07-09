# Sincronização do estoque LANNIC/CML → Supabase

Rotina que, todo **dia útil às 12:00 (America/Sao_Paulo)**, pega a posição de
estoque da LANNIC/CML que chega por e-mail e atualiza o Supabase, para que os
agentes de outros projetos consultem o estoque atualizado.

## Como funciona

```
E-mail "POSIÇÃO DE ESTOQUE - LANNIC" (anexo .xlsx)
        │  (automação Gmail → Google Drive já existente)
        ▼
Pasta do Google Drive  (id 1Lo8IQNj2OqsQcJoqrb28NnLExjobrHlA)
        │  (Claude Routine, dias úteis 12:00 BRT)
        ▼
scripts/parse_lannic_xlsx.py   →   SQL idempotente
        ▼
Supabase  →  projeto BASE MERCOS (copedienigaaibycpjic)
             tabela  public.estoque_cml   +  view  public.estoque_cml_atual
```

A rotina é um **Claude Routine** (gatilho agendado). O passo a passo que ela
executa está em [`RUNBOOK.md`](./RUNBOOK.md).

### Por que via Google Drive (e não direto do Gmail)

O conector do Gmail disponível lê o texto do e-mail, mas **não baixa o binário do
anexo**. O anexo `.xlsx`, porém, já é salvo automaticamente numa pasta do Google
Drive, e o conector do Drive lê `.xlsx` nativamente. Por isso a fonte da rotina é
o Drive.

> ⚠️ **Dependência:** a rotina depende de que os arquivos LANNIC continuem caindo
> naquela pasta do Drive. Se a automação Gmail→Drive parar, a rotina avisa que os
> dados estão desatualizados (checagem de frescor no passo 2 do runbook), mas não
> tem como buscar o arquivo sozinha. Mantenha essa automação ativa.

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

O campo `data_posicao` vem do título do arquivo (`LANNIC DD-MM-YYYY`).

## Consultando o estoque (outros projetos)

```sql
-- Resumo por produto na posição mais recente
select * from public.estoque_cml_atual;

-- Disponível de um SKU específico
select qtd_disponivel from public.estoque_cml_atual where item = 'T-DPIG0003';
```

## Importação manual pela página web (`index.html`)

Além da rotina automática, há uma página HTML self-service para atualizar o
estoque na mão — útil quando o arquivo não caiu no Drive, ou para reprocessar
sem esperar a rotina.

```
index.html  (abra no navegador)
   │  (já vem com a URL e chave pré-configuradas via config.js)
   │  1. escolha/arraste o .xlsx da POSIÇÃO DE ESTOQUE - LANNIC
   │  2. confira a prévia (data da posição, nº de linhas, total disponível)
   ▼  3. "Atualizar Supabase"  →  DELETE da data + INSERT (idempotente)
public.estoque_cml
```

A página lê a planilha **no próprio navegador** (biblioteca SheetJS via CDN) e
usa exatamente a mesma lógica do parser Python: mesma detecção de `data_posicao`
pelo título, mesmo mapeamento de colunas e mesma gravação idempotente por data.

### Primeiro uso

**Linux/Mac:**
```bash
./setup.sh
```

**Windows:**
```cmd
setup.bat
```

O script pede a `service_role` key do Supabase uma vez e cria o `config.js`.
Depois é só abrir `index.html` no navegador!

### Para hospedar

1. Rode `setup.sh` (ou `setup.bat` no Windows) para criar `config.js`
2. Hospede em Netlify, Vercel, GitHub Pages ou seu próprio servidor
3. Veja [`DEPLOY.md`](./DEPLOY.md) para instruções detalhadas

O `config.js` **não é comitado** (está em `.gitignore`) — suas credenciais
ficam seguras apenas na sua máquina / hospedagem.

## Arquivos

- `index.html` — página web para importar o `.xlsx` direto no Supabase.
- `setup.sh` / `setup.bat` — scripts para criar `config.js` com suas credenciais (primeira vez só).
- `config.example.js` — template de configuração.
- `config.js` — suas credenciais (não é comitado — criado por você com `setup.sh`).
- `DEPLOY.md` — instruções de hospedagem (Netlify, Vercel, GitHub Pages, etc.).
- `netlify.toml` — configuração para deploy no Netlify.
- `package.json` — scripts de desenvolvimento e deploy.
- `scripts/parse_lannic_xlsx.py` — parser `.xlsx` → SQL (só stdlib do Python).
- `sql/schema.sql` — DDL da tabela `estoque_cml` e da view `estoque_cml_atual`.
- `sql/rls_import.sql` — políticas RLS para a página web gravar.
- `RUNBOOK.md` — passo a passo executado pela rotina.

## Reprocessar manualmente

```bash
# baixe um LANNIC .xlsx e rode:
python3 scripts/parse_lannic_xlsx.py "LANNIC 08-05-2026.xlsx" > out.sql
# depois rode out.sql no projeto BASE MERCOS (idempotente por data_posicao)
```
