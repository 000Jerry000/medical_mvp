# 外部連携 API・Webhook リファレンス

決済サービスや基幹システムから、契約企業の発行、受検者の登録、実施回の作成を自動化するための API です。
画面（管理画面）と API は同じサービス層（`src/server/companies.ts` ほか）を呼び出すため、どちらから操作しても同じ業務ルールが適用されます。
ルールには、契約人数枠、契約状態によるサービス停止、監査ログの記録が含まれます。

> **設計方針**: ストレスチェックの回答・個人結果・高ストレス該当の有無・個人専用 URL は、API では一切返しません。
> 外部システムに要配慮個人情報が流出する経路を作らないためです。

## 認証

```
Authorization: Bearer sck_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

- API キーはシステム運営管理者の画面「外部連携」で発行します。平文は発行時に 1 回だけ表示され、DB にはハッシュのみ保存します。
- 漏えいした場合は、同じ画面ですぐに失効できます。

## 共通仕様

| 項目 | 内容 |
|---|---|
| 形式 | JSON（`Content-Type: application/json`） |
| エラー | `{ "error": { "code": "VALIDATION_ERROR", "message": "…", "issues": [...] } }` |
| ステータス | 200/201 成功、401 認証エラー、404 対象なし、409 状態の競合（契約停止中など）、422 入力エラー、500 サーバーエラー |
| 冪等性 | POST に `Idempotency-Key: <任意の一意な文字列>` を付けると、同じキーの再送では前回の応答をそのまま返します（応答ヘッダー `Idempotent-Replayed: true`）。通信断で再送しても二重登録になりません |

## エンドポイント

### `GET /api/v1/companies`
契約企業の一覧を返します。契約状態と人数枠の使用状況を含みます。

### `POST /api/v1/companies` — 契約企業の発行
```json
{
  "name": "株式会社サンプル",
  "code": "sample-co",
  "plan": "STANDARD",
  "seatLimit": 50,
  "contractStatus": "ACTIVE",
  "partnerId": null,
  "billing": { "method": "STRIPE", "customerId": "cus_123", "subscriptionId": "sub_123" },
  "contact": { "name": "総務 花子", "email": "hanako@sample.co.jp" },
  "implementerEmail": "doctor@example.jp"
}
```
- `code` を省略すると自動で採番します。`seatLimit` を省略するとプランの既定値（LIGHT 20 / STANDARD 50 / PREMIUM 100 名）になります。
- `contact` を指定すると、実施事務従事者アカウントを発行し、パスワード設定メール（72 時間有効・1 回限り）を送ります。
- `implementerEmail` には既存の実施者アカウントを指定します。その実施者が担当に割り当てられます。
- 同じ `billing.subscriptionId` の企業が既にある場合は、新たに作らず既存の企業を返します（`created: false`）。

### `GET /api/v1/companies/{id}`
企業、契約、実施回を返します。実施回の情報は受検済み人数の集計だけで、個人の結果は含みません。

### `PATCH /api/v1/companies/{id}/contract` — 契約の変更
```json
{ "contractStatus": "SUSPENDED", "plan": "PREMIUM", "seatLimit": 100, "contractEndsAt": "2028-03-31", "billingMethod": "STRIPE" }
```
| contractStatus | 意味 | サービス |
|---|---|---|
| `TRIAL` | 試用中 | 利用可 |
| `ACTIVE` | 有効 | 利用可 |
| `PAST_DUE` | 支払遅延（猶予期間） | 利用可 |
| `SUSPENDED` | 停止 | **受検者の URL・メール送信・実施回作成を即時停止**（実施者は結果の閲覧が可能） |
| `CANCELED` | 解約 | 同上 |

### `POST /api/v1/companies/{id}/employees` — 受検者の一括登録
```json
{ "employees": [ { "employeeNo": "S001", "name": "山田 太郎", "email": "yamada@sample.co.jp", "sex": "MALE", "department": "営業部", "birthYear": 1990 } ] }
```
- 1 回に最大 1,000 名まで登録できます。
- 契約人数枠を超える分と重複は、`errors` として返します。
- 実施中で案内済みの実施回があれば、登録した受検者に案内メールを自動で送ります。

### `POST /api/v1/companies/{id}/campaigns` — 実施回の作成
```json
{ "name": "2027年度 ストレスチェック", "questionnaire": "BJSQ57", "highStressMethod": "SUM",
  "startsAt": "2027-04-01T00:00:00+09:00", "endsAt": "2027-04-30T23:59:59+09:00",
  "resultGraceDays": 0, "autoInvite": true, "sendInvitationsNow": false }
```
- `questionnaire` は `BJSQ57` または `BJSQ80`、`highStressMethod` は `SUM`（合計点数）または `CONVERTED`（素点換算表）です。
- `resultGraceDays` は、実施期間の終了後も個人専用 URL で結果を閲覧できる日数です。0 にすると終了と同時に URL が無効になります。
- `autoInvite: true` の場合は、開始日に定期ジョブが案内メールを送ります。`sendInvitationsNow: true` の場合は、作成と同時に送ります（実施期間中のみ）。

### `POST /api/v1/jobs/dispatch` — 定期ジョブ
開始日を迎えた実施回の案内メールを送ります。EventBridge Scheduler などから 15 分おきに呼び出してください。何度呼び出しても二重送信はしません。

## Webhook

### `POST /api/webhooks/stripe` — 決済イベント（将来機能）
`STRIPE_WEBHOOK_SECRET` を設定した場合だけ有効になります（未設定時は 404）。
`Stripe-Signature` ヘッダーの署名（HMAC-SHA256、5 分以内）を検証し、同じイベント ID は 1 回だけ処理します。

| イベント | 処理 |
|---|---|
| `checkout.session.completed` | 企業の発行、担当者アカウントの発行、パスワード設定メールの送信（下記の metadata が必要） |
| `customer.subscription.updated` | 契約状態の変更。数量（`quantity`）を人数枠に反映 |
| `customer.subscription.deleted` | 解約（CANCELED） |
| `invoice.payment_failed` / `invoice.paid` | 支払遅延（PAST_DUE）／有効（ACTIVE）に戻す |

Checkout Session に設定する `metadata`:
| キー | 内容 |
|---|---|
| `company_name` | 企業名（必須） |
| `contact_name` | 担当者名 |
| `contact_email` | 担当者のメールアドレス（省略時は Checkout の顧客メール） |
| `plan` | プラン |
| `seats` | 契約人数枠 |
| `partner_id` | 提携先 ID |
| `implementer_email` | 担当させる実施者のメールアドレス |

### `POST /api/webhooks/ses` — メールの配信・不達・苦情通知
SES の設定セット → SNS トピック → このエンドポイント（HTTPS 購読）という経路で通知を受け取ります。

- SNS の署名を検証し、`SES_SNS_TOPIC_ARN` と一致するトピックの通知だけを受け付けます。購読の確認は自動で行います。
- ハードバウンスと苦情の通知を受けると、その宛先を「不達」として記録し、以後の送信を停止します（送信元の評価を守るため）。
- 不達になった宛先は、実施事務従事者の画面に理由とともに表示されます。アドレスを修正すると送信を再開します。
