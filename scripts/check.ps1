$ErrorActionPreference = 'Stop'
npm run check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Push-Location services/go
try { go test ./...; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } } finally { Pop-Location }
if (Test-Path -LiteralPath '.venv/Scripts/python.exe') {
  $env:PYTHONPATH = 'services/intelligence'
  & '.venv/Scripts/python.exe' -m pytest services/intelligence/tests -q
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
