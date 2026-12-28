import { codegenNativeComponent, type CodegenTypes, type HostComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  /** File name inside the bundled `video/` assets folder. */
  asset: string;
  paused?: CodegenTypes.WithDefault<boolean, false>;
}

export default codegenNativeComponent<NativeProps>('FcVideoView') as HostComponent<NativeProps>;
