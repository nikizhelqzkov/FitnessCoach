package bg.fitnesscoach.family

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import bg.fitnesscoach.family.specs.NativeFilesSpec
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** Storage Access Framework: the user picks the place or the file, so no storage permission is needed. */
class FilesModule(context: ReactApplicationContext) : NativeFilesSpec(context), ActivityEventListener, LifecycleEventListener {
  private class PendingSave(val content: String, val promise: Promise)
  private class FileTooLargeException : IOException("File is larger than $MAX_BYTES bytes")

  // Touched only on the UI thread (launch, lifecycle callbacks and onActivityResult).
  private var pendingSave: PendingSave? = null
  private var pendingOpen: Promise? = null
  private var leftForPicker = false
  private val main = Handler(Looper.getMainLooper())
  private val io: ExecutorService = Executors.newSingleThreadExecutor()

  init {
    context.addActivityEventListener(this)
    context.addLifecycleEventListener(this)
  }

  override fun getName(): String = NAME

  override fun save(fileName: String, mime: String, content: String, promise: Promise) {
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(mime)
      .putExtra(Intent.EXTRA_TITLE, fileName)
    launch(intent, REQUEST_SAVE, promise) { pendingSave = PendingSave(content, promise) }
  }

  override fun open(mime: String, promise: Promise) {
    // Providers often report unknown extensions such as .fcbackup as octet-stream.
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType("*/*")
      .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(mime, OCTET_STREAM))
    launch(intent, REQUEST_OPEN, promise) { pendingOpen = promise }
  }

  private fun launch(intent: Intent, requestCode: Int, promise: Promise, remember: () -> Unit) {
    UiThreadUtil.runOnUiThread {
      val activity = reactApplicationContext.currentActivity
      if (activity == null) {
        promise.reject(E_NO_ACTIVITY, "No foreground activity")
        return@runOnUiThread
      }
      // A new request means the previous dialog is gone; its result was lost (e.g. the activity was recreated).
      cancelPending()
      try {
        remember()
        leftForPicker = false
        activity.startActivityForResult(intent, requestCode)
      } catch (e: ActivityNotFoundException) {
        pendingSave = null
        pendingOpen = null
        promise.reject(E_NO_PICKER, "No document picker on this device", e)
      }
    }
  }

  private fun cancelPending() {
    pendingSave?.promise?.resolve(false)
    pendingOpen?.resolve(null)
    pendingSave = null
    pendingOpen = null
  }

  override fun onHostPause() {
    if (pendingSave != null || pendingOpen != null) leftForPicker = true
  }

  // The result arrives before onResume; still pending a moment after coming back means it will never come.
  override fun onHostResume() {
    if (!leftForPicker) return
    leftForPicker = false
    main.postDelayed({ cancelPending() }, LOST_RESULT_GRACE_MS)
  }

  override fun onHostDestroy() = Unit

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    val uri = data?.data.takeIf { resultCode == Activity.RESULT_OK }
    when (requestCode) {
      REQUEST_SAVE -> pendingSave?.let { pending ->
        pendingSave = null
        if (uri == null) pending.promise.resolve(false) else io.execute { write(uri, pending) }
      }
      REQUEST_OPEN -> pendingOpen?.let { promise ->
        pendingOpen = null
        if (uri == null) promise.resolve(null) else io.execute { read(uri, promise) }
      }
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun write(uri: Uri, pending: PendingSave) {
    try {
      val stream = reactApplicationContext.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("No output stream")
      stream.use { it.write(pending.content.toByteArray(Charsets.UTF_8)) }
      pending.promise.resolve(true)
    } catch (e: IOException) {
      pending.promise.reject(E_WRITE, "The file could not be written", e)
    } catch (e: SecurityException) {
      pending.promise.reject(E_WRITE, "The file could not be written", e)
    }
  }

  private fun read(uri: Uri, promise: Promise) {
    try {
      val stream = reactApplicationContext.contentResolver.openInputStream(uri) ?: throw IOException("No input stream")
      val bytes = stream.use { readLimited(it) }
      promise.resolve(String(bytes, Charsets.UTF_8))
    } catch (e: FileTooLargeException) {
      promise.reject(E_TOO_LARGE, "The file is too large", e)
    } catch (e: IOException) {
      promise.reject(E_READ, "The file could not be read", e)
    } catch (e: SecurityException) {
      promise.reject(E_READ, "The file could not be read", e)
    }
  }

  private fun readLimited(input: InputStream): ByteArray {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(BUFFER_BYTES)
    var total = 0L
    while (true) {
      val n = input.read(buffer)
      if (n < 0) break
      total += n
      if (total > MAX_BYTES) throw FileTooLargeException()
      out.write(buffer, 0, n)
    }
    return out.toByteArray()
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    reactApplicationContext.removeLifecycleEventListener(this)
    main.removeCallbacksAndMessages(null)
    io.shutdown()
    super.invalidate()
  }

  companion object {
    const val NAME = "FcFiles"
    private const val REQUEST_SAVE = 0xFC01
    private const val REQUEST_OPEN = 0xFC02
    private const val LOST_RESULT_GRACE_MS = 1_500L
    private const val MAX_BYTES = 20L * 1024 * 1024
    private const val BUFFER_BYTES = 64 * 1024
    private const val OCTET_STREAM = "application/octet-stream"
    private const val E_NO_ACTIVITY = "E_NO_ACTIVITY"
    private const val E_NO_PICKER = "E_NO_PICKER"
    private const val E_WRITE = "E_FILE_WRITE"
    private const val E_READ = "E_FILE_READ"
    private const val E_TOO_LARGE = "E_FILE_TOO_LARGE"
  }
}
