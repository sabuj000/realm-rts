/**
 * ESLint configuration.
 *
 * Besides the standard TypeScript rules, it keeps `src/sim/` pure: the game
 * rules must not depend on the renderer or on anything that differs between
 * runs (wall-clock time, unseeded randomness), so battles stay reproducible.
 */
import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.superpowers'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'phaser', message: 'src/sim must not depend on the renderer.' }] }],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/sim must not use browser APIs.' },
        { name: 'document', message: 'src/sim must not use browser APIs.' },
        { name: 'Date', message: 'Use ticks, not wall-clock time, in src/sim.' },
      ],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use the seeded Rng from src/sim/rng.ts.' }],
    },
  },
)
