"""Serve the Equipment Placement Planner on this Mac."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ASSETS = Path(__file__).resolve().parent / "dashboard"
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css",
         ".js": "text/javascript", ".svg": "image/svg+xml",
         ".woff2": "font/woff2", ".txt": "text/plain"}


class Dashboard(BaseHTTPRequestHandler):
    def send_content(self, status, kind, content):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(content)

    def do_GET(self):
        path = urlsplit(self.path).path
        # Only expose dashboard assets. Never serve a project directory listing.
        name = "index.html" if path == "/" else path[1:]
        asset = ASSETS / name
        if name == asset.name and asset.suffix in TYPES and asset.is_file() and not asset.is_symlink():
            self.send_content(200, TYPES[asset.suffix], asset.read_bytes())
        else:
            self.send_error(404)

    do_HEAD = do_GET


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4177)
    parser.add_argument("--open", action="store_true", help="Open the dashboard in your browser")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Dashboard) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Equipment Placement Planner is running at {url}   Press Control-C to stop.", flush=True)
        if args.open:
            import webbrowser
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
