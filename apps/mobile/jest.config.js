module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-svg|react-native-screens|react-native-safe-area-context|@fc)/)',
  ],
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Full app flows render many screens; keep them green on a busy machine (e.g. while AI clips render).
  testTimeout: 60000,
};
