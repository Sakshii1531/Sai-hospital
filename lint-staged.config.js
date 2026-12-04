// Runs on `git commit` for staged files only.
export default {
  '*.{ts,tsx,js,json,md,yml,yaml,css,html}': 'prettier --write',
  // Each app lints with its own config; a function makes it run once, not per file.
  'frontend/**/*.{ts,tsx}': () => 'npm --prefix frontend run lint',
  'backend/**/*.ts': () => 'npm --prefix backend run lint',
};
