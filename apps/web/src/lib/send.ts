/** Asks the API from the browser. Rejects with a message that can be shown to people. */
export async function send<T = void>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: FormData | object,
): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/v1/${path}`, {
      method,
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
      ...(body === undefined || isForm ? {} : { headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    throw new Error('No connection. Please check your internet and try again.');
  }
  const text = await response.text();
  if (!response.ok) throw new Error(errorMessage(response.status, text));
  return (text === '' ? undefined : JSON.parse(text)) as T;
}

/** The API explains refusals in "message". Anything else gets a plain sentence. */
export function errorMessage(status: number, text: string): string {
  if (status < 500) {
    try {
      const { message } = JSON.parse(text) as { message?: unknown };
      if (typeof message === 'string') return message;
      if (Array.isArray(message)) return message.map(String).join('. ');
    } catch {
      // Not JSON: an answer from a proxy in between.
    }
  }
  return 'Something went wrong on the server. Nothing was saved. Please try again.';
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
