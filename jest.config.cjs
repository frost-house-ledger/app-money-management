module.exports = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.cjs'],
  transform: {
    '^.+\\.jsx?$': 'babel-jest',
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '\\.(png|jpe?g|gif|svg)$': '<rootDir>/test/fileMock.cjs',
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy'
  },
};
