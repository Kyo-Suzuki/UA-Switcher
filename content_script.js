// content_script.js
// このスクリプトは document_start で実行され、
// ページ内のJSが動く前に background.js に注入をリクエストする。

(async () => {
  try {
    // background.js にメッセージを送り、このタブがiPhoneモードであるか確認し、
    // そうであれば即座に注入を実行してもらう。
    const response = await chrome.runtime.sendMessage({
      type: "REQUEST_UA_INJECTION",
      tabId: (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id
    });
    
    // background.js 側で注入処理が行われるため、ここではリクエストのみ。
  } catch (e) {
    // SWが起動していない場合などのエラーは無視
  }
})();
