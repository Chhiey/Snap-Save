import sys, os, socket, ipaddress, ssl, json
from urllib.parse import urlsplit
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'extractor.zip'))
import yt_dlp
from yt_dlp.networking import Request

# Check the actual destination at connection time, including redirects and CDN requests.
connect = socket.socket.connect
def public_connect(sock, address):
    if sock.family not in (socket.AF_INET, socket.AF_INET6) or address[1] not in (80,443):
        raise OSError('Invalid destination')
    ip = ipaddress.ip_address(address[0])
    ip = getattr(ip, 'ipv4_mapped', None) or ip
    if not ip.is_global or ip.is_multicast or ip.is_reserved or str(ip) == '168.63.129.16':
        raise OSError('Non-public destination')
    return connect(sock, address)
socket.socket.connect = public_connect

limit = 250*1024*1024
opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'playlistend': 1, 'cachedir': False, 'proxy': '', 'socket_timeout': 12, 'retries': 1, 'extractor_retries': 1, 'format': 'b[protocol=https][ext=mp4]/b[protocol=https]/b[protocol=http]', 'js_runtimes': {}}
with yt_dlp.YoutubeDL(opts) as ydl:
    url = sys.argv[1]
    if urlsplit(url).path.lower().endswith(('.mp4','.webm','.mov','.m4v')):
        info = {'url':url, 'title':'Video'}
    else:
        info = ydl.extract_info(url, download=False)
        if 'entries' in info:
            info = next(iter(info['entries']))
    if info.get('is_live') or info.get('has_drm') or urlsplit(info['url']).scheme not in ('http','https'):
        raise ValueError('Unavailable')
    with ydl.urlopen(Request(info['url'], headers=info.get('http_headers',{}))) as response:
        size = int(response.headers.get('Content-Length') or 0)
        if size > limit:
            print('TOO_LARGE',file=sys.stderr)
            sys.exit(1)
        first = response.read(4096)
        if first[4:8] == b'ftyp':
            ext = 'mov' if first[8:12]==b'qt  ' else 'mp4'
        elif first.startswith(bytes.fromhex('1a45dfa3')):
            ext = 'webm'
        else:
            raise ValueError('Unsupported container')
        print(json.dumps([str(info.get('title','Video'))[:90],ext,size]),flush=True)
        count = 0
        block = first
        while block:
            count += len(block)
            if count > limit:
                raise ValueError('Too large')
            sys.stdout.buffer.write(block)
            block = response.read(65536)
        if size and count != size:
            raise ValueError('Incomplete')
