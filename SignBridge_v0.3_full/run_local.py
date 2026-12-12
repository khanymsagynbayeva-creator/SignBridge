"""Minimal local server for SignBridge. No external Python packages needed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import webbrowser

ROOT = Path(__file__).resolve().parent
HOST, PORT = '127.0.0.1', 8765
if __name__ == '__main__':
    os.chdir(ROOT)
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    with ThreadingHTTPServer((HOST, PORT), handler) as server:
        url = f'http://{HOST}:{PORT}/index.html'
        print('SignBridge local demo:', url)
        print('Press Ctrl+C to stop. Camera frames are processed locally in your browser.')
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('\nServer stopped.')
