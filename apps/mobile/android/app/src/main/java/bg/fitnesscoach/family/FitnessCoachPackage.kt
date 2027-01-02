package bg.fitnesscoach.family

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager

class FitnessCoachPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    when (name) {
      SecureKeyModule.NAME -> SecureKeyModule(reactContext)
      SessionSupportModule.NAME -> SessionSupportModule(reactContext)
      PdfModule.NAME -> PdfModule(reactContext)
      BackupCryptoModule.NAME -> BackupCryptoModule(reactContext)
      FilesModule.NAME -> FilesModule(reactContext)
      SessionEngineModule.NAME -> SessionEngineModule(reactContext)
      WearBridgeModule.NAME -> WearBridgeModule(reactContext)
      HealthStoreModule.NAME -> HealthStoreModule(reactContext)
      MusicModule.NAME -> MusicModule(reactContext)
      DisplayModule.NAME -> DisplayModule(reactContext)
      else -> null
    }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    listOf(
      SecureKeyModule.NAME,
      SessionSupportModule.NAME,
      PdfModule.NAME,
      BackupCryptoModule.NAME,
      FilesModule.NAME,
      SessionEngineModule.NAME,
      WearBridgeModule.NAME,
      HealthStoreModule.NAME,
      MusicModule.NAME,
      DisplayModule.NAME,
    ).associateWith { name -> ReactModuleInfo(name, name, false, false, false, true) }
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(FcVideoViewManager())
}
