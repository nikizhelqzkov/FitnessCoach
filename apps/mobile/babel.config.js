module.exports = {
  presets: ['module:@react-native/babel-preset'],
  // zod v4 ships `export * as ns from` which the RN preset leaves untransformed.
  plugins: ['@babel/plugin-transform-export-namespace-from'],
};
