// Runs the specs added for the brendi.uz internal module (branch ichki-modul).
// The repo's own jest.config.ts needs @nx/jest, which is not installed here:
//   npx jest -c jest.ichki.config.js
// Types are not checked by ts-jest here (the whole project would be loaded and
// run out of memory); check the specs with tsc instead, see knowledge/postiz.md.
module.exports = {
  rootDir: __dirname,
  testEnvironment: 'node',
  transform: {
    '^.+\\.(t|j)sx?$': [
      'ts-jest',
      { tsconfig: '<rootDir>/tsconfig.base.json', isolatedModules: true, diagnostics: false },
    ],
  },
  moduleNameMapper: {
    '^@gitroom/backend/(.*)$': '<rootDir>/apps/backend/src/$1',
    '^@gitroom/helpers/(.*)$': '<rootDir>/libraries/helpers/src/$1',
    '^@gitroom/nestjs-libraries/(.*)$':
      '<rootDir>/libraries/nestjs-libraries/src/$1',
  },
  testMatch: ['**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
};
