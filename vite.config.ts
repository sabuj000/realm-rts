/**
 * Vite build and Vitest test configuration.
 *
 * `base` matches the GitHub Pages address (https://<user>.github.io/realm-rts/);
 * without it the built page would request its scripts from the site root and load blank.
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/realm-rts/',
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
