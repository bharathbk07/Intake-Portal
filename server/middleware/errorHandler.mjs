export function jsonErrorHandler(err, _req, res, next) {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    res.status(413).json({ error: 'Submission payload is too large.' });
    return;
  }
  if (err && err instanceof SyntaxError && err.status === 400) {
    res.status(400).json({ error: 'Malformed JSON payload.' });
    return;
  }
  next(err);
}
