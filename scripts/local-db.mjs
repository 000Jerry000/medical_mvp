// ローカル開発・テスト用の PostgreSQL を起動する（Docker・PostgreSQL のインストール不要）
//   npm run db:local        → localhost:54329 で起動（Ctrl+C で停止）
// .env の DATABASE_URL / DIRECT_URL に次を設定して使う:
//   postgresql://postgres:postgres@localhost:54329/stresscheck
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const dir = path.resolve(process.env.LOCAL_PG_DIR ?? ".local-pg");
const fresh = !fs.existsSync(path.join(dir, "PG_VERSION"));

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "postgres",
  password: "postgres",
  port,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

if (fresh) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase("stresscheck");
} catch {
  // 既に存在する
}
console.log(`PostgreSQL ready: postgresql://postgres:postgres@localhost:${port}/stresscheck  (data: ${dir})`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
