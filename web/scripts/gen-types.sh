#!/usr/bin/env bash
set -euo pipefail
: "${SUPABASE_PROJECT_REF:?set SUPABASE_PROJECT_REF to the Supabase project ref}"
npx supabase gen types typescript --project-id "$SUPABASE_PROJECT_REF" --schema public \
  > src/lib/database.types.ts
