export interface ErrorLike {
  readonly name?: string
  readonly message?: string
  readonly code?: string
  readonly stack?: string
}

function stringField(value: object, key: keyof ErrorLike): string | undefined {
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'string' ? field : undefined
}

/** Lee los campos habituales de un error desconocido (Error, PostgrestError, objetos sueltos) sin usar any. */
export function asErrorLike(error: unknown): ErrorLike {
  if (typeof error !== 'object' || error === null) return { message: typeof error === 'string' ? error : undefined }
  return {
    name: stringField(error, 'name'),
    message: stringField(error, 'message'),
    code: stringField(error, 'code'),
    stack: stringField(error, 'stack'),
  }
}
