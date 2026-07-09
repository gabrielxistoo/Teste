# Setup — Apps Script de sincronização do estoque LANNIC/CML

Tempo estimado: ~10 minutos. Você faz tudo pela interface do Google, sem servidor.

## 1. Pegue a chave do Supabase

No painel do Supabase → projeto **BASE MERCOS** → **Project Settings → API**:
- **Project URL**: `https://copedienigaaibycpjic.supabase.co`
- **service_role** (em *Project API keys* — a secreta, **não** a `anon`). Copie o valor.

> A `service_role` ignora RLS e pode escrever na tabela. Ela fica só nas
> Propriedades do script (dentro da sua conta Google), nunca no repositório.

## 2. Crie o projeto Apps Script

1. Acesse **https://script.google.com** → **Novo projeto**.
2. Apague o conteúdo de `Código.gs` e cole o conteúdo de [`Code.gs`](./Code.gs).
3. Clique na engrenagem **Configurações do projeto** → marque
   **"Mostrar o arquivo de manifesto appsscript.json no editor"**.
4. Volte ao editor, abra `appsscript.json` e cole o conteúdo de
   [`appsscript.json`](./appsscript.json). Salve.

## 3. Habilite o serviço avançado do Drive

No editor, painel esquerdo → **Serviços** (ícone `+`) → adicione **Drive API**
(identificador `Drive`, versão **v2**). Isso é usado para converter o `.xlsx` em
planilha na hora de ler. *(O `appsscript.json` já declara isso; este passo garante
que o serviço esteja ligado no projeto.)*

## 4. Configure as propriedades

**Configurações do projeto → Propriedades do script → Adicionar propriedade**:

| Propriedade | Valor |
|---|---|
| `SUPABASE_URL` | `https://copedienigaaibycpjic.supabase.co` |
| `SUPABASE_SERVICE_KEY` | *(a service_role key do passo 1)* |

## 5. Teste e autorize

1. Selecione a função **`syncEstoqueLannic`** e clique **Executar**.
2. O Google vai pedir autorização (Gmail, Drive, requisições externas) — aceite.
3. Veja o **Registro de execução**: deve aparecer o arquivo encontrado e
   `OK: N linhas gravadas para a posição YYYY-MM-DD`.
4. Confira no Supabase: `select count(*), max(data_posicao) from public.estoque_cml;`

## 6. Agende (dias úteis, 12h)

Selecione a função **`instalarGatilho`** e clique **Executar** uma vez. Ela cria os
gatilhos de tempo para segunda a sexta às 12h (America/Sao_Paulo). Confira em
**Gatilhos** (ícone de relógio no painel esquerdo).

## Manutenção

- **Erro por e-mail:** em **Gatilhos**, ajuste as *notificações de falha* para
  receber e-mail se alguma execução der erro.
- **Arquivo desatualizado:** se o e-mail LANNIC parar de chegar, o log mostra
  `AVISO: a posição mais recente tem N dias...`. A rotina só importa posições novas
  (idempotente), então rodar de novo no mesmo dia não duplica.
- **Reprocessar à mão:** basta rodar `syncEstoqueLannic` de novo — ela pega o
  e-mail mais recente e regrava aquela data.
