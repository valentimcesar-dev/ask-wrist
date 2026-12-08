// Startup file. Use this as the "Application startup file" in cPanel's
// "Setup Node.js App" (Phusion Passenger loads startup files with require(),
// so this CommonJS wrapper loads the ES-module server with import()).
import("./server.js").then((m) => m.start()).catch((e) => {
  console.error(e);
  process.exit(1);
});
