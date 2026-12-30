import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // Draait niet in de browser maar in de app Scriptable op een iPhone
    files: ['**/*.scriptable.js'],
    languageOptions: {
      globals: Object.fromEntries(
        ['Alert', 'Color', 'Device', 'DrawContext', 'FileManager', 'Font', 'ListWidget', 'Photos', 'Point', 'Request', 'Script', 'Size', 'args', 'config'].map((naam) => [naam, 'readonly']),
      ),
    },
  },
])
