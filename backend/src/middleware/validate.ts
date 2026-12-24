import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodTypeAny, type z } from "zod";

/** Middleware 6: validates body / query against a zod schema and replaces them with the parsed value. */
export function validate<B extends ZodTypeAny>(schema: B, source: "body" | "query" = "body"): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      res.status(400).json({
        error: "Please check the highlighted fields",
        fields: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
      });
      return;
    }
    (req as any)[source] = parsed.data as z.infer<B>;
    next();
  };
}

export { ZodError };
