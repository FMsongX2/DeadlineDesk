// An error that maps directly to an HTTP response. Route handlers throw it; the error handler in app.js sends it.
class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

// Express 4 does not catch rejected promises from async handlers; this forwards them to the error handler.
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

module.exports = { HttpError, asyncHandler };
