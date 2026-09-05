# UA Switcher

ブラウザのUser-Agentおよび画面サイズを擬似的に変更し、ウェブサイト側にモバイル端末として認識させるChrome拡張機能です。

## 1. 機能詳細

### 1.1 HTTPヘッダーの変更
`declarativeNetRequest` APIを用い、以下のリクエストヘッダーに含まれるUser-Agentを書き換えます。
- メインフレームおよびサブフレーム
- 各種リソース（スクリプト、画像、XHR、WebSocket等）

### 1.2 JavaScript APIの擬似化
`MAIN` ワールドへのスクリプト注入により、以下のプロパティを上書きし、JavaScriptによるデバイス判定を回避します。
- `navigator.userAgent`
- `navigator.platform`
- `navigator.maxTouchPoints` 等

### 1.3 画面サイズの擬似化
以下の値を書き換え、ビューポートサイズを変更します。
- `window.innerWidth` / `window.innerHeight`
- `screen.width` / `screen.height`
- `visualViewport`

### 1.4 子タブへの設定継承
UA偽装が有効なタブからリンクを開いて新しいタブを作成した場合、その設定を自動的に継承します。

### 1.5 タブ単位の制御
- タブごとに偽装の有効/無効を切り替え可能です。
- 偽装有効時は、拡張機能アイコンに「UA」バッジが表示されます。

### 1.6 設定のカスタマイズと操作
- **設定変更**: 任意のUser-Agent文字列および画面サイズ（幅・高さ）を設定可能です。
- **サイドパネル**: 拡張機能アイコンの右クリックメニュー等からサイドパネルを開き、設定の変更および保存を行います。

### 1.7 デバッグ表示
画面上に現在の偽装UAとサイズを表示するオーバーレイ機能を搭載しています。

## 2. 技術仕様

- **Manifest Version**: 3
- **使用API**: 
  - `declarativeNetRequest` (Session Rules)
  - `scripting` (MAIN world injection)
  - `storage.sync`
  - `sidePanel`
  - `webNavigation`

## 3. 開発プロセスと設計意図

### 3.1 使用スキルと技術選定
- **chrome-extensions**: Manifest V3に準拠して設計。特に、静的なルールではなく動的なセッションルール（`declarativeNetRequest.updateSessionRules`）を採用することで、タブ単位の独立したUA制御を実現。
- **modern-web-guidance**: `navigator.userAgentData` などの最新APIへの対応および、`visualViewport` を含む画面サイズ偽装の整合性を確保し、検知されにくい実装を追求。

### 3.2 実装フェーズと設計上のポイント
1. **ネットワーク層の制御 (DNR)**:
   - **意図**: Manifest V3の標準である `declarativeNetRequest` を採用。タブIDをルールIDとして管理することで、メモリ消費を抑えつつ確実な状態管理を実現。
2. **実行環境の介入 (Main World Injection)**:
   - **意図**: Content Scripts（Isolated World）では `navigator` オブジェクトを直接書き換えられないため、`scripting.executeScript` の `world: "MAIN"` を使用。ページ上のJSが参照するオブジェクトを直接上書きし、偽装の精度を向上。
3. **状態の永続化とUI統合**:
   - **意図**: `chrome.storage.sync` を採用し、設定をデバイス間で同期。`sidePanel` APIにより、閲覧画面を遮ることなく設定変更が可能なUIを構築。
4. **UXの整合性確保 (継承処理)**:
   - **意図**: `chrome.tabs.onCreated` で親タブの状態を判定し、子タブへルールをコピー。ユーザーが手動で再設定する手間を排除し、一貫したモバイル体験を提供。

### 3.3 保守上の注意点
- **APIの依存関係**: UA偽装は `declarativeNetRequest` (ヘッダー) と `scripting` (JS API) の両輪で動作している。一方のみを変更すると、サイト側で不整合（例：ヘッダーはiPhoneだがJSはWindows）として検知される可能性がある。
- **注入タイミング**: `webNavigation.onCommitted` を利用して最速で注入している。注入タイミングを変更すると、初期ロード時のJS判定に失敗する可能性があるため注意が必要。
