#!/usr/bin/env python3
"""Cache scene covers and galleries for the VRBangers family of scrapers."""
import hashlib
import json
import os
import sqlite3
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

APP = '/home/samuel/.local/share/xbvr-pmv-wsl'
DB = os.path.join(APP, 'main.db')
DEST = os.path.join(APP, 'myfiles', 'vrbangers-covers')
PREFIX = '/myfiles/vrbangers-covers/'
SCRAPERS = ('vrbangers', 'vrbtrans', 'vrbgay', 'vrconk', 'blowvr', 'arporn')
MAX_IMAGE = 20 * 1024 * 1024
PROXY_CACHE = os.path.join(APP, 'imageproxy')


def image_extension(data):
    if data.startswith(b'\xff\xd8\xff') and data.endswith(b'\xff\xd9'):
        return '.jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n') and data.endswith(b'IEND\xaeB`\x82'):
        return '.png'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP' and int.from_bytes(data[4:8], 'little') + 8 == len(data):
        return '.webp'
    return None


def remote(url):
    return isinstance(url, str) and urllib.parse.urlsplit(url).scheme in ('http', 'https')


def proxy_image(url):
    # XBVR's HTTP cache keys GET responses by the MD5 of the source URL.
    key = hashlib.md5(url.encode()).hexdigest()
    path = os.path.join(PROXY_CACHE, key[:2], key[2:4], key)
    try:
        with open(path, 'rb') as f:
            response = f.read(MAX_IMAGE + 65537)
        header, data = response.split(b'\r\n\r\n', 1)
        if not header.startswith(b'HTTP/1.1 200 ') or len(data) > MAX_IMAGE:
            return None
        if b'content-encoding:' in header.lower() or b'transfer-encoding:' in header.lower():
            return None
        return data if image_extension(data) else None
    except (OSError, ValueError):
        return None


def cache(url, cached_only=False):
    digest = hashlib.sha256(url.encode()).hexdigest()
    for ext in ('.jpg', '.png', '.webp'):
        path = os.path.join(DEST, digest + ext)
        if os.path.isfile(path):
            with open(path, 'rb') as f:
                data = f.read(MAX_IMAGE + 1)
            if image_extension(data) == ext:
                return PREFIX + digest + ext
    data = proxy_image(url)
    if data is None:
        if cached_only:
            return None
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; XBVR image cache/1.0)'})
        with urllib.request.urlopen(request, timeout=45) as response:
            data = response.read(MAX_IMAGE + 1)
    ext = image_extension(data) if len(data) <= MAX_IMAGE else None
    if not ext:
        raise ValueError('invalid or oversized image')
    fd, temp = tempfile.mkstemp(prefix='.image-', dir=DEST)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.replace(temp, os.path.join(DEST, digest + ext))
    finally:
        if os.path.exists(temp):
            os.unlink(temp)
    return PREFIX + digest + ext


def rows():
    with sqlite3.connect(DB, timeout=30) as db:
        return db.execute("SELECT id, cover_url, images FROM scenes WHERE deleted_at IS NULL AND lower(scraper_id) IN (?,?,?,?,?,?) ORDER BY id", SCRAPERS).fetchall()


def replace(scene_id, url, local):
    # Re-read and compare each value inside a write transaction so concurrent edits
    # and rescrapes cannot be overwritten by the background downloader.
    with sqlite3.connect(DB, timeout=30) as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT cover_url, images FROM scenes WHERE id=? AND deleted_at IS NULL', (scene_id,)).fetchone()
        if not row:
            return
        cover, raw = row
        new_cover = local if cover == url else cover
        new_raw = raw
        try:
            images = json.loads(raw or '[]')
            changed = False
            if isinstance(images, list):
                for image in images:
                    if isinstance(image, dict) and image.get('url') == url:
                        image['url'] = local
                        changed = True
                if changed:
                    new_raw = json.dumps(images, ensure_ascii=False, separators=(',', ':'))
        except (ValueError, TypeError):
            pass
        if new_cover != cover or new_raw != raw:
            db.execute('UPDATE scenes SET cover_url=?, images=? WHERE id=?', (new_cover, new_raw, scene_id))


def main():
    os.makedirs(DEST, exist_ok=True)
    retry_after = {}
    host_retry_after = {}
    while True:
        try:
            scenes = rows()
            work = []
            # Prioritize scene-card covers before the much larger gallery backlog.
            for scene_id, cover, _ in scenes:
                if remote(cover):
                    work.append((scene_id, cover))
            covers = len(work)
            for scene_id, _, raw in scenes:
                try:
                    images = json.loads(raw or '[]')
                    if isinstance(images, list):
                        work.extend((scene_id, image['url']) for image in images if isinstance(image, dict) and remote(image.get('url')))
                except (ValueError, TypeError):
                    print('Invalid image list for scene', scene_id, flush=True)
            print('Pending image references:', len(work), '(covers:', covers, ')', flush=True)
            # Recover all available originals from XBVR's existing disk cache
            # without making requests or delaying for the origin rate limit.
            recovered = 0
            for scene_id, url in work:
                try:
                    local = cache(url, cached_only=True)
                    if local:
                        replace(scene_id, url, local)
                        recovered += 1
                except (OSError, sqlite3.Error) as error:
                    print('Unable to recover cached scene', scene_id, str(error), flush=True)
            if recovered:
                print('Recovered local image references:', recovered, flush=True)
                continue
            processed = 0
            for scene_id, url in work:
                host = urllib.parse.urlsplit(url).netloc.lower()
                if retry_after.get(url, 0) > time.time() or host_retry_after.get(host, 0) > time.time():
                    continue
                try:
                    local = cache(url)
                    replace(scene_id, url, local)
                    print('Stored scene', scene_id, url, flush=True)
                    time.sleep(1)
                except urllib.error.HTTPError as error:
                    print('HTTP', error.code, 'scene', scene_id, url, flush=True)
                    retry_after[url] = time.time() + 86400
                    if error.code in (429, 503):
                        print('Pausing requests to', host, 'for 15 minutes', flush=True)
                        host_retry_after[host] = time.time() + 900
                        continue
                    time.sleep(1)
                except (OSError, ValueError, sqlite3.Error) as error:
                    print('Unable to cache scene', scene_id, url, str(error), flush=True)
                    retry_after[url] = time.time() + 3600
                    time.sleep(2)
                processed += 1
                if processed >= 250:
                    break
            else:
                time.sleep(60 if work else 1800)
        except (OSError, sqlite3.Error) as error:
            print('Unable to inspect scenes:', error, flush=True)
            time.sleep(60)


if __name__ == '__main__':
    main()
