// Only the dynamic document has a nonce. The editor uses inline CSS for the canvas and gestures.
export function contentPolicy(nonce=''){
 const dev=process.env.NODE_ENV!=='production'
 return [
  "default-src 'self'", "style-src 'self' 'unsafe-inline'",
  "script-src 'self'"+(nonce?" 'nonce-"+nonce+"' 'strict-dynamic'":"")+(dev?" 'unsafe-eval'":""),
  "script-src-attr 'none'", "img-src 'self' data: blob:", "worker-src 'self' blob:", "font-src 'self'",
  "connect-src 'self'"+(dev?" ws://localhost:* ws://127.0.0.1:*":""),
  "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'"
 ].join('; ')
}
