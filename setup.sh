#!/bin/bash
# setup.sh — cria config.js com as credenciais da sua equipe

echo "🔧 Setup do importador LANNIC"
echo "=============================="
echo ""
echo "Cole a service_role key do seu projeto Supabase BASE MERCOS:"
echo "(Supabase → Settings → API → Project API Keys → service_role)"
echo ""
read -sp "service_role key: " SERVICE_ROLE
echo ""
echo ""

cat > config.js <<EOF
// config.js
// ⚠️ CONFIDENCIAL — contém service_role do Supabase
// NÃO commita este arquivo (está em .gitignore)
// NÃO exponha esta página publicamente — use apenas internamente

window.SUPABASE_CONFIG = {
  url: "https://copedienigaaibycpjic.supabase.co",
  key: "$SERVICE_ROLE",
};
EOF

echo "✓ config.js criado com sucesso!"
echo ""
echo "Próximos passos:"
echo "1. Para testar localmente: npm run serve"
echo "2. Para hospedar: veja DEPLOY.md"
echo ""
