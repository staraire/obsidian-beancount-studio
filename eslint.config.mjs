// Mirrors the Obsidian community plugin scanner (review bot) configuration.
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  ...obsidianmd.configs.recommended,

  {
    files: ["**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx}"],
    rules: {
      // Security & mobile compatibility — keep as errors
      "no-eval": "error",
      "no-unsanitized/method": "error",
      "no-unsanitized/property": "error",
      "obsidianmd/regex-lookbehind": "error",
      "obsidianmd/no-forbidden-elements": "error",

      // Covered by TypeScript or too noisy (off in the scanner)
      "no-undef": "off",
      "import/no-unresolved": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "@typescript-eslint/no-base-to-string": "off",

      // Keep UI copy flexible for bilingual EN/ZH strings
      "obsidianmd/ui/sentence-case": "off",
    },
  },

  {
    files: ["**/*.{js,cjs,mjs,jsx}"],
    rules: { "no-implied-eval": "error" },
  },
  {
    files: ["**/*.{ts,cts,mts,tsx}"],
    rules: { "@typescript-eslint/no-implied-eval": "error" },
  },

  globalIgnores([
    "dist",
    "node_modules",
    "docs",
    "tests",
    "main.js",
    "manifest.json",
    "versions.json",
    "package.json",
    "package-lock.json",
    "LICENSE",
    "**/*.mjs",
    "**/*.cjs",
    "**/*.test.*",
  ]),
]);
