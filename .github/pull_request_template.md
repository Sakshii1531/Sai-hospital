## What & why

<!-- What does this change and why is it needed? Link the issue/ticket. -->

## How to test

<!-- Steps a reviewer can follow. -->

## Checklist

- [ ] Title follows Conventional Commits (`feat(backend): ...`)
- [ ] Tests added/updated for the change
- [ ] API changed? `npm run openapi:export` (backend) and `npm run api:types` (frontend) committed
- [ ] New env variables added to `.env.example` and the deployment environments
- [ ] No secrets, credentials or patient data in code, logs or fixtures
