export function notFound(req, res) { res.status(404).json({ message: 'Endpoint not found.', code: 'NOT_FOUND' }); }
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = Number(error.status) || 500;
  let code = error.code || 'REQUEST_FAILED';
  if (error.name === 'ValidationError' || error.name === 'CastError') { status = 400; code = 'VALIDATION_ERROR'; }
  if (error.code === 11000) { status = 409; code = 'DUPLICATE_RECORD'; }
  if (status >= 500) console.error('[API]', code, error.name || 'ERROR');
  res.status(status).json({ message: status >= 500 ? 'The server could not complete the request. Please try again.' : error.message, code });
}
