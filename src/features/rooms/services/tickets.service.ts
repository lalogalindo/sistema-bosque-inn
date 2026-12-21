import { ticketsApi } from '../api/tickets.client';

export const createTicket = ticketsApi.create;
export const getTicketByFolio = ticketsApi.getByFolio;
export const getTicketForPrint = ticketsApi.getForPrint;
export const getActiveTicketForRoom = ticketsApi.getActiveByRoom;
export const getExtrasForFolio = ticketsApi.getExtras;
export const logReprint = ticketsApi.reprint;

export const extendTimeForRoom = (args: {
  roomId: string;
  minutesToAdd: number;
  expectedSessionId?: string;
  expectedFolio?: string;
  idempotencyKey?: string;
}) =>
  ticketsApi.extendTime(args.roomId, args.minutesToAdd, {
    expectedSessionId: args.expectedSessionId,
    expectedFolio: args.expectedFolio,
    idempotencyKey: args.idempotencyKey,
  });

export const sellGeneralExtraForRoom = (args: {
  roomId: string;
  description: string;
  amount: number;
  expectedSessionId?: string;
  expectedFolio?: string;
  idempotencyKey?: string;
}) =>
  ticketsApi.saleOpen(args.roomId, args.description, args.amount, {
    expectedSessionId: args.expectedSessionId,
    expectedFolio: args.expectedFolio,
    idempotencyKey: args.idempotencyKey,
  });

export const saveVehicleForRoom = (args: {
  roomId: string;
  plate: string;
  photoDataUrl: string;
  expectedSessionId?: string;
  expectedFolio?: string;
}) =>
  ticketsApi.saveVehicle(args.roomId, args.plate, args.photoDataUrl, {
    expectedSessionId: args.expectedSessionId,
    expectedFolio: args.expectedFolio,
  });
