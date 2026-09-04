// ua_injector.js
// このスクリプトは ISOLATED ワールドで document_start に実行される。
// background.js に問い合わせて、このタブがiPhoneモードであれば MAIN ワールドへの注入を依頼する。

(async () => {
  try {
    // background.js に注入リクエストを送信
    await chrome.runtime.sendMessage({
      type: "REQUEST_UA_INJECTION"
    });
  } catch (e) {
    // SWが起動していない場合などのエラーは無視
  }
})();
