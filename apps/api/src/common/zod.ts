import { createParamDecorator, ExecutionContext, HttpStatus } from '@nestjs/common';
import type { z } from 'zod';
import { fieldErrors } from '@bodamanager/validation';
import { AppException } from './errors';

export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const fields = fieldErrors(result.error);
    const first = Object.values(fields)[0] ?? 'Invalid request';
    throw new AppException('VALIDATION_FAILED', first, HttpStatus.BAD_REQUEST, { fields });
  }
  return result.data;
}

/**
 * The schema travels wrapped in a plain object: Nest treats any decorator argument with a
 * `transform` method as a pipe (and drops it as data), and every Zod schema has `.transform`.
 */
interface SchemaRef {
  schema: z.ZodTypeAny;
}

const BodyParam = createParamDecorator((ref: SchemaRef, ctx: ExecutionContext) => parseOrThrow(ref.schema, ctx.switchToHttp().getRequest().body));
const QueryParam = createParamDecorator((ref: SchemaRef, ctx: ExecutionContext) => parseOrThrow(ref.schema, ctx.switchToHttp().getRequest().query));

/** Validate the request body with a shared Zod schema: `@ZBody(createRiderSchema) body: z.output<typeof createRiderSchema>` */
export const ZBody = (schema: z.ZodTypeAny): ParameterDecorator => BodyParam({ schema });

/** Validate the query string with a shared Zod schema. */
export const ZQuery = (schema: z.ZodTypeAny): ParameterDecorator => QueryParam({ schema });
