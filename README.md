# Aviation CBT

航空大学校受験生向けの、10問構成CBT模試のテスト運用版です。ログイン、注意事項確認、受験、タイマー、自動採点、解説、受験履歴までを動作確認できます。

## 技術・起動

- React 18 / TypeScript / Vite / React Router
- `npm install` → `npm run dev`
- ビルドは `npm run build`、Vercelはこのリポジトリを接続してFramework PresetをViteにします。

テストログイン：`test-user` / `test1234`

## 構成と問題追加

型は `src/types.ts`、問題データは `src/data.ts`、保存・認証は `src/services.ts`、画面は `src/main.tsx` に分離しています。新規問題は [templates/question-generation-template.json](./templates/question-generation-template.json) を使い、[docs/monthly-question-workflow.md](./docs/monthly-question-workflow.md) の手順で年月ごとに追加してください。AI生成問題は draft/unpublished から始め、正答・解説を人間が確認してから公開します。

## 制限事項と本番化

このテスト版の簡易ログインは認証基盤ではなく、ブラウザ内のlocalStorageを利用します。localStorageは改ざん可能で、結果・受験セッションも安全な保存先ではありません。正答データも静的配信物に含まれるため、本番ではSupabase等のサーバー側認証、DB保存、サーバー側採点、権限検証、監査ログ、レート制限、HTTPSを導入してください。パスワードやAPIキーはlocalStorageへ保存していません。

## Supabaseの受験者アカウント管理

本番用の受験者ID・パスワード管理にはSupabaseを使用します。

1. `.env.example`を`.env.local`としてコピーし、`VITE_SUPABASE_URL`と`VITE_SUPABASE_ANON_KEY`を設定します。
2. `supabase/migrations`のSQLを、ファイル名の日時順にすべて適用します。これには受験者、結果、受験セッション、模試ごとの一度きり制約、管理者が配信する模試データが含まれます。
3. `supabase/functions/admin-candidate`をデプロイし、`ALLOWED_ORIGIN`に本番サイトのオリジンを設定します。
4. Supabase Authで管理者ユーザーを作成し、管理者の`app_metadata`に`{"role":"admin"}`を設定します。サービスロールキーはブラウザ環境変数やGitに置かないでください。
5. 管理者で`/admin/login`にログインし、管理画面の「受験者管理」からアカウントを作成します。新着回答一覧はSupabaseから取得し、管理画面を開いている間は30秒ごとに自動更新します。
6. 「模試作成」画面でCSVを読み込んで新しい模試を作成し、「公開する」で配信します。既存模試は「CSVで差し替え」から内容と設定を更新できます。配信中の模試を差し替えると配信状態は維持されます。

Supabaseの環境変数がない場合は、既存の開発用localStorageログインに戻ります。これは開発確認専用であり、本番公開時には必ずSupabaseを設定してください。Supabase接続後は、受験状態と提出結果をサーバーに保存し、データベースの一意制約とRPCで同じ受験者の同じ模試への提出を一度に制限します。試験結果・問題データのサーバー側採点は、アカウント移行とは別に本番化が必要です。
