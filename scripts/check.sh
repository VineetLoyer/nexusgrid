#!/usr/bin/env sh
set -eu
npm run check
(cd services/go && go test ./...)
if [ -x .venv/bin/python ]; then
  PYTHONPATH=services/intelligence .venv/bin/python -m pytest services/intelligence/tests -q
fi
