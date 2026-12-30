package bg.fitnesscoach.family

import android.content.Context
import android.os.Handler
import android.os.Looper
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
  private class Pending(val webView: WebView, val promise: Promise)

  // PrintManager needs the WebView alive until the print adapter has been created. UI thread only.
  private var pending: Pending? = null
  private val main = Handler(Looper.getMainLooper())

  override fun getName(): String = NAME

  override fun print(html: String, jobName: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject(E_NO_ACTIVITY, "No foreground activity to print from")
      return
    }
    UiThreadUtil.runOnUiThread {
      // An older document that never finished loading must not block this one.
      fail(pending, "Replaced by a newer document")
      try {
        val webView = WebView(activity)
        webView.settings.apply {
          javaScriptEnabled = false
          allowFileAccess = false
          allowContentAccess = false
          blockNetworkLoads = true
        }
        val job = Pending(webView, promise)
        webView.webViewClient = object : WebViewClient() {
          override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

          override fun onPageFinished(view: WebView, url: String?) {
            if (pending !== job) return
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
        pending = job
        main.postDelayed({ if (pending === job) fail(job, "The document did not load in time") }, LOAD_TIMEOUT_MS)
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
      } catch (e: RuntimeException) {
        pending = null
        promise.reject(E_PRINT, "Printing could not start", e)
      }
    }
  }

  private fun fail(job: Pending?, reason: String) {
    if (job == null) return
    if (pending === job) pending = null
    job.webView.destroy()
    job.promise.reject(E_PRINT, reason)
  }

  companion object {
    const val NAME = "FcPdf"
    private const val LOAD_TIMEOUT_MS = 15_000L
    private const val E_NO_ACTIVITY = "E_NO_ACTIVITY"
    private const val E_PRINT = "E_PRINT"
  }
}
