// @ts-check
import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', 'packages/**', 'tools/**', 'bench/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': 'error',
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Every visible text comes from src/messages.ts (tr + en). JSX may not carry literal text.
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXText[value=/[^\\s:.,;()\\-–—/|·•]/]',
          message: 'Görünen metin messages.ts içinden gelmeli / use a label from messages.ts.',
        },
        {
          selector: 'JSXExpressionContainer > Literal[value=/\\S/]',
          message: 'Görünen metin messages.ts içinden gelmeli / use a label from messages.ts.',
        },
        {
          selector:
            'JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/[^\\s:.,;()\\-–—/|·•]/]',
          message: 'Görünen metin messages.ts içinden gelmeli / use a label from messages.ts.',
        },
        {
          selector:
            'JSXAttribute[name.name=/^(title|alt|placeholder|label|aria-label|aria-description)$/] > Literal',
          message: 'Görünen metin messages.ts içinden gelmeli / use a label from messages.ts.',
        },
      ],
    },
  },
)
