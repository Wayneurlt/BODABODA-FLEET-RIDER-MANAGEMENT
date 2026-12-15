import { reactive, ref } from 'vue';
import type { z } from 'zod';
import { ApiError } from '../utils/api-error';

/**
 * Form state validated by the same Zod schema the API uses.
 * `submit(handler)` validates client-side, then maps server field errors back onto fields.
 */
export function useForm<S extends z.ZodType>(schema: S, initial: Partial<z.input<S>> & Record<string, unknown>) {
  const values = reactive({ ...initial }) as Record<string, any> & Partial<z.input<S>>;
  const errors = reactive<Record<string, string>>({});
  const submitting = ref(false);
  const toast = useToast();

  function clearErrors() {
    for (const k of Object.keys(errors)) delete errors[k];
  }

  function validate(): z.output<S> | null {
    clearErrors();
    const res = schema.safeParse(values);
    if (res.success) return res.data;
    for (const issue of res.error.issues) {
      const key = issue.path.join('.') || '_form';
      if (!errors[key]) errors[key] = issue.message;
    }
    return null;
  }

  async function submit<R>(handler: (data: z.output<S>) => Promise<R>, opts: { toastOnError?: boolean } = {}): Promise<R | undefined> {
    const data = validate();
    if (!data) return undefined;
    submitting.value = true;
    try {
      return await handler(data);
    } catch (err) {
      const e = ApiError.from(err);
      const fields = e.fields;
      if (e.code === 'VALIDATION_FAILED' && Object.keys(fields).length) {
        Object.assign(errors, fields);
      } else {
        errors._form = e.message;
        if (opts.toastOnError !== false) toast.error(e.message);
      }
      return undefined;
    } finally {
      submitting.value = false;
    }
  }

  function reset(next: Partial<z.input<S>> & Record<string, unknown> = initial) {
    for (const k of Object.keys(values)) delete values[k];
    Object.assign(values, next);
    clearErrors();
  }

  return { values, errors, submitting, validate, submit, reset, clearErrors };
}
