@echo off
REM setup.bat — cria config.js com as credenciais da sua equipe (Windows)

echo.
echo Importador LANNIC - Setup
echo =========================
echo.
echo Cole a service_role key do seu projeto Supabase BASE MERCOS:
echo (Supabase ^> Settings ^> API ^> Project API Keys ^> service_role)
echo.
set /p SERVICE_ROLE="service_role key: "
echo.

(
echo // config.js
echo // ^^!^^! CONFIDENCIAL — contém service_role do Supabase
echo // NÃO commita este arquivo
echo // NÃO exponha em público
echo.
echo window.SUPABASE_CONFIG = {
echo   url: "https://copedienigaaibycpjic.supabase.co",
echo   key: "%SERVICE_ROLE%",
echo };
) > config.js

echo.
echo Setup concluido!
echo.
echo Proximos passos:
echo 1. Para testar: abra index.html no navegador
echo 2. Para hospedar: veja DEPLOY.md
echo.
pause
