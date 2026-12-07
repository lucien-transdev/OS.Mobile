module.exports = {
  testEnvironment: "node",        // pas besoin de navigateur : on teste de la logique pure
  roots: ["<rootDir>/tests"],     // Jest cherche les tests dans le dossier tests/
  transform: {
    // tous les fichiers .ts / .tsx passent par ts-jest
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        // réglages TypeScript propres aux tests, indépendants de ceux du PCF
        tsconfig: {
          module: "commonjs",
          esModuleInterop: true,
          resolveJsonModule: true,   // validation.ts importe un fichier .json
          types: ["jest"],
        },
      },
    ],
  },
};