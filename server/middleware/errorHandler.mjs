import { sendProblem } from '../../packages/api-contracts/problemDetails.mjs';

export function jsonErrorHandler(err, req, res, next) {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    sendProblem(req, res, {
      status: 413,
      title: 'Payload Too Large',
      detail: 'Submission payload is too large.',
    });
    return;
  }
  if (err && err instanceof SyntaxError && err.status === 400) {
    sendProblem(req, res, {
      status: 400,
      title: 'Malformed JSON',
      detail: 'Malformed JSON payload.',
    });
    return;
  }
  next(err);
}
