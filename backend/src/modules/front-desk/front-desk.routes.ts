import { Router, type Request, type Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, currentUser, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { frontDeskService } from './front-desk.service.js';
import {
  deskPatientQuerySchema,
  deskPaymentSchema,
  deskQuerySchema,
  deskQuoteQuerySchema,
  deskTodayQuerySchema,
  walkInSchema,
  type DeskPaymentInput,
  type DeskQuoteQuery,
  type WalkInInput,
} from './front-desk.validators.js';

/**
 * Everything the reception can do, and all it can do: its role holds only `front_desk.use`, which
 * no other route accepts. Every handler works within the account's own branch.
 */
export const frontDeskRouter = Router();
frontDeskRouter.use(authenticate, requirePermission('front_desk.use'));

const id = (req: Request) => String(req.params.id);
const branchOf = (req: Request) =>
  frontDeskService.branchFor(currentUser(req), req.query.branchId as string | undefined);
const onVisit = validate({ params: idParamsSchema, query: deskQuerySchema });

frontDeskRouter.get(
  '/today',
  validate({ query: deskTodayQuerySchema }),
  async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await frontDeskService.today(await branchOf(req), req.query.search as string | undefined),
    );
  },
);
frontDeskRouter.get('/doctors', validate({ query: deskQuerySchema }), async (req: Request, res: Response) => {
  sendSuccess(res, await frontDeskService.doctors((await branchOf(req)).id));
});
frontDeskRouter.get(
  '/patient',
  validate({ query: deskPatientQuerySchema }),
  async (req: Request, res: Response) => {
    await branchOf(req);
    sendSuccess(res, await frontDeskService.patient(String(req.query.mobile)));
  },
);
frontDeskRouter.get(
  '/quote',
  validate({ query: deskQuoteQuerySchema }),
  async (req: Request, res: Response) => {
    const query = req.query as unknown as DeskQuoteQuery;
    sendSuccess(res, await frontDeskService.quote((await branchOf(req)).id, query, currentUser(req)));
  },
);
frontDeskRouter.post(
  '/walk-ins',
  validate({ query: deskQuerySchema, body: walkInSchema }),
  async (req: Request, res: Response) => {
    const visit = await frontDeskService.walkIn(
      (await branchOf(req)).id,
      req.body as WalkInInput,
      currentUser(req),
    );
    sendSuccess(res, visit, { status: 201 });
  },
);
frontDeskRouter.post('/visits/:id/check-in', onVisit, async (req: Request, res: Response) => {
  sendSuccess(res, await frontDeskService.checkIn((await branchOf(req)).id, id(req)));
});
frontDeskRouter.post('/visits/:id/undo-check-in', onVisit, async (req: Request, res: Response) => {
  sendSuccess(res, await frontDeskService.undoCheckIn((await branchOf(req)).id, id(req)));
});
frontDeskRouter.post(
  '/visits/:id/payment',
  validate({ params: idParamsSchema, query: deskQuerySchema, body: deskPaymentSchema }),
  async (req: Request, res: Response) => {
    const { id: branchId } = await branchOf(req);
    sendSuccess(
      res,
      await frontDeskService.pay(branchId, id(req), req.body as DeskPaymentInput, currentUser(req)),
    );
  },
);
frontDeskRouter.get('/visits/:id/invoice.pdf', onVisit, async (req: Request, res: Response) => {
  const { fileName, pdf } = await frontDeskService.invoice(
    (await branchOf(req)).id,
    id(req),
    currentUser(req),
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
});
