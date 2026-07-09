# Hospedando a página web de importação

A página `index.html` é um arquivo HTML estático puro — pode ser hospedado em qualquer host.

## 1. Prepare as credenciais

### Forma fácil (recomendado)

**Linux/Mac:**
```bash
./setup.sh
```

**Windows:**
```cmd
setup.bat
```

Você cola a `service_role` key uma vez, e pronto! O script cria o `config.js`.

### Forma manual

Copie `config.example.js` para `config.js` e edite:
```javascript
window.SUPABASE_CONFIG = {
  url: "https://copedienigaaibycpjic.supabase.co",
  key: "sua_service_role_key_aqui",  // ← cole aqui
};
```

**⚠️ IMPORTANTE:** não commite o `config.js` — ele está no `.gitignore`. As credenciais
ficarão apenas no seu computador / hospedagem.

## 2. Hospedagem (escolha uma)

### A. Netlify (recomendado)

```bash
npm install -g netlify-cli
netlify login
netlify deploy --prod
```

1. Cria uma pasta, copia `index.html`, `config.js`, `config.example.js` nela
2. `netlify deploy --prod` na pasta
3. Pronto! URL pública em netlify.app

### B. Vercel

```bash
npm install -g vercel
vercel --prod
```

Mesma coisa. URL em vercel.app.

### C. GitHub Pages

1. Crie um repositório novo (ex: `lannic-importer`)
2. Coloque `index.html`, `config.js`, `config.example.js` no root
3. Em **Settings → Pages → Source**, escolha `main` branch
4. GitHub publica automaticamente em `seu-usuario.github.io/lannic-importer`

### D. Hospedagem simples (Apache, Nginx, etc.)

Copie os arquivos para o docroot do seu servidor web:
```bash
cp index.html config.js config.example.js /var/www/html/lannic/
```

Acesse via `https://seu-dominio.com/lannic/index.html`.

## 3. Como funciona

1. Quando o navegador carrega `index.html`, ele lê `config.js` automaticamente
2. Os campos de URL e chave já vêm preenchidos
3. Usuário só precisa escolher o arquivo `.xlsx` e clicar em "Atualizar Supabase"

## 4. Segurança

- A `service_role` fica armazenada no arquivo `config.js` (será um arquivo estático na hospedagem)
- **Não exponha a chave no Git** — está no `.gitignore`
- Se um dia precisar revogar a chave, você consegue fazê-lo no painel do Supabase sem mexer no código

Se em algum momento alguém acessar a página e ver a chave via DevTools, a chave pode ser comprometida. Para reduzir esse risco num futuro:
- Use uma **Edge Function** do Supabase (a chave fica escondida no servidor, não no navegador)
- Ou use **Auth do Supabase** (a página se autentica como usuário, não com a chave de serviço)

Por enquanto, o modelo atual é prático para uso **interno/corporativo**.
