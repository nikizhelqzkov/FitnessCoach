package bg.fitnesscoach.family

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import bg.fitnesscoach.family.specs.NativePdfSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil

class PdfModule(context: ReactApplicationContext) : NativePdfSpec(context) {
  // PrintManager needs the WebView alive until the print adapter has been created.
  private var pending: WebView? = null

  override fun getName(): String = NAME

  override fun print(html: String, jobName: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject(E_NO_ACTIVITY, "No foreground activity to print from")
      return
    }
    UiThreadUtil.runOnUiThread {
      if (pending != null) {
        promise.reject(E_BUSY, "Another document is being prepared")
        return@runOnUiThread
      }
      try {
        val webView = WebView(activity)
        webView.settings.apply {
          javaScriptEnabled = false
          allowFileAccess = false
          allowContentAccess = false
          blockNetworkLoads = true
        }
        webView.webViewClient = object : WebViewClient() {
          override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

          override fun onPageFinished(view: WebView, url: String?) {
            if (pending !== view) return
            pending = null
            try {
              val printManager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
              val attributes = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()
              printManager.print(jobName, view.createPrintDocumentAdapter(jobName), attributes)
              promise.resolve(null)
            } catch (e: RuntimeException) {
              promise.reject(E_PRINT, "Printing could not start", e)
            }
          }
        }
        pending = webView
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
      } catch (e: RuntimeException) {
        pending = null
        promise.reject(E_PRINT, "Printing could not start", e)
      }
    }
  }

  companion object {
    const val NAME = "FcPdf"
    private const val E_NO_ACTIVITY = "E_NO_ACTIVITY"
    private const val E_BUSY = "E_BUSY"
    private const val E_PRINT = "E_PRINT"
  }
}
