# FileUploadSite

ファイルを選び「アップロード」を押すと、Worker が5分間有効な署名付きURLを発行します。ブラウザは UploadThing に直接 PUT し、共有URLを表示します。

**利用者認証はありません。** Origin はブラウザ以外から任意に指定できるため、第三者も署名を取得してアップロード容量を消費できます。公開時は利用量を監視してください。

## 初期設定

1. Node.js 24 で npm ci を実行し、node worker.test.js で動作を確認します。
2. npx wrangler login でログインします。
3. npx wrangler secret put UPLOADTHING_TOKEN で UploadThing の v7 トークンを登録します。登録済みなら省略できます。HTMLには記載しないでください。
4. npx wrangler deploy で公開し、index.html の const worker を表示された HTTPS の絶対URLに変更します。HTMLは GitHub Pages の任意の階層に配置できます。

## 設定の保持

wrangler.toml の keep_vars を有効にし、変数の値は Cloudflare 側で管理します。ALLOWED_ORIGINS の未設定時は https://minatopi.github.io/ を許可します。以前の localhost 設定が残っている場合はダッシュボードで一度削除するか変更してください。複数の配信元はカンマ区切りで指定できます。ローカル開発時は .dev.vars に ALLOWED_ORIGINS=http://localhost:8080 と UPLOADTHING_TOKEN を設定します。

## 一括送信とエラー確認

選択件数にアプリ独自の上限はありません。最大4件を並行して送信し、失敗したファイルがあっても続行します。1件1バイト〜1 GiB、全形式を受け付けます。UploadThing側の制限や契約容量も適用されます。内容検査や累計制限はありません。共有には公開読み取り可能なアプリを使ってください。

Cloudflare の fileuploadsite の本番環境を確認してください。TOKEN_MISSING は UPLOADTHING_TOKEN が未設定、TOKEN_INVALID は形式不正です。sk_ から始まるAPIキー単体では署名に必要なアプリIDやリージョンが不足します。UploadThing の v7 トークン全体を Secret に設定してください。SIGN_FAILED は署名生成時の失敗です。秘密や署名URLはログに出力しません。

node client.test.js で一括送信の動作を模擬テストできます。
