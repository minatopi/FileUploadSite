# FileUploadSite

ブラウザでファイルを選び、アップロード用の Secret Key を入力します。Worker は認証後に5分間有効な署名付きURLを発行します。ブラウザは UploadThing に直接 PUT し、共有URLを表示します。

## 初期設定

1. Node.js 24 で npm ci を実行し、node worker.test.js で動作を確認します。
2. npx wrangler login でログインします。
3. npx wrangler secret put UPLOADTHING_TOKEN で UploadThing の v7 トークンを登録します。登録済みなら省略できます。ブラウザには入力しないでください。
4. npx wrangler secret put SECRET_KEY で自分で決めたアップロード専用の合言葉を登録します。空白を含まない半角英数字・記号で、十分に長いランダムな値を使ってください。生成例は次のとおりです。

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

5. npx wrangler deploy で公開し、index.html の const worker を表示された HTTPS の絶対URLに変更します。HTMLは GitHub Pages の任意の階層に配置できます。

## 設定の保持

wrangler.toml の keep_vars を有効にし、変数の値は Cloudflare 側で管理します。ALLOWED_ORIGINS の未設定時は https://minatopi.github.io/ を許可します。以前の localhost 設定が残っている場合はダッシュボードで一度削除するか変更してください。複数の配信元はカンマ区切りで指定できます。ローカル開発時は .dev.vars に ALLOWED_ORIGINS=http://localhost:8080 と上記2つの秘密を設定します。

SECRET_KEY を設定すると共有キー認証が優先されます。未設定の場合のみ従来の USER_TOKENS による個別認証を使います。

1件につき1〜8388608バイトのJPEG、PNG、WebP、PDFを許可します。検査対象は申告された情報のみです。内容検査や累計制限はありません。共有リンクには公開読み取り可能なアプリを使ってください。
