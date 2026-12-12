@echo off
setlocal
cd /d "%~dp0.."

curl -s -o nul --max-time 3 http://127.0.0.1:4000/health
if errorlevel 1 (
  echo Iniciando la API en una ventana aparte...
  start "AlquileresQva API" cmd /k "npm run dev"
  timeout /t 6 /nobreak >nul
) else (
  echo La API ya esta corriendo.
)

echo.
echo Iniciando el puente de la camara V380...
npm run camera:bridge
