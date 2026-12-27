package bg.fitnesscoach.family

import bg.fitnesscoach.family.specs.NativeSecureKeySpec
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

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

class FitnessCoachPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    when (name) {
      SecureKeyModule.NAME -> SecureKeyModule(reactContext)
      SessionSupportModule.NAME -> SessionSupportModule(reactContext)
      else -> null
    }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    listOf(SecureKeyModule.NAME, SessionSupportModule.NAME).associateWith { name ->
      ReactModuleInfo(name, name, false, false, false, true)
    }
  }
}
