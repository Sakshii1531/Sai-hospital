// Conventional Commits: <type>(<scope>): <subject>
// e.g. feat(backend): add appointment module
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [1, 'always', ['frontend', 'backend', 'ci', 'deps', 'docs', 'repo']],
  },
};
