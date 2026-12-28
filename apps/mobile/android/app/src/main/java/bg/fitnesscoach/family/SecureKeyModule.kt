package bg.fitnesscoach.family

import bg.fitnesscoach.family.specs.NativeSecureKeySpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

class SecureKeyModule(context: ReactApplicationContext) : NativeSecureKeySpec(context) {
  private val store = DatabaseKeyStore(context)

  override fun getName(): String = NAME

  override fun getOrCreateDatabaseKey(promise: Promise) {
    try {
      promise.resolve(store.getOrCreate())
    } catch (e: Exception) {
      promise.reject("E_DB_KEY", "Database key is unavailable", e)
    }
  }

  override fun deleteDatabaseKey(promise: Promise) {
    try {
      store.delete()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_DB_KEY", "Database key could not be deleted", e)
    }
  }

  companion object {
    const val NAME = "FcSecureKey"
  }
}
