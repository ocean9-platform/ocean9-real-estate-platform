import type { Role } from "../config/constants.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by the authenticate middleware. */
      user?: { id: number; role: Role; name: string; cityId: number | null; tier: string };
      requestId?: string;
    }
  }
}

export {};
