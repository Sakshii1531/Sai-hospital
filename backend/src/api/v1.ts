import { Router } from 'express';

import { authRouter } from '../modules/auth/index.js';
import { userRouter } from '../modules/users/index.js';

/** Version 1 of the public API. Breaking changes go into a new `v2.ts` router. */
export const v1Router = Router();

v1Router.use('/auth', authRouter);
v1Router.use('/users', userRouter);
