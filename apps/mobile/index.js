/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { TvApp } from './src/tv';

AppRegistry.registerComponent(appName, () => App);
AppRegistry.registerComponent('FitnessCoachTv', () => TvApp);
