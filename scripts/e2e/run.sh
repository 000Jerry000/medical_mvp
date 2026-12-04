#!/usr/bin/env bash
# E2E 一括実行: データ初期化 → テスト用設定でサーバー起動 → ブラウザ E2E → API/Webhook 結合テスト → 停止 → データ初期化
#   npm run build 済みであること。DB は .env の DATABASE_URL（npm run db:local 推奨）。
#   CHROME_PATH で Chrome の場所を指定（既定: /usr/bin/google-chrome）
set -u
cd "$(dirname "$0")/../.."
PORT="${E2E_PORT:-3100}"
export E2E_BASE_URL="http://127.0.0.1:${PORT}"
export MAIL_OUTBOX_DIR="${MAIL_OUTBOX_DIR:-$(mktemp -d)}"
export CHROME_PATH="${CHROME_PATH:-/usr/bin/google-chrome}"
export STRIPE_WEBHOOK_SECRET="whsec_e2e_secret"

if curl -s -o /dev/null "$E2E_BASE_URL/login"; then
  echo "ポート ${PORT} は既に使われています。起動中のサーバーを停止してください。" >&2
  exit 1
fi
npm run db:seed >/dev/null || { echo "db:seed に失敗しました（DATABASE_URL を確認してください）" >&2; exit 1; }
# 別プロセスグループで起動し、終了時にグループごと停止する（npx の子プロセスを残さない）
setsid env DEMO_MODE=true MAIL_DRIVER=log APP_BASE_URL="$E2E_BASE_URL" PDF_RENDERER=chrome \
  npx next start -H 127.0.0.1 -p "$PORT" >"$MAIL_OUTBOX_DIR.server.log" 2>&1 &
SERVER=$!
trap 'kill -- -$SERVER 2>/dev/null' EXIT
curl -s -o /dev/null --retry 60 --retry-connrefused --retry-delay 1 "$E2E_BASE_URL/login"

status=0
node scripts/e2e/e2e.mjs || status=1
node scripts/e2e/api.mjs || status=1
kill -- -$SERVER 2>/dev/null
npm run db:seed >/dev/null || { echo "db:seed に失敗しました（DATABASE_URL を確認してください）" >&2; exit 1; }
echo "mail outbox: $MAIL_OUTBOX_DIR"
exit $status
