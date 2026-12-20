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

## MP3と削除機能

.mp3 は audio/mpeg、inline で送信します。音声変換は行いません。その他の形式も引き続き送信できます。

wrangler.toml の FILES バインディングと v1 マイグレーションを含めて npx wrangler deploy してください。SQLite ベースの Durable Objects を利用します。追加のシークレットは不要です。Worker と HTML の両方を更新してください。

新規発行したファイルキーごとにキー、キーと接続元IPから作ったハッシュ、削除予定時刻を保存します。生のIPは保存しません。自動削除なしの場合は手動削除まで記録が残り、アップロードを中止した場合も署名時の記録が残ります。保存量やリクエスト数に応じて費用が発生する可能性があります。

送信結果の削除ボタン、または共有URLの入力で UploadThing のファイル本体を削除できます。更新前のファイルは対象外です。同じ公開IPの利用者はURLを知っていれば削除できます。IPが変わると手動削除できません。

期限はファイルごとの署名発行から1時間、1日、7日、30日、または期限なし（既定）です。Durable Object のアラームで削除し、APIエラー時は15分後に再試行します。削除処理の遅延やキャッシュにより、期限ちょうどのアクセス停止は保証されません。

## MP3の共有URL

更新後に発行する MP3 の共有URLは Worker の /audio/{key} です。公開読み取り可能な UploadThing の標準ホストから音声をストリーミングし、成功時に Content-Type: audio/mpeg と Content-Disposition: inline を返します。GET、HEAD、単一範囲の Range に対応します。期限切れ・削除済みは404になります。元のUploadThing直リンクのヘッダーは変わりません。音声の再生ごとに Worker と Durable Object が呼び出されます。
