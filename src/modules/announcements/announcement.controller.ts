import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response';
import { resolveStylistId } from '../stylist/public.service';
import * as service from './announcement.service';

const ownerId = (req: Request): string => req.user!.id;

export async function list(req: Request, res: Response): Promise<void> {
  const result = await service.listOwner(ownerId(req), req.query.status as string | undefined);
  sendSuccess(res, result);
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.getOwner(ownerId(req), req.params.id) });
}

export async function create(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.create(ownerId(req), req.body) }, 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.update(ownerId(req), req.params.id, req.body) });
}

export async function pin(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.setPin(ownerId(req), req.params.id, req.body.pin) });
}

export async function turnOff(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.turnOff(ownerId(req), req.params.id) });
}

export async function duplicate(req: Request, res: Response): Promise<void> {
  sendSuccess(res, { announcement: await service.duplicate(ownerId(req), req.params.id) }, 201);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await service.remove(ownerId(req), req.params.id);
  sendSuccess(res, { deleted: true });
}

export async function publicList(req: Request, res: Response): Promise<void> {
  const stylistId = await resolveStylistId(req.params.id);
  sendSuccess(res, await service.listPublic(stylistId));
}
