// Errores en formato RFC 9457 (Problem Details), AD-7.
import { STATUS_CODES } from 'node:http';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** Error que el manejador central traduce a application/problem+json. */
export class ProblemError extends Error {
  /**
   * @param {number} status
   * @param {string} [detail]
   * @param {{field: string, message: string}[]} [errors]
   */
  constructor(status, detail, errors) {
    super(detail ?? STATUS_CODES[status] ?? 'Error');
    this.status = status;
    this.detail = detail;
    this.errors = errors;
  }
}

/** Arma el cuerpo Problem Details. */
export function problemBody(status, { detail, errors, instance } = {}) {
  const body = {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
  };
  if (detail) body.detail = detail;
  if (instance) body.instance = instance;
  if (errors?.length) body.errors = errors;
  return body;
}

/** Responde un Problem Details. */
export function sendProblem(res, status, opts = {}) {
  res.status(status).type(PROBLEM_CONTENT_TYPE).send(JSON.stringify(problemBody(status, opts)));
}
