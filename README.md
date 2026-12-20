# FileUploadSite

ブラウザが Worker の /sign にファイル名・サイズ・MIME と利用者の Bearer トークンを送り、5分有効の署名付きURLを取得します。ファイル本体は UploadThing に直接 PUT します。

## 初期設定

1. Node.js 24 で npm ci を実行し、node worker.test.js で署名と拒否条件を確認します。
2. wrangler.toml の ALLOWED_ORIGINS に HTML 配信元を指定します。例は https://minatopi.github.io です。パスや末尾のスラッシュは含めず、複数ならカンマで区切ります。信頼できる配信元だけを登録してください。
3. npx wrangler login の後、npx wrangler secret put UPLOADTHING_TOKEN で UploadThing ダッシュボードの v7 トークンを登録します。
4. 利用者ごとに次のコマンドでトークンを生成し、本人にだけ安全に渡します。

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

5. npx wrangler secret put USER_TOKENS に {"alice":"生成した64桁の小文字16進数"} の形式で全員分のJSONを登録します。失効時は対象者を削除して再登録します。
6. npx wrangler deploy で公開し、index.html の const worker を表示された HTTPS の絶対URLに変更します。HTMLだけを静的サイトの任意の階層に配置できます。別オリジンに移す場合は手順2を更新して再デプロイします。file:// は対象外です。

ローカルでは .dev.vars に上記2つの秘密を KEY='値' の形式で各1行記入し、npx wrangler dev を実行します。HTMLだけを別の公開フォルダにコピーし、そこで npx http-server -p 8080 を起動して http://localhost:8080 で開きます。秘密を含むプロジェクト全体を配信しないでください。

1件につき1〜8388608バイトのJPEG、PNG、WebP、PDFを許可します。Workerが検査できるのは申告された情報のみです。内容検査や利用者ごとの累計制限はありません。共有リンクには公開読み取り可能なUploadThingアプリを使ってください。
