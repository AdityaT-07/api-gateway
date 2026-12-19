// =============================================================================
// server.js — HTTP Server Entry Point
// =============================================================================
//
// WHAT: This file starts the HTTP server on a configured port.
//
// WHY:  This is the file you run with `node src/server.js`. It imports the
//       Express app from app.js and tells it to listen for connections.
//       Separating this from app.js allows the app to be imported in tests
//       without actually starting a server.
//
// HOW:  app.listen() creates an HTTP server (using Node's built-in http module
//       under the hood) and binds it to the specified port. The callback
//       runs once the server is ready to accept connections.
//
// ALTERNATIVES:
//   - Use the http module directly: `http.createServer(app).listen(port)`.
//     app.listen() is a shortcut that does exactly this.
//   - Use environment variable for port (we do this with a fallback).
//
// INTERVIEW:
//   Q: What does "listening on port 6000" mean?
//   A: The OS reserves port 6000 for this process. When a TCP connection
//      arrives at localhost:6000, the OS routes it to our Node.js process.
//      Only one process can bind to a given port at a time.
// =============================================================================

const app = require('./app');

// Port configuration
// WHAT: Read the port from environment variable, fall back to 6000.
// WHY:  Environment variables let us change configuration without modifying code.
//       Different environments (dev, staging, production) may use different ports.
//       The default of 6000 matches our project spec (gateway on 3000, backend
//       on 4000, demo-api on 6000).
// INTERVIEW: "Why use environment variables for port configuration?"
//            Answer: Separation of configuration from code. Follows the
//            Twelve-Factor App methodology. Lets you deploy the same code
//            to different environments with different configs.
const PORT = process.env.PORT || 6000;

app.listen(PORT, () => {
  console.log(`
  ============================================
    Demo API Server
    Status:  Running
    Port:    ${PORT}
    URL:     http://localhost:${PORT}
    Health:  http://localhost:${PORT}/health
  ============================================
  `);
});
